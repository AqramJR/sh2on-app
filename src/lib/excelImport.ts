import * as XLSX from 'xlsx'
import type {
  AppState,
  BatchId,
  EmployeeImportOptions,
  EmployeeImportRow,
  EmployeeImportSummary,
  StartState,
} from './types'
import { isValidISODate } from './dates'
import { mergeImportedEmployees } from './importMerge'

export interface ParsedWorkbook {
  rows: EmployeeImportRow[]
  header: string[]
  sheetName: string
  skipped: number
  warnings: string[]
}

export interface WorkbookPreview {
  parsed: ParsedWorkbook
  summary: EmployeeImportSummary
  previewState: AppState
}

const HEADER_ALIASES: Record<keyof EmployeeImportRow, string[]> = {
  id: ['id', 'employeeid', 'المعرف', 'معرف', 'الكود', 'كود', 'رقم', 'م'],
  name: [
    'الاسم',
    'اسم',
    'اسمالفرد',
    'اسمالفرد',
    'اسمالموظف',
    'الاسمبالكامل',
    'name',
    'employee',
    'employeename',
    'fullname',
  ],
  service: ['الخدمة', 'خدمة', 'المكان', 'الموقع', 'service', 'location', 'site'],
  batch: ['الدفعة', 'دفعة', 'batch', 'group'],
  cycleStart: [
    'بدايةالدورة',
    'تاريخبدايةالدورة',
    'بداية',
    'cyclestart',
    'cyclestartdate',
    'startdate',
  ],
  startState: ['حالةالبداية', 'البداية', 'startstate', 'start'],
  workDays: ['أيامالعمل', 'ايامالعمل', 'عمل', 'workdays', 'work'],
  leaveDays: ['أيامالإجازة', 'ايامالاجازة', 'إجازة', 'اجازة', 'leavedays', 'leave'],
  type: ['النوع', 'الفئة', 'type', 'category'],
  notes: ['ملاحظات', 'ملاحظة', 'notes', 'note', 'remarks'],
  permitType: ['نوعالإذن', 'الإذن', 'الاذن', 'نوعالاذن', 'permittype', 'permit'],
  permitStart: [
    'بدايةالإذن',
    'بدايةالاذن',
    'من',
    'permitstart',
    'permitfrom',
  ],
  permitEnd: ['نهايةالإذن', 'نهايةالاذن', 'إلى', 'الى', 'permitend', 'permitto'],
}

function normalizeHeader(value: string): string {
  return value
    .trim()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\s_\-.:/\\()[\]]/g, '')
    .toLowerCase()
}

const ALIAS_LOOKUP = new Map<string, keyof EmployeeImportRow>()
for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [
  keyof EmployeeImportRow,
  string[],
][]) {
  for (const alias of aliases) {
    ALIAS_LOOKUP.set(normalizeHeader(alias), field)
  }
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return dateToISO(value) ?? ''
  return String(value).trim()
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function dateToISO(value: Date): string | null {
  if (Number.isNaN(value.getTime())) return null
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

function excelSerialToISO(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 80000) return null
  const parsed = XLSX.SSF.parse_date_code(serial)
  if (!parsed || !parsed.y) return null
  return `${parsed.y}-${pad(parsed.m)}-${pad(parsed.d)}`
}

function isIsoText(value: string): boolean {
  return isValidISODate(value)
}

export function parseDateCell(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) return dateToISO(value)
  if (typeof value === 'number') return excelSerialToISO(value)
  const text = String(value).trim()
  if (!text) return null
  if (isIsoText(text)) return text
  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (isoMatch) {
    const iso = `${isoMatch[1]}-${pad(Number(isoMatch[2]))}-${pad(Number(isoMatch[3]))}`
    return isValidISODate(iso) ? iso : null
  }
  const dayFirst = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/)
  if (dayFirst) {
    let year = Number(dayFirst[3])
    if (year < 100) year += year > 50 ? 1900 : 2000
    const iso = `${year}-${pad(Number(dayFirst[2]))}-${pad(Number(dayFirst[1]))}`
    if (isValidISODate(iso)) return iso
  }
  const numeric = Number(text)
  if (Number.isFinite(numeric) && /^\d+(\.\d+)?$/.test(text)) {
    return excelSerialToISO(numeric)
  }
  const parsed = new Date(text)
  return Number.isNaN(parsed.getTime()) ? null : dateToISO(parsed)
}

function toInt(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const number =
    typeof value === 'number' ? value : Number(String(value).replace(/[^\d.-]/g, ''))
  if (!Number.isFinite(number)) return undefined
  return Math.max(0, Math.round(number))
}

function parseBatch(value: unknown): BatchId | undefined {
  const text = cellText(value)
  if (!text || text === '-' || text === '—') return ''
  const normalized = normalizeHeader(text)
  if (normalized === '1' || normalized === 'الاولي' || normalized === 'first') {
    return '1'
  }
  if (normalized === '2' || normalized === 'الثانيه' || normalized === 'second') {
    return '2'
  }
  if (normalized === '3' || normalized === 'الثالثه' || normalized === 'third') {
    return '3'
  }
  if (
    normalized.includes('مساند') ||
    normalized === 'none' ||
    normalized === 'بدون' ||
    normalized === '0'
  ) {
    return ''
  }
  return undefined
}

function parseStartState(value: unknown): StartState | undefined {
  const text = normalizeHeader(cellText(value))
  if (!text) return undefined
  if (text.includes('اجازه') || text === 'leave' || text === 'off') return 'إجازة'
  if (text.includes('عمل') || text.includes('حضور') || text === 'work') return 'عمل'
  return undefined
}

function detectHeaderRow(
  matrix: unknown[][],
): { index: number; mapping: Partial<Record<keyof EmployeeImportRow, number>> } | null {
  const limit = Math.min(matrix.length, 12)
  for (let index = 0; index < limit; index += 1) {
    const row = matrix[index] ?? []
    const mapping: Partial<Record<keyof EmployeeImportRow, number>> = {}
    row.forEach((cell, column) => {
      const header = normalizeHeader(cellText(cell))
      if (!header) return
      const field = ALIAS_LOOKUP.get(header)
      if (field && mapping[field] === undefined) mapping[field] = column
    })
    if (mapping.name !== undefined && Object.keys(mapping).length >= 2) {
      return { index, mapping }
    }
  }
  return null
}

function chooseSheetName(workbook: XLSX.WorkBook): string {
  const names = workbook.SheetNames
  return (
    names.find((name) => /أفراد|افراد|موظف|employee|data/i.test(name)) ?? names[0]
  )
}

export function parseEmployeesWorkbook(buffer: ArrayBuffer): ParsedWorkbook {
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    cellNF: false,
  })
  if (!workbook.SheetNames.length) {
    return {
      rows: [],
      header: [],
      sheetName: '',
      skipped: 0,
      warnings: ['الملف لا يحتوي على أي ورقة عمل.'],
    }
  }
  const sheetName = chooseSheetName(workbook)
  const sheet = workbook.Sheets[sheetName]
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
    blankrows: false,
  })
  const detected = detectHeaderRow(matrix)
  if (!detected) {
    return {
      rows: [],
      header: [],
      sheetName: workbook.SheetNames.includes(sheetName) ? sheetName : '',
      skipped: matrix.length,
      warnings: [
        'لم يتم العثور على صف عناوين يحتوي على «الاسم». تأكد من وجود عمود الاسم في الصف الأول أو ضمن أول 12 صفًا.',
      ],
    }
  }
  const headerRow = (matrix[detected.index] ?? []).map((cell) => cellText(cell))
  const warnings: string[] = []
  const rows: EmployeeImportRow[] = []
  let skipped = 0
  const missingBatch = detected.mapping.batch === undefined

  for (let index = detected.index + 1; index < matrix.length; index += 1) {
    const cells = matrix[index] ?? []
    const name = cellText(cells[detected.mapping.name!])
    if (!name) {
      const hasAny = cells.some((cell) => cellText(cell))
      if (hasAny) skipped += 1
      continue
    }
    if (normalizeHeader(name) === 'الاسم' || normalizeHeader(name) === 'name') {
      skipped += 1
      continue
    }
    const value = (field: keyof EmployeeImportRow): unknown =>
      detected.mapping[field] === undefined
        ? undefined
        : cells[detected.mapping[field]!]

    const row: EmployeeImportRow = { name }
    const id = cellText(value('id'))
    if (id) row.id = id
    if (detected.mapping.service !== undefined) {
      row.service = cellText(value('service'))
    }
    if (!missingBatch) row.batch = parseBatch(value('batch'))
    if (detected.mapping.cycleStart !== undefined) {
      row.cycleStart = parseDateCell(value('cycleStart'))
    }
    if (detected.mapping.startState !== undefined) {
      row.startState = parseStartState(value('startState'))
    }
    if (detected.mapping.workDays !== undefined) row.workDays = toInt(value('workDays'))
    if (detected.mapping.leaveDays !== undefined) {
      row.leaveDays = toInt(value('leaveDays'))
    }
    if (detected.mapping.type !== undefined) row.type = cellText(value('type'))
    if (detected.mapping.notes !== undefined) row.notes = cellText(value('notes'))
    if (detected.mapping.permitType !== undefined) {
      row.permitType = cellText(value('permitType'))
    }
    if (detected.mapping.permitStart !== undefined) {
      row.permitStart = parseDateCell(value('permitStart'))
    }
    if (detected.mapping.permitEnd !== undefined) {
      row.permitEnd = parseDateCell(value('permitEnd'))
    }
    rows.push(row)
  }

  if (!rows.length) {
    warnings.push('لم يتم العثور على صفوف بيانات صالحة بعد صف العناوين.')
  }
  if (missingBatch) {
    warnings.push('لا يوجد عمود «الدفعة»؛ سيتم الحفاظ على دفعة الموجودين وترك الجدد بدون دفعة.')
  }
  return {
    rows,
    header: headerRow.filter((cell) => cell !== ''),
    sheetName,
    skipped,
    warnings,
  }
}

export function previewImport(
  state: AppState,
  parsed: ParsedWorkbook,
  options: EmployeeImportOptions,
): WorkbookPreview {
  const merged = mergeImportedEmployees(state, parsed.rows, options, '')
  return {
    parsed,
    summary: merged.summary,
    previewState: merged.state,
  }
}

const TEMPLATE_HEADERS = [
  'الاسم',
  'الخدمة',
  'الدفعة',
  'بداية الدورة',
  'أيام العمل',
  'أيام الإجازة',
  'النوع',
  'ملاحظات',
  'نوع الإذن',
  'بداية الإذن',
  'نهاية الإذن',
]

export function buildImportTemplate(state: AppState): XLSX.WorkBook {
  const rows = state.employees
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((employee) => ({
      الاسم: employee.name,
      الخدمة: employee.service,
      الدفعة:
        employee.batch === '1'
          ? 'الأولى'
          : employee.batch === '2'
            ? 'الثانية'
            : employee.batch === '3'
              ? 'الثالثة'
              : 'مساندة',
      'بداية الدورة': employee.cycleStart ?? '',
      'أيام العمل': employee.workDays,
      'أيام الإجازة': employee.leaveDays,
      النوع: employee.type,
      ملاحظات: employee.notes,
      'نوع الإذن': employee.permitType,
      'بداية الإذن': employee.permitStart ?? '',
      'نهاية الإذن': employee.permitEnd ?? '',
    }))
  const sheet = XLSX.utils.json_to_sheet(rows, { header: TEMPLATE_HEADERS })
  sheet['!cols'] = TEMPLATE_HEADERS.map((header) => ({
    wch: header === 'الاسم' ? 30 : header === 'الخدمة' ? 20 : 14,
  }))
  const guide = XLSX.utils.aoa_to_sheet([
    ['قالب استيراد الأفراد'],
    ['املأ ورقة «الأفراد» ثم ارفع الملف من الإعدادات. لا تغيّر أسماء الأعمدة.'],
    ['الاسم إلزامي. يمكن ترك بقية الأعمدة فارغة للحفاظ على القيم الحالية.'],
    ['لتحديث فرد موجود اكتب اسمه كما هو في النظام.'],
  ])
  guide['!cols'] = [{ wch: 90 }]
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, 'الأفراد')
  XLSX.utils.book_append_sheet(workbook, guide, 'تعليمات')
  return workbook
}

export function downloadImportTemplate(state: AppState): void {
  const workbook = buildImportTemplate(state)
  XLSX.writeFile(workbook, 'قالب-استيراد-الأفراد.xlsx')
}

export function fileToArrayBuffer(file: File): Promise<ArrayBuffer> {
  return file.arrayBuffer()
}
