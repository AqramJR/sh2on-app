import seed from '../data/seed.json'
import { addDays, isValidISODate, todayISO } from './dates'
import type {
  AppSettings,
  AppState,
  AuditAction,
  AuditEntry,
  AuditUndo,
  BatchId,
  CoverageAlert,
  DailyException,
  DailyExceptionKind,
  DailySnapshot,
  Employee,
  LeaveAdjustment,
  LeaveSettings,
  Permit,
  PermitStatus,
  SnapshotCounts,
  SnapshotLeave,
  SnapshotService,
  StartState,
} from './types'
import {
  MAX_AUDIT_ENTRIES,
  MAX_EXCEPTIONS,
  MAX_LEAVE_ADJUSTMENTS,
  MAX_SNAPSHOTS,
  UNASSIGNED_SERVICE,
} from './types'

interface SeedEmployee {
  id: string
  order: number
  row?: number
  name: string
  service: string
  batch: string
  cycleStart: string | null
  startState: string
  workDays: number
  leaveDays: number
  type: string
  notes: string
  permitType?: string
  permitStart?: string | null
  permitEnd?: string | null
  annualLeaveDays?: number | null
  leaveCarryover?: number
}

interface SeedPermit {
  id: string
  order: number
  row?: number
  name: string
  service: string
  type: string
  start: string | null
  days: number
  returnDate: string | null
  status: string
  note: string
}

interface SeedFile {
  generatedAt: string
  source: string
  employees: SeedEmployee[]
  permits: SeedPermit[]
  exceptions?: unknown[]
  services: string[]
}

const seedFile = seed as unknown as SeedFile

const PERMIT_TYPES = [
  { name: 'إذن خدمات', days: 14, deductsLeave: true },
  { name: 'إذن بروجي', days: 14, deductsLeave: true },
  { name: 'إذن مطبخ', days: 14, deductsLeave: true },
  { name: 'إذن تعيين', days: 14, deductsLeave: true },
  { name: 'إذن بوفية', days: 14, deductsLeave: true },
  { name: 'إذن مسجد', days: 14, deductsLeave: true },
  { name: 'إذن مكواة', days: 14, deductsLeave: true },
  { name: 'إذن جيم', days: 14, deductsLeave: true },
  { name: 'إذن التشجير', days: 14, deductsLeave: true },
  { name: 'إذن الشئون', days: 14, deductsLeave: true },
  { name: 'إذن سائقي السيد المشرف', days: 15, deductsLeave: true },
  { name: 'إذن عساكر السيد المشرف', days: 15, deductsLeave: true },
  { name: 'إذن مأمورية', days: 15, deductsLeave: false },
  { name: 'يومي', days: 0, deductsLeave: false },
]

export const DEFAULT_LEAVE_SETTINGS: LeaveSettings = {
  annualDays: 21,
  renewalMonth: 1,
  renewalDay: 1,
  carryover: false,
  carryoverFrom: '',
  deductCycleLeave: false,
  deductPermitTypes: PERMIT_TYPES.filter((type) => type.deductsLeave).map(
    (type) => type.name,
  ),
}

const DEFAULT_MINIMUMS: Record<string, number> = Object.fromEntries(
  seedFile.services.map((service) => [service, 1]),
)

export const DEFAULT_SETTINGS: AppSettings = {
  orgName: 'سرية أمن المجندين',
  services: [...seedFile.services],
  permitTypes: PERMIT_TYPES.map((type) => ({ ...type })),
  leave: {
    ...DEFAULT_LEAVE_SETTINGS,
    deductPermitTypes: [...DEFAULT_LEAVE_SETTINGS.deductPermitTypes],
  },
  numerals: 'latin',
  batches: {
    start: '2026-10-03',
    workDays: 20,
    leaveDays: 10,
    offset: 10,
    count: 3,
  },
  defaults: {
    workDays: 14,
    leaveDays: 14,
    lookaheadDays: 7,
  },
  coverage: {
    enabled: true,
    minimums: { ...DEFAULT_MINIMUMS },
  },
}

function toBatch(value: unknown): BatchId {
  return value === '1' || value === '2' || value === '3' ? value : ''
}

function toStartState(value: unknown): StartState {
  return value === 'إجازة' ? 'إجازة' : 'عمل'
}

function toPositiveInt(value: unknown, fallback: number): number {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : fallback
}

function optionalDate(value: unknown): string | null {
  return isValidISODate(value) ? value : null
}

function toNonNegativeInt(value: unknown, fallback = 0): number {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(0, Math.round(number))
}

function toMinimum(value: unknown): number {
  return Math.min(999, toNonNegativeInt(value, 1))
}

function normalizeCoverage(
  input: unknown,
  services: string[],
): AppSettings['coverage'] {
  const raw = (input ?? {}) as {
    enabled?: unknown
    minimums?: unknown
  }
  const rawMinimums =
    raw.minimums && typeof raw.minimums === 'object'
      ? (raw.minimums as Record<string, unknown>)
      : {}
  const minimums: Record<string, number> = {}
  for (const service of services) {
    minimums[service] = toMinimum(rawMinimums[service])
  }
  return {
    enabled: raw.enabled !== false,
    minimums,
  }
}

export function makeId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2)
  return `${prefix}-${random}`
}

export function normalizeEmployee(
  input: Partial<Employee> & { name?: unknown },
  index: number,
  fallback: AppSettings = DEFAULT_SETTINGS,
): Employee | null {
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (!name) return null

  const permitStart = optionalDate(input.permitStart)
  const permitEnd = optionalDate(input.permitEnd)
  const hasPermit = Boolean(input.permitType?.trim() && permitStart && permitEnd)
  const annual = input.annualLeaveDays
  const annualLeaveDays =
    typeof annual === 'number' && Number.isFinite(annual) && annual >= 0
      ? Math.round(annual)
      : null

  return {
    id: typeof input.id === 'string' && input.id ? input.id : makeId('emp'),
    order:
      typeof input.order === 'number' && Number.isFinite(input.order)
        ? input.order
        : index + 1,
    name,
    service:
      typeof input.service === 'string' &&
      input.service.trim() !== UNASSIGNED_SERVICE
        ? input.service.trim()
        : '',
    batch: toBatch(input.batch),
    cycleStart: optionalDate(input.cycleStart),
    startState: toStartState(input.startState),
    workDays: toPositiveInt(input.workDays, fallback.defaults.workDays),
    leaveDays: toPositiveInt(input.leaveDays, fallback.defaults.leaveDays),
    type: typeof input.type === 'string' ? input.type.trim() : '',
    notes: typeof input.notes === 'string' ? input.notes : '',
    permitType: hasPermit ? String(input.permitType).trim() : '',
    permitStart: hasPermit ? permitStart : null,
    permitEnd: hasPermit ? permitEnd : null,
    annualLeaveDays,
    leaveCarryover: toNonNegativeInt(input.leaveCarryover),
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : undefined,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : undefined,
  }
}

export function normalizePermit(
  input: Partial<Permit> & { name?: unknown },
  index: number,
): Permit | null {
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (!name) return null

  const start = optionalDate(input.start) ?? todayISO()
  const days = toPositiveInt(input.days, 0)
  const returnDate = optionalDate(input.returnDate) ?? addDays(start, days)
  const status: PermitStatus =
    input.status === 'منتهي' || input.status === 'ملغي' || input.status === 'نشط'
      ? input.status
      : returnDate < todayISO()
        ? 'منتهي'
        : 'نشط'

  return {
    id: typeof input.id === 'string' && input.id ? input.id : makeId('permit'),
    order:
      typeof input.order === 'number' && Number.isFinite(input.order)
        ? input.order
        : index + 1,
    name,
    employeeId:
      typeof input.employeeId === 'string' && input.employeeId
        ? input.employeeId
        : null,
    service: typeof input.service === 'string' ? input.service.trim() : '',
    type: typeof input.type === 'string' ? input.type.trim() : '',
    start,
    days,
    returnDate,
    status,
    note: typeof input.note === 'string' ? input.note : '',
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : undefined,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : undefined,
  }
}

function normalizeException(input: unknown): DailyException | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Partial<DailyException>
  const date = optionalDate(raw.date)
  const employeeId =
    typeof raw.employeeId === 'string' ? raw.employeeId.trim() : ''
  const kind: DailyExceptionKind | null =
    raw.kind === 'present' || raw.kind === 'leave' ? raw.kind : null
  if (!date || !employeeId || !kind) return null
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('exc'),
    date,
    employeeId,
    kind,
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 200) : '',
    createdAt:
      typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
        ? raw.createdAt
        : new Date().toISOString(),
  }
}

function normalizeLeaveAdjustment(input: unknown): LeaveAdjustment | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Partial<LeaveAdjustment>
  const date = optionalDate(raw.date)
  const employeeId =
    typeof raw.employeeId === 'string' ? raw.employeeId.trim() : ''
  const days = typeof raw.days === 'number' ? raw.days : Number(raw.days)
  if (!date || !employeeId || !Number.isFinite(days) || Math.round(days) === 0) {
    return null
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('leave'),
    employeeId,
    date,
    days: Math.max(-1000, Math.min(1000, Math.round(days))),
    reason:
      typeof raw.reason === 'string' ? raw.reason.trim().slice(0, 240) : '',
    createdAt:
      typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
        ? raw.createdAt
        : new Date().toISOString(),
    actor: typeof raw.actor === 'string' ? raw.actor.slice(0, 120) : '',
  }
}

function normalizeSnapshotLeave(input: unknown): SnapshotLeave | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Partial<SnapshotLeave>
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!name) return null
  return {
    id: typeof raw.id === 'string' ? raw.id : '',
    name,
    service: typeof raw.service === 'string' ? raw.service.trim() : '',
    batch: toBatch(raw.batch),
    until: optionalDate(raw.until),
    exception: raw.exception === true,
  }
}

function normalizeSnapshotService(input: unknown): SnapshotService | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Partial<SnapshotService>
  const service = typeof raw.service === 'string' ? raw.service.trim() : ''
  if (!service) return null
  const total = toNonNegativeInt(raw.total)
  return {
    service,
    total,
    present: Math.min(total, toNonNegativeInt(raw.present)),
    leave: Math.min(total, toNonNegativeInt(raw.leave)),
  }
}

function normalizeCoverageAlert(input: unknown): CoverageAlert | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Partial<CoverageAlert>
  const service = typeof raw.service === 'string' ? raw.service.trim() : ''
  if (!service) return null
  const minimum = toNonNegativeInt(raw.minimum)
  const present = toNonNegativeInt(raw.present)
  return {
    service,
    present,
    minimum,
    total: toNonNegativeInt(raw.total),
    leave: toNonNegativeInt(raw.leave),
    gap: Math.max(0, toNonNegativeInt(raw.gap, minimum - present)),
  }
}

function normalizeSnapshot(input: unknown): DailySnapshot | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Partial<DailySnapshot>
  const date = optionalDate(raw.date)
  if (!date) return null
  const rawCounts = (raw.counts ?? {}) as Partial<SnapshotCounts>
  const counts: SnapshotCounts = {
    total: toNonNegativeInt(rawCounts.total),
    present: toNonNegativeInt(rawCounts.present),
    leave: toNonNegativeInt(rawCounts.leave),
    unassigned: toNonNegativeInt(rawCounts.unassigned),
    unscheduled: toNonNegativeInt(rawCounts.unscheduled),
  }
  const leave = Array.isArray(raw.leave)
    ? raw.leave
        .map(normalizeSnapshotLeave)
        .filter((item): item is SnapshotLeave => item !== null)
    : []
  const services = Array.isArray(raw.services)
    ? raw.services
        .map(normalizeSnapshotService)
        .filter((item): item is SnapshotService => item !== null)
    : []
  const coverage = Array.isArray(raw.coverage)
    ? raw.coverage
        .map(normalizeCoverageAlert)
        .filter((item): item is CoverageAlert => item !== null)
    : []
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('snap'),
    date,
    createdAt:
      typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
        ? raw.createdAt
        : new Date().toISOString(),
    actor: typeof raw.actor === 'string' ? raw.actor : '',
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 400) : '',
    counts,
    leave,
    services,
    coverage,
    exceptions: toNonNegativeInt(raw.exceptions),
  }
}

const AUDIT_ACTIONS: AuditAction[] = [
  'employee-create',
  'employee-update',
  'employee-delete',
  'employee-bulk-update',
  'employee-bulk-delete',
  'employee-import',
  'leave-adjustment-save',
  'leave-adjustment-delete',
  'permit-create',
  'permit-update',
  'permit-delete',
  'settings-save',
  'exception-save',
  'exception-delete',
  'snapshot-save',
  'snapshot-delete',
  'sheet-sync',
  'data-import',
  'data-reset',
  'undo',
]

function normalizeAuditAction(value: unknown): AuditAction | null {
  return AUDIT_ACTIONS.includes(value as AuditAction)
    ? (value as AuditAction)
    : null
}

function normalizeUndo(input: unknown): AuditUndo | undefined {
  if (!input || typeof input !== 'object') return undefined
  const raw = input as Partial<AuditUndo>
  const kind = normalizeAuditAction(raw.kind)
  if (!kind) return undefined
  const undo: AuditUndo = { kind }

  if (typeof raw.employeeId === 'string' && raw.employeeId) {
    undo.employeeId = raw.employeeId
  }
  if (raw.employee && typeof raw.employee === 'object') {
    const employee = normalizeEmployee(raw.employee, 0)
    if (employee) undo.employee = employee
  }
  if (Array.isArray(raw.employees)) {
    undo.employees = raw.employees
      .map((employee, index) =>
        employee && typeof employee === 'object'
          ? normalizeEmployee(employee, index)
          : null,
      )
      .filter((employee): employee is Employee => employee !== null)
  }
  if (Array.isArray(raw.permits)) {
    undo.permits = raw.permits
      .map((permit, index) =>
        permit && typeof permit === 'object'
          ? normalizePermit(permit, index)
          : null,
      )
      .filter((permit): permit is Permit => permit !== null)
  }
  if (typeof raw.permitId === 'string' && raw.permitId) {
    undo.permitId = raw.permitId
  }
  if (raw.permit && typeof raw.permit === 'object') {
    const permit = normalizePermit(raw.permit, 0)
    if (permit) undo.permit = permit
  }
  if (raw.settings && typeof raw.settings === 'object') {
    undo.settings = normalizeSettings(raw.settings)
  }
  if (typeof raw.exceptionId === 'string' && raw.exceptionId) {
    undo.exceptionId = raw.exceptionId
  }
  if (raw.exception) {
    const exception = normalizeException(raw.exception)
    if (exception) undo.exception = exception
  }
  if (typeof raw.leaveAdjustmentId === 'string' && raw.leaveAdjustmentId) {
    undo.leaveAdjustmentId = raw.leaveAdjustmentId
  }
  if (raw.leaveAdjustment && typeof raw.leaveAdjustment === 'object') {
    const adjustment = normalizeLeaveAdjustment(raw.leaveAdjustment)
    if (adjustment) undo.leaveAdjustment = adjustment
  }
  if (Array.isArray(raw.leaveAdjustments)) {
    undo.leaveAdjustments = raw.leaveAdjustments
      .map(normalizeLeaveAdjustment)
      .filter((item): item is LeaveAdjustment => item !== null)
  }
  if (typeof raw.snapshotId === 'string' && raw.snapshotId) {
    undo.snapshotId = raw.snapshotId
  }
  if (raw.snapshot) {
    const snapshot = normalizeSnapshot(raw.snapshot)
    if (snapshot) undo.snapshot = snapshot
  }
  if (raw.previousSnapshot === null) {
    undo.previousSnapshot = null
  } else if (raw.previousSnapshot) {
    const previous = normalizeSnapshot(raw.previousSnapshot)
    if (previous) undo.previousSnapshot = previous
  }
  if (optionalDate(raw.date)) undo.date = raw.date as string
  return undo
}

function normalizeAuditEntry(input: unknown): AuditEntry | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Partial<AuditEntry>
  const action = normalizeAuditAction(raw.action)
  if (!action) return null
  const at =
    typeof raw.at === 'string' && !Number.isNaN(Date.parse(raw.at))
      ? raw.at
      : new Date().toISOString()
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('log'),
    at,
    actor: typeof raw.actor === 'string' ? raw.actor.slice(0, 120) : '',
    action,
    label: typeof raw.label === 'string' ? raw.label.slice(0, 240) : '',
    detail: typeof raw.detail === 'string' ? raw.detail.slice(0, 400) : '',
    undoable: raw.undoable === true,
    undoneAt:
      typeof raw.undoneAt === 'string' &&
      !Number.isNaN(Date.parse(raw.undoneAt))
        ? raw.undoneAt
        : undefined,
    undo: normalizeUndo(raw.undo),
  }
}

function trimHistory(state: {
  exceptions: DailyException[]
  snapshots: DailySnapshot[]
  audit: AuditEntry[]
}): {
  exceptions: DailyException[]
  snapshots: DailySnapshot[]
  audit: AuditEntry[]
} {
  const seenExceptions = new Set<string>()
  const exceptions = state.exceptions
    .slice()
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    )
    .filter((item) => {
      const key = `${item.date}|${item.employeeId}`
      if (seenExceptions.has(key)) return false
      seenExceptions.add(key)
      return true
    })
    .slice(0, MAX_EXCEPTIONS)

  const seenSnapshots = new Set<string>()
  const snapshots = state.snapshots
    .slice()
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    )
    .filter((item) => {
      if (seenSnapshots.has(item.date)) return false
      seenSnapshots.add(item.date)
      return true
    })
    .slice(0, MAX_SNAPSHOTS)

  const seenAudit = new Set<string>()
  const audit = state.audit
    .slice()
    .sort((a, b) => b.at.localeCompare(a.at))
    .filter((item) => {
      if (seenAudit.has(item.id)) return false
      seenAudit.add(item.id)
      return true
    })
    .slice(0, MAX_AUDIT_ENTRIES)

  return { exceptions, snapshots, audit }
}

export function normalizeSettings(input: unknown): AppSettings {
  const raw = (input ?? {}) as Partial<AppSettings>
  const rawBatches = (raw.batches ?? {}) as Partial<AppSettings['batches']>
  const rawDefaults = (raw.defaults ?? {}) as Partial<AppSettings['defaults']>

  const services = Array.isArray(raw.services)
    ? Array.from(
        new Set(
          raw.services
            .filter((service): service is string => typeof service === 'string')
            .map((service) => service.trim())
            .filter(
              (service) => Boolean(service) && service !== UNASSIGNED_SERVICE,
            ),
        ),
      )
    : [...DEFAULT_SETTINGS.services]

  const permitTypes = Array.isArray(raw.permitTypes)
    ? raw.permitTypes
        .filter(
          (type): type is { name: string; days: number; deductsLeave: boolean } =>
            Boolean(type) &&
            typeof type === 'object' &&
            typeof type.name === 'string' &&
            type.name.trim() !== '',
        )
        .map((type) => {
          const name = type.name.trim()
          return {
            name,
            days: toPositiveInt(type.days, 0),
            deductsLeave:
              typeof type.deductsLeave === 'boolean'
                ? type.deductsLeave
                : toPositiveInt(type.days, 0) > 0 &&
                  !/مأمورية|يومي/.test(name),
          }
        })
    : DEFAULT_SETTINGS.permitTypes.map((type) => ({ ...type }))

  const safePermitTypes = permitTypes.length
    ? permitTypes
    : DEFAULT_SETTINGS.permitTypes.map((type) => ({ ...type }))

  const rawLeave = (raw.leave ?? {}) as Partial<LeaveSettings>
  const leaveNames = new Set(safePermitTypes.map((type) => type.name))
  const rawDeductTypes = Array.isArray(rawLeave.deductPermitTypes)
    ? rawLeave.deductPermitTypes
        .filter((name): name is string => typeof name === 'string')
        .map((name) => name.trim())
        .filter((name) => leaveNames.has(name))
    : null
  const leave: LeaveSettings = {
    annualDays: Math.min(
      365,
      toPositiveInt(rawLeave.annualDays, DEFAULT_LEAVE_SETTINGS.annualDays),
    ),
    renewalMonth: Math.min(
      12,
      Math.max(
        1,
        toPositiveInt(
          rawLeave.renewalMonth,
          DEFAULT_LEAVE_SETTINGS.renewalMonth,
        ),
      ),
    ),
    renewalDay: Math.min(
      31,
      Math.max(1, toPositiveInt(rawLeave.renewalDay, DEFAULT_LEAVE_SETTINGS.renewalDay)),
    ),
    carryover: rawLeave.carryover === true,
    carryoverFrom: optionalDate(rawLeave.carryoverFrom) ?? '',
    deductCycleLeave: rawLeave.deductCycleLeave === true,
    deductPermitTypes:
      rawDeductTypes && rawDeductTypes.length
        ? Array.from(new Set(rawDeductTypes))
        : safePermitTypes
            .filter((type) => type.deductsLeave)
            .map((type) => type.name),
  }

  return {
    orgName:
      typeof raw.orgName === 'string' && raw.orgName.trim()
        ? raw.orgName.trim()
        : DEFAULT_SETTINGS.orgName,
    services: services.length ? services : [...DEFAULT_SETTINGS.services],
    permitTypes: safePermitTypes,
    leave,
    numerals: raw.numerals === 'arabic' ? 'arabic' : 'latin',
    batches: {
      start: optionalDate(rawBatches.start) ?? DEFAULT_SETTINGS.batches.start,
      workDays: toPositiveInt(
        rawBatches.workDays,
        DEFAULT_SETTINGS.batches.workDays,
      ),
      leaveDays: toPositiveInt(
        rawBatches.leaveDays,
        DEFAULT_SETTINGS.batches.leaveDays,
      ),
      offset: toPositiveInt(rawBatches.offset, DEFAULT_SETTINGS.batches.offset),
      count: toPositiveInt(rawBatches.count, DEFAULT_SETTINGS.batches.count),
    },
    defaults: {
      workDays: toPositiveInt(
        rawDefaults.workDays,
        DEFAULT_SETTINGS.defaults.workDays,
      ),
      leaveDays: toPositiveInt(
        rawDefaults.leaveDays,
        DEFAULT_SETTINGS.defaults.leaveDays,
      ),
      lookaheadDays: Math.min(
        30,
        Math.max(
          1,
          toPositiveInt(
            rawDefaults.lookaheadDays,
            DEFAULT_SETTINGS.defaults.lookaheadDays,
          ),
        ),
      ),
    },
    coverage: normalizeCoverage(raw.coverage, services),
  }
}

export function normalizeState(input: unknown): AppState {
  const raw = (input ?? {}) as Partial<AppState>
  const settings = normalizeSettings(raw.settings)
  const employees = Array.isArray(raw.employees)
    ? raw.employees
        .map((employee, index) => normalizeEmployee(employee, index, settings))
        .filter((employee): employee is Employee => employee !== null)
    : []
  const permits = Array.isArray(raw.permits)
    ? raw.permits
        .map((permit, index) => normalizePermit(permit, index))
        .filter((permit): permit is Permit => permit !== null)
    : []
  const exceptions = Array.isArray(raw.exceptions)
    ? raw.exceptions
        .map(normalizeException)
        .filter((item): item is DailyException => item !== null)
    : []
  const leaveAdjustments = Array.isArray(raw.leaveAdjustments)
    ? raw.leaveAdjustments
        .map(normalizeLeaveAdjustment)
        .filter((item): item is LeaveAdjustment => item !== null)
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
        )
        .slice(0, MAX_LEAVE_ADJUSTMENTS)
    : []
  const snapshots = Array.isArray(raw.snapshots)
    ? raw.snapshots
        .map(normalizeSnapshot)
        .filter((item): item is DailySnapshot => item !== null)
    : []
  const audit = Array.isArray(raw.audit)
    ? raw.audit
        .map(normalizeAuditEntry)
        .filter((item): item is AuditEntry => item !== null)
    : []
  const history = trimHistory({ exceptions, snapshots, audit })

  return {
    version: 1,
    employees,
    permits,
    exceptions: history.exceptions,
    leaveAdjustments,
    snapshots: history.snapshots,
    audit: history.audit,
    settings,
    updatedAt:
      typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  }
}

export function buildSeedState(): AppState {
  const employees = seedFile.employees
    .map((employee, index) =>
      normalizeEmployee(
        {
          id: employee.id,
          order: employee.order,
          name: employee.name,
          service: employee.service,
          batch: toBatch(employee.batch),
          cycleStart: employee.cycleStart,
          startState: toStartState(employee.startState),
          workDays: employee.workDays,
          leaveDays: employee.leaveDays,
          type: employee.type,
          notes: employee.notes,
          permitType: employee.permitType ?? '',
          permitStart: employee.permitStart ?? null,
          permitEnd: employee.permitEnd ?? null,
          annualLeaveDays: employee.annualLeaveDays ?? null,
          leaveCarryover: employee.leaveCarryover ?? 0,
        },
        index,
        DEFAULT_SETTINGS,
      ),
    )
    .filter((employee): employee is Employee => employee !== null)

  const permits = seedFile.permits
    .map((permit, index) =>
      normalizePermit(
        {
          id: permit.id,
          order: permit.order,
          name: permit.name,
          employeeId:
            employees.find((employee) => employee.name === permit.name)?.id ??
            null,
          service: permit.service,
          type: permit.type,
          start: permit.start ?? todayISO(),
          days: permit.days,
          returnDate: permit.returnDate ?? addDays(permit.start ?? todayISO(), permit.days),
          status:
            permit.status === 'نشط' ||
            permit.status === 'منتهي' ||
            permit.status === 'ملغي'
              ? permit.status
              : 'نشط',
          note: permit.note,
        },
        index,
      ),
    )
    .filter((permit): permit is Permit => permit !== null)

  const exceptions = (seedFile.exceptions ?? [])
    .map(normalizeException)
    .filter((exception): exception is DailyException => exception !== null)

  return {
    version: 1,
    employees,
    permits,
    exceptions,
    leaveAdjustments: [],
    snapshots: [],
    audit: [],
    settings: {
      ...DEFAULT_SETTINGS,
      services: [...DEFAULT_SETTINGS.services],
      permitTypes: DEFAULT_SETTINGS.permitTypes.map((type) => ({ ...type })),
      leave: {
        ...DEFAULT_SETTINGS.leave,
        deductPermitTypes: [...DEFAULT_SETTINGS.leave.deductPermitTypes],
      },
      batches: { ...DEFAULT_SETTINGS.batches },
      defaults: { ...DEFAULT_SETTINGS.defaults },
      coverage: {
        enabled: DEFAULT_SETTINGS.coverage.enabled,
        minimums: { ...DEFAULT_SETTINGS.coverage.minimums },
      },
    },
    updatedAt: new Date().toISOString(),
  }
}

export function seedSummary() {
  return {
    employees: seedFile.employees.length,
    permits: seedFile.permits.length,
    services: seedFile.services.length,
    generatedAt: seedFile.generatedAt,
  }
}
