/**
 * Read-only bridge to a Google Sheet configured by the deployment owner.
 *
 * The sheet must be shared for viewing so the browser can fetch the employees
 * tab as CSV. Google sends `Access-Control-Allow-Origin: *` on the export
 * response, which makes this work without a proxy. The sheet id is supplied
 * through environment variables and is never committed to the repository.
 * Writing back still needs an Apps Script web app or an OAuth-backed server.
 */
import { diffDays, isValidISODate } from './dates'
import { makeId, normalizeEmployee } from './seed'
import type {
  AppState,
  BatchId,
  Employee,
  StartState,
} from './types'
import { UNASSIGNED_SERVICE } from './types'

export const GOOGLE_SHEET_ID = (
  import.meta.env.VITE_GOOGLE_SHEET_ID ?? ''
).trim()

export const GOOGLE_SHEET_EMPLOYEES_GID = (
  import.meta.env.VITE_GOOGLE_SHEET_EMPLOYEES_GID ?? ''
).trim()

export const GOOGLE_SHEET_CONFIGURED =
  Boolean(GOOGLE_SHEET_ID) && Boolean(GOOGLE_SHEET_EMPLOYEES_GID)

export const GOOGLE_SHEET_URL = GOOGLE_SHEET_CONFIGURED
  ? `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit?usp=sharing`
  : ''

export const GOOGLE_SHEET_CSV_URL = GOOGLE_SHEET_CONFIGURED
  ? `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/export?format=csv&gid=${GOOGLE_SHEET_EMPLOYEES_GID}`
  : ''

export const SHEET_LAST_SYNC_KEY = 'sh2on.sheet.lastSync.v1'

export interface SheetEmployeePermit {
  type: string
  start: string
  end: string
}

export interface SheetEmployeeRow {
  name: string
  service: string
  batch: BatchId
  cycleStart: string | null
  startState: StartState
  workDays: number | null
  leaveDays: number | null
  type: string
  /** `null` means the column is missing, so the current notes are kept. */
  notes: string | null
  /** `null` means no complete manual permit was provided. */
  permit: SheetEmployeePermit | null
  rowNumber: number
}

export interface SheetSyncSummary {
  sheetRows: number
  added: number
  updated: number
  unchanged: number
  skipped: number
  servicesAdded: number
  permitTypesAdded: number
}

export interface SheetMergeResult {
  state: AppState
  summary: SheetSyncSummary
}

class SheetSyncError extends Error {}

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩'
const EXTENDED_ARABIC_INDIC = '۰۱۲۳۴۵۶۷۸۹'

/** Converts Arabic-Indic and Persian digits to Latin digits. */
export function normalizeDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (digit) => {
    const arabicIndex = ARABIC_INDIC.indexOf(digit)
    if (arabicIndex >= 0) return String(arabicIndex)
    return String(EXTENDED_ARABIC_INDIC.indexOf(digit))
  })
}

/** A small RFC 4180 parser: quotes, escaped quotes, CRLF, and a leading BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]

    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          cell += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        cell += character
      }
      continue
    }

    if (character === '"') {
      quoted = true
    } else if (character === ',') {
      row.push(cell)
      cell = ''
    } else if (character === '\n') {
      row.push(cell.replace(/\r$/, ''))
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += character
    }
  }

  if (cell !== '' || row.length) {
    row.push(cell.replace(/\r$/, ''))
    rows.push(row)
  }

  return rows
}

function headerLabel(value: string): string {
  return value.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
}

function cellValue(cells: string[], index: number): string {
  if (index < 0) return ''
  return (cells[index] ?? '').replace(/\u00a0/g, ' ').trim()
}

export function parseSheetDate(value: string | null | undefined): string | null {
  if (!value) return null
  const text = normalizeDigits(value).trim()

  const yearFirstMatch = text.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/)
  if (yearFirstMatch) {
    const iso = `${yearFirstMatch[1]}-${yearFirstMatch[2].padStart(2, '0')}-${yearFirstMatch[3].padStart(2, '0')}`
    return isValidISODate(iso) ? iso : null
  }

  const dayFirstMatch = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/)
  if (dayFirstMatch) {
    const iso = `${dayFirstMatch[3]}-${dayFirstMatch[2].padStart(2, '0')}-${dayFirstMatch[1].padStart(2, '0')}`
    return isValidISODate(iso) ? iso : null
  }

  return null
}

function parseCount(value: string): number | null {
  const text = normalizeDigits(value).replace(/[,\s]/g, '')
  if (!text) return null
  const number = Number(text)
  if (!Number.isFinite(number) || number < 0) return null
  return Math.round(number)
}

function parseBatch(value: string): BatchId {
  const text = normalizeDigits(value).trim()
  if (!text) return ''
  if (text === '1' || text === '2' || text === '3') return text
  if (/الأولى|الاولى/.test(text)) return '1'
  if (/الثانية|الثانيه/.test(text)) return '2'
  if (/الثالثة|الثالثه/.test(text)) return '3'
  const match = text.match(/[1-3]/)
  return match ? (match[0] as BatchId) : ''
}

function parseStartState(value: string): StartState {
  const text = normalizeDigits(value).trim()
  if (text.includes('إجاز') || text.includes('اجاز')) return 'إجازة'
  return 'عمل'
}

function columnIndex(
  header: string[],
  predicate: (label: string) => boolean,
): number {
  return header.findIndex(predicate)
}

function findHeaderRow(rows: string[][]): number {
  const limit = Math.min(rows.length, 20)
  for (let index = 0; index < limit; index += 1) {
    const labels = rows[index].map(headerLabel)
    if (
      labels.includes('الاسم') &&
      labels.some((label) => label.startsWith('الخدمة'))
    ) {
      return index
    }
  }
  return -1
}

function requireColumn(index: number, label: string): number {
  if (index < 0) {
    throw new SheetSyncError(
      `صيغة شيت «الأفراد» غير متوقعة: لم يتم العثور على عمود «${label}».`,
    )
  }
  return index
}

export function parseEmployeeSheet(text: string): SheetEmployeeRow[] {
  const table = parseCsv(text)
  const headerRow = findHeaderRow(table)
  if (headerRow < 0) {
    throw new SheetSyncError(
      'تعذر العثور على صف العناوين في شيت «الأفراد». تأكد أن العمود الثاني اسمه «الاسم» وأن عمود الخدمة موجود.',
    )
  }

  const header = table[headerRow].map(headerLabel)
  const nameColumn = requireColumn(
    columnIndex(header, (label) => label === 'الاسم'),
    'الاسم',
  )
  const serviceColumn = requireColumn(
    columnIndex(header, (label) => label.startsWith('الخدمة')),
    'الخدمة',
  )
  const batchColumn = requireColumn(
    columnIndex(
      header,
      (label) => label === 'الدفعة (1/2/3)' || label === 'الدفعة',
    ),
    'الدفعة',
  )
  const cycleStartColumn = requireColumn(
    columnIndex(
      header,
      (label) => label === 'تاريخ بداية الدورة' || label === 'بداية الدورة',
    ),
    'تاريخ بداية الدورة',
  )
  const startStateColumn = requireColumn(
    columnIndex(header, (label) => label === 'حالة البداية'),
    'حالة البداية',
  )
  const workDaysColumn = requireColumn(
    columnIndex(header, (label) => label.startsWith('مدة العمل')),
    'مدة العمل',
  )
  const leaveDaysColumn = requireColumn(
    columnIndex(header, (label) => label.startsWith('مدة الإجازة')),
    'مدة الإجازة',
  )
  const typeColumn = requireColumn(
    columnIndex(header, (label) => label === 'نوع الإذن'),
    'نوع الإذن',
  )
  const notesColumn = columnIndex(header, (label) => label === 'ملاحظات')
  const permitTypeColumn = columnIndex(
    header,
    (label) => label === 'نوع الإذن اليدوي',
  )
  const permitStartColumn = columnIndex(
    header,
    (label) => label === 'بداية الإذن اليدوي',
  )
  const permitEndColumn = columnIndex(
    header,
    (label) => label === 'عودة الإذن اليدوي',
  )

  const rows: SheetEmployeeRow[] = []

  for (let index = headerRow + 1; index < table.length; index += 1) {
    const cells = table[index]
    const name = cellValue(cells, nameColumn).trim()
    if (!name) continue

    const rawService = cellValue(cells, serviceColumn).trim()
    const service = rawService === UNASSIGNED_SERVICE ? '' : rawService

    const permitType = cellValue(cells, permitTypeColumn)
    const permitStart = parseSheetDate(cellValue(cells, permitStartColumn))
    const permitEnd = parseSheetDate(cellValue(cells, permitEndColumn))
    const permit =
      permitType && permitStart && permitEnd && permitEnd > permitStart
        ? { type: permitType, start: permitStart, end: permitEnd }
        : null

    rows.push({
      name,
      service,
      batch: parseBatch(cellValue(cells, batchColumn)),
      cycleStart: parseSheetDate(cellValue(cells, cycleStartColumn)),
      startState: parseStartState(cellValue(cells, startStateColumn)),
      workDays: parseCount(cellValue(cells, workDaysColumn)),
      leaveDays: parseCount(cellValue(cells, leaveDaysColumn)),
      type: cellValue(cells, typeColumn),
      notes: notesColumn < 0 ? null : cellValue(cells, notesColumn),
      permit,
      rowNumber: index + 1,
    })
  }

  if (!rows.length) {
    throw new SheetSyncError(
      'شيت «الأفراد» لا يحتوي على صفوف بيانات. تأكد أن الجدول لم يُفرغ أو يُنقل.',
    )
  }

  return rows
}

export async function fetchSheetEmployees(): Promise<SheetEmployeeRow[]> {
  if (!GOOGLE_SHEET_CONFIGURED) {
    throw new SheetSyncError(
      'لم يتم ضبط جدول Google Sheets. أضف VITE_GOOGLE_SHEET_ID و VITE_GOOGLE_SHEET_EMPLOYEES_GID في .env.local ثم أعد البناء.',
    )
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 25_000)

  try {
    const response = await fetch(GOOGLE_SHEET_CSV_URL, {
      cache: 'no-store',
      redirect: 'follow',
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new SheetSyncError(
        'تعذر قراءة شيت «الأفراد». تأكد أن الجدول ما زال مشاركًا للعرض العام ثم أعد المحاولة.',
      )
    }

    const text = await response.text()
    const start = text.replace(/^\uFEFF/, '').trimStart()
    if (/^<(?:!doctype|html)/i.test(start)) {
      throw new SheetSyncError(
        'أعاد Google Sheets صفحة ويب بدلًا من البيانات. تأكد من صلاحية رابط الجدول ثم أعد المحاولة.',
      )
    }

    return parseEmployeeSheet(text)
  } catch (error) {
    if (error instanceof SheetSyncError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new SheetSyncError(
        'انتهت مهلة الاتصال بـ Google Sheets. تحقق من الإنترنت ثم أعد المحاولة.',
      )
    }
    throw new SheetSyncError(
      'تعذر الاتصال بـ Google Sheets. تحقق من الإنترنت ثم أعد المحاولة.',
    )
  } finally {
    clearTimeout(timeout)
  }
}

function sameEmployee(left: Employee, right: Employee): boolean {
  return (
    left.name === right.name &&
    left.service === right.service &&
    left.batch === right.batch &&
    left.cycleStart === right.cycleStart &&
    left.startState === right.startState &&
    left.workDays === right.workDays &&
    left.leaveDays === right.leaveDays &&
    left.type === right.type &&
    left.notes === right.notes &&
    left.permitType === right.permitType &&
    left.permitStart === right.permitStart &&
    left.permitEnd === right.permitEnd
  )
}

/**
 * Merges the sheet rows into the current state by exact trimmed name:
 * existing people keep their ids and manual permits, new people are appended,
 * and app-only people are never deleted.
 */
export function mergeSheetEmployees(
  state: AppState,
  rows: SheetEmployeeRow[],
): SheetMergeResult {
  const now = new Date().toISOString()
  const employees = state.employees.map((employee) => ({ ...employee }))
  const byName = new Map<string, Employee>()
  employees.forEach((employee) => {
    if (!byName.has(employee.name)) byName.set(employee.name, employee)
  })

  const services = [...state.settings.services]
  const serviceSet = new Set(services)
  const permitTypes = state.settings.permitTypes.map((type) => ({ ...type }))
  const permitTypeSet = new Set(permitTypes.map((type) => type.name))
  const seen = new Set<string>()
  let nextOrder = Math.max(0, ...employees.map((employee) => employee.order)) + 1
  let added = 0
  let updated = 0
  let unchanged = 0
  let skipped = 0
  let servicesAdded = 0
  let permitTypesAdded = 0

  const addService = (service: string) => {
    if (!service || serviceSet.has(service)) return
    services.push(service)
    serviceSet.add(service)
    servicesAdded += 1
  }

  for (const row of rows) {
    const name = row.name.trim()
    if (!name || seen.has(name)) {
      skipped += 1
      continue
    }
    seen.add(name)

    const existing = byName.get(name)
    const base =
      existing ??
      normalizeEmployee({ name }, employees.length, state.settings)
    if (!base) {
      skipped += 1
      continue
    }

    const next: Employee = {
      ...base,
      name,
      service: row.service,
      batch: row.batch,
      cycleStart: row.cycleStart,
      startState: row.startState,
      workDays: row.workDays ?? base.workDays,
      leaveDays: row.leaveDays ?? base.leaveDays,
      type: row.type,
      notes: row.notes ?? base.notes,
      permitType: base.permitType,
      permitStart: base.permitStart,
      permitEnd: base.permitEnd,
    }

    if (row.permit) {
      next.permitType = row.permit.type
      next.permitStart = row.permit.start
      next.permitEnd = row.permit.end

      if (!permitTypeSet.has(row.permit.type)) {
        const typeName = row.permit.type
        permitTypes.push({
          name: typeName,
          days: Math.max(1, diffDays(row.permit.end, row.permit.start)),
          deductsLeave: !/مأمورية|يومي/.test(typeName),
        })
        permitTypeSet.add(row.permit.type)
        permitTypesAdded += 1
      }
    }

    addService(next.service)

    if (!existing) {
      next.id = makeId('emp')
      next.order = nextOrder
      nextOrder += 1
      next.createdAt = now
      next.updatedAt = now
      employees.push(next)
      byName.set(name, next)
      added += 1
      continue
    }

    if (sameEmployee(existing, next)) {
      unchanged += 1
      continue
    }

    next.updatedAt = now
    const employeeIndex = employees.findIndex(
      (employee) => employee.id === existing.id,
    )
    if (employeeIndex >= 0) employees[employeeIndex] = next
    byName.set(name, next)
    updated += 1
  }

  const summary: SheetSyncSummary = {
    sheetRows: rows.length,
    added,
    updated,
    unchanged,
    skipped,
    servicesAdded,
    permitTypesAdded,
  }

  if (!added && !updated && !servicesAdded && !permitTypesAdded) {
    return { state, summary }
  }

  return {
    state: {
      ...state,
      employees,
      settings: {
        ...state.settings,
        services,
        permitTypes,
      },
      updatedAt: now,
    },
    summary,
  }
}
