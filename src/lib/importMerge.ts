import { isValidISODate } from './dates'
import { makeId, normalizeEmployee } from './seed'
import type {
  AppState,
  Employee,
  EmployeeImportOptions,
  EmployeeImportRow,
  EmployeeImportSummary,
  StartState,
} from './types'
import { UNASSIGNED_SERVICE } from './types'

export interface EmployeeImportResult {
  state: AppState
  summary: EmployeeImportSummary
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

function cleanService(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  return trimmed === UNASSIGNED_SERVICE ? '' : trimmed
}

function toStartState(value: unknown): StartState {
  return value === 'إجازة' ? 'إجازة' : 'عمل'
}

function toDays(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number) || number < 0) return undefined
  return Math.round(number)
}

function changed(before: Employee, after: Employee): boolean {
  return JSON.stringify(before) !== JSON.stringify(after)
}

/**
 * Merge a normalized workbook into the current state. Matching is by explicit
 * id first, then by the exact normalized name. Existing ids, permits, daily
 * exceptions, snapshots and audit entries are preserved.
 */
export function mergeImportedEmployees(
  state: AppState,
  rows: EmployeeImportRow[],
  options: EmployeeImportOptions,
  _actor: string,
): EmployeeImportResult {
  const now = new Date().toISOString()
  const summary: EmployeeImportSummary = {
    rows: rows.length,
    added: 0,
    updated: 0,
    unchanged: 0,
    deleted: 0,
    skipped: 0,
    warnings: [],
  }

  const byId = new Map(state.employees.map((employee) => [employee.id, employee]))
  const byName = new Map(
    state.employees.map((employee) => [normalizeName(employee.name), employee]),
  )
  const matched = new Set<string>()
  const employees = [...state.employees]
  const services = new Set(state.settings.services)
  let nextOrder = Math.max(0, ...state.employees.map((employee) => employee.order)) + 1

  for (const row of rows) {
    const name = normalizeName(row.name ?? '')
    if (!name) {
      summary.skipped += 1
      continue
    }

    let existing: Employee | undefined
    if (row.id) existing = byId.get(row.id)
    if (!existing) existing = byName.get(name)
    if (existing && matched.has(existing.id)) {
      summary.skipped += 1
      summary.warnings.push(`تكرار محتمل: ${name}`)
      continue
    }

    const service = cleanService(row.service)
    if (service) services.add(service)

    if (existing) {
      matched.add(existing.id)
      if (!options.updateExisting) {
        summary.skipped += 1
        continue
      }

      const next: Employee = {
        ...existing,
        name: name || existing.name,
        service: service === undefined ? existing.service : service,
        batch: row.batch === undefined ? existing.batch : row.batch,
        cycleStart:
          row.cycleStart === undefined ? existing.cycleStart : row.cycleStart,
        startState:
          row.startState === undefined
            ? existing.startState
            : toStartState(row.startState),
        workDays: toDays(row.workDays) ?? existing.workDays,
        leaveDays: toDays(row.leaveDays) ?? existing.leaveDays,
        type: row.type === undefined ? existing.type : row.type.trim(),
        notes: row.notes === undefined ? existing.notes : row.notes,
        updatedAt: now,
      }

      const permitType =
        row.permitType === undefined ? existing.permitType : row.permitType.trim()
      const permitStart =
        row.permitStart === undefined ? existing.permitStart : row.permitStart
      const permitEnd =
        row.permitEnd === undefined ? existing.permitEnd : row.permitEnd
      const permitTouched =
        (row.permitType !== undefined && row.permitType.trim() !== '') ||
        (row.permitStart !== null && row.permitStart !== undefined) ||
        (row.permitEnd !== null && row.permitEnd !== undefined)
      if (permitTouched) {
        const removal = /^(بدون|لا يوجد|مسح|إزالة|ازالة|-|—|none)$/i.test(
          permitType,
        )
        if (
          !removal &&
          permitType &&
          isValidISODate(permitStart) &&
          isValidISODate(permitEnd)
        ) {
          next.permitType = permitType
          next.permitStart = permitStart
          next.permitEnd = permitEnd
        } else {
          next.permitType = ''
          next.permitStart = null
          next.permitEnd = null
        }
      }

      if (changed(existing, next)) {
        const index = employees.findIndex((employee) => employee.id === existing!.id)
        if (index >= 0) employees[index] = next
        byName.set(normalizeName(existing.name), next)
        byName.set(name, next)
        summary.updated += 1
      } else {
        summary.unchanged += 1
      }
      continue
    }

    if (!options.addNew) {
      summary.skipped += 1
      continue
    }

    const created = normalizeEmployee(
      {
        ...row,
        id: row.id || makeId('emp'),
        order: nextOrder,
        name,
        service: service ?? '',
      },
      nextOrder,
      state.settings,
    )
    if (!created) {
      summary.skipped += 1
      continue
    }
    nextOrder += 1
    employees.push(created)
    byId.set(created.id, created)
    byName.set(normalizeName(created.name), created)
    matched.add(created.id)
    summary.added += 1
  }

  let permits = state.permits
  let exceptions = state.exceptions
  let leaveAdjustments = state.leaveAdjustments

  if (options.deleteMissing) {
    const removed = state.employees.filter(
      (employee) => !matched.has(employee.id),
    )
    if (removed.length) {
      const removedIds = new Set(removed.map((employee) => employee.id))
      employees.splice(
        0,
        employees.length,
        ...employees.filter((employee) => !removedIds.has(employee.id)),
      )
      permits = permits.map((permit) =>
        permit.employeeId && removedIds.has(permit.employeeId)
          ? { ...permit, employeeId: null }
          : permit,
      )
      exceptions = exceptions.filter(
        (exception) => !removedIds.has(exception.employeeId),
      )
      leaveAdjustments = leaveAdjustments.filter(
        (adjustment) => !removedIds.has(adjustment.employeeId),
      )
      summary.deleted = removed.length
      summary.warnings.push(
        `سيُحذف ${removed.length} فردًا غير موجودين في الملف: ${removed
          .slice(0, 8)
          .map((employee) => employee.name)
          .join('، ')}${removed.length > 8 ? '…' : ''}`,
      )
    }
  }

  const ordered = employees
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((employee, index) => ({ ...employee, order: index + 1 }))

  return {
    state: {
      ...state,
      employees: ordered,
      permits,
      exceptions,
      leaveAdjustments,
      settings: {
        ...state.settings,
        services: [...services],
      },
      updatedAt: now,
    },
    summary,
  }
}
