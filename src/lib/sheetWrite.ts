/**
 * Optional write-back from the app to Google Sheets through an Apps Script
 * Web App. The URL and token stay on this device only: they are never added to
 * Firestore or to the JSON backup.
 *
 * The app only writes to two additive tabs created by the Apps Script:
 * «سجل الحضور اليومي» and «الكشوف المعتمدة». The reference «الأفراد» tab is
 * never touched.
 */
import { batchLabel, isUnassignedService } from './calc'
import {
  formatShortDate,
  isValidISODate,
  weekdayName,
} from './dates'
import { getDayReport, isSnapshotStale } from './ops'
import type {
  AppState,
  DailySnapshot,
  EmployeeCalc,
} from './types'
import { UNASSIGNED_SERVICE } from './types'

export const SHEET_WRITE_CONFIG_KEY = 'sh2on.sheet.writeback.v1'
export const SHEET_WRITE_STATUS_KEY = 'sh2on.sheet.writeback.status.v1'
export const SHEET_WRITE_DAILY_TAB = 'سجل الحضور اليومي'
export const SHEET_WRITE_SNAPSHOTS_TAB = 'الكشوف المعتمدة'
export const SHEET_WRITE_SCHEMA_VERSION = 1

// These headers and their order must stay in sync with DAILY_HEADERS and
// SNAPSHOT_HEADERS in apps-script/Code.gs. The server rejects a row whose width
// does not match the current contract.
export const SHEET_WRITE_DAILY_HEADERS = [
  'التاريخ',
  'الفرد',
  'الخدمة / الموقع',
  'الدفعة',
  'الحالة',
  'بداية الإجازة / الإذن',
  'تاريخ العودة',
  'الإجازة القادمة',
  'استثناء يومي',
  'ملاحظة الاستثناء',
  'المصدر',
  'وقت الكتابة',
  'معرّف الفرد',
] as const

export const SHEET_WRITE_SNAPSHOT_HEADERS = [
  'التاريخ',
  'اليوم',
  'الإجمالي',
  'حاضر',
  'إجازة',
  'تحت التوزيع',
  'غير مجدول',
  'استثناءات',
  'تنبيهات التغطية',
  'نسبة الحضور %',
  'ملخص الخدمات',
  'الإجازات',
  'تفاصيل التغطية',
  'ملاحظة الاعتماد',
  'المعتمد',
  'وقت الاعتماد',
  'وقت الكتابة',
  'معرّف الكشف',
] as const

export interface SheetWriteConfig {
  url: string
  token: string
  autoDaily: boolean
  autoSnapshot: boolean
  updatedAt: string
}

export type SheetWriteConfigInput = Omit<SheetWriteConfig, 'updatedAt'>

export type SheetWriteScope = 'daily' | 'snapshot' | 'both'
export type SheetWriteMode = 'test' | SheetWriteScope

export interface SheetWriteResult {
  ok: boolean
  skipped?: boolean
  mode: SheetWriteMode
  at: string
  message: string
  date?: string
  dailyRows?: number
  snapshotRows?: number
  spreadsheet?: string
  code?: string
}

interface SheetAppResponse {
  ok?: boolean
  code?: string
  message?: string
  action?: string
  version?: string
  spreadsheet?: string
  spreadsheetId?: string
  dailyRows?: number
  snapshotRows?: number
  serverTime?: string
  sheets?: { daily?: string; snapshots?: string }
}

type SheetCell = string | number

interface WriteDayPayload {
  schemaVersion: number
  date: string
  generatedAt: string
  daily: { rows: SheetCell[][] } | null
  snapshot: { row: SheetCell[] } | null
}

const SOURCE_LABELS: Record<EmployeeCalc['source'], string> = {
  batch: 'الدفعة',
  cycle: 'دورة فردية',
  permit: 'إذن يدوي',
  daily: 'يومي',
  none: 'بدون جدولة',
}

const WRITE_TIMEOUT_MS = 25_000

class SheetWriteError extends Error {
  code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'SheetWriteError'
    this.code = code
  }
}

export function createBlankSheetWriteConfig(): SheetWriteConfig {
  return {
    url: '',
    token: '',
    autoDaily: true,
    autoSnapshot: true,
    updatedAt: '',
  }
}

export function loadSheetWriteConfig(): SheetWriteConfig {
  try {
    const raw = localStorage.getItem(SHEET_WRITE_CONFIG_KEY)
    if (!raw) return createBlankSheetWriteConfig()
    const parsed = JSON.parse(raw) as Partial<SheetWriteConfig>
    return {
      url: typeof parsed.url === 'string' ? parsed.url : '',
      token: typeof parsed.token === 'string' ? parsed.token : '',
      autoDaily: parsed.autoDaily !== false,
      autoSnapshot: parsed.autoSnapshot !== false,
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    }
  } catch {
    return createBlankSheetWriteConfig()
  }
}

export function validateSheetWriteConfig(
  input: Pick<SheetWriteConfig, 'url' | 'token'>,
): string | null {
  const url = input.url.trim()
  const token = input.token.trim()

  if (!url) return 'رابط Web App مطلوب.'
  if (url.length > 2048) return 'رابط Web App أطول من الحد المسموح.'
  if (!token) return 'رمز الكتابة (Token) مطلوب.'
  if (token.length < 16) return 'رمز الكتابة قصير جدًا — استخدم الرمز الذي يولده Apps Script.'
  if (token.length > 256) return 'رمز الكتابة أطول من الحد المسموح.'
  if (/\s/.test(token)) return 'رمز الكتابة لا يحتوي على مسافات. أعد نسخه كاملًا.'

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return 'صيغة رابط Web App غير صحيحة.'
  }

  const localHost =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '[::1]'
  if (
    parsed.protocol !== 'https:' &&
    !(localHost && parsed.protocol === 'http:')
  ) {
    return 'يجب أن يبدأ رابط Web App بـ https://. يُسمح بـ http فقط لاختبار محلي على localhost.'
  }
  if (parsed.username || parsed.password) {
    return 'لا تضع اسم مستخدم أو كلمة مرور داخل الرابط.'
  }
  if (
    parsed.hostname === 'docs.google.com' &&
    parsed.pathname.includes('/spreadsheets/')
  ) {
    return 'هذا رابط الجدول نفسه، وليس رابط Web App. استخدم رابط النشر المنتهي بـ /exec.'
  }
  if (
    parsed.hostname === 'script.google.com' &&
    !parsed.pathname.endsWith('/exec')
  ) {
    return 'رابط Apps Script يجب أن ينتهي بـ /exec (وليس /dev). انسخ Web app URL من نافذة النشر.'
  }

  return null
}

export function saveSheetWriteConfig(
  input: SheetWriteConfigInput,
): SheetWriteConfig {
  const normalized: SheetWriteConfig = {
    url: input.url.trim(),
    token: input.token.trim(),
    autoDaily: Boolean(input.autoDaily),
    autoSnapshot: Boolean(input.autoSnapshot),
    updatedAt: new Date().toISOString(),
  }
  const error = validateSheetWriteConfig(normalized)
  if (error) throw new Error(error)
  localStorage.setItem(SHEET_WRITE_CONFIG_KEY, JSON.stringify(normalized))
  return normalized
}

export function removeSheetWriteConfig(): void {
  try {
    localStorage.removeItem(SHEET_WRITE_CONFIG_KEY)
  } catch {
    // The in-memory config can still be cleared when storage is unavailable.
  }
}

export function isSheetWriteConfigured(config: SheetWriteConfig): boolean {
  if (!config.url || !config.token) return false
  return validateSheetWriteConfig(config) === null
}

export function loadSheetWriteStatus(): SheetWriteResult | null {
  try {
    const raw = localStorage.getItem(SHEET_WRITE_STATUS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SheetWriteResult>
    if (typeof parsed.message !== 'string' || typeof parsed.at !== 'string') {
      return null
    }
    if (
      parsed.mode !== 'test' &&
      parsed.mode !== 'daily' &&
      parsed.mode !== 'snapshot' &&
      parsed.mode !== 'both'
    ) {
      return null
    }
    return {
      ok: parsed.ok === true,
      skipped: parsed.skipped === true,
      mode: parsed.mode,
      at: parsed.at,
      message: parsed.message,
      date: typeof parsed.date === 'string' ? parsed.date : undefined,
      dailyRows:
        typeof parsed.dailyRows === 'number' ? parsed.dailyRows : undefined,
      snapshotRows:
        typeof parsed.snapshotRows === 'number' ? parsed.snapshotRows : undefined,
      spreadsheet:
        typeof parsed.spreadsheet === 'string' ? parsed.spreadsheet : undefined,
      code: typeof parsed.code === 'string' ? parsed.code : undefined,
    }
  } catch {
    return null
  }
}

export function saveSheetWriteStatus(result: SheetWriteResult): void {
  try {
    localStorage.setItem(SHEET_WRITE_STATUS_KEY, JSON.stringify(result))
  } catch {
    // Status persistence is a convenience; the latest result still stays in state.
  }
}

export function removeSheetWriteStatus(): void {
  try {
    localStorage.removeItem(SHEET_WRITE_STATUS_KEY)
  } catch {
    // Ignore unavailable storage.
  }
}

export function buildDailyRows(state: AppState, date: string): SheetCell[][] {
  const report = getDayReport(state, date)
  const writtenAt = new Date().toISOString()
  return report.calcs.map((calc) => {
    const employee = calc.employee
    const service = employee.service.trim() || UNASSIGNED_SERVICE
    const batch = employee.batch
      ? batchLabel(employee.batch)
      : isUnassignedService(employee.service)
        ? UNASSIGNED_SERVICE
        : 'الخدمات المساندة'
    return [
      date,
      employee.name,
      service,
      batch,
      calc.statusLabel,
      calc.status === 'leave' ? (calc.leaveStart ?? '') : '',
      calc.status === 'leave' ? (calc.returnDate ?? '') : '',
      calc.status === 'present' ? (calc.nextLeave ?? '') : '',
      calc.isException ? 'نعم' : '',
      calc.exceptionNote,
      SOURCE_LABELS[calc.source],
      writtenAt,
      employee.id,
    ]
  })
}

export function buildSnapshotRow(snapshot: DailySnapshot): SheetCell[] {
  const servicesText = snapshot.services.length
    ? snapshot.services
        .map(
          (service) =>
            `${service.service}: حاضر ${service.present} من ${service.total}${
              service.leave ? ` · إجازة ${service.leave}` : ''
            }`,
        )
        .join(' · ')
    : 'لا توجد خدمات مسجلة'
  const leaveText = snapshot.leave.length
    ? snapshot.leave
        .map((leave) => {
          const until = leave.until
            ? ` — حتى ${formatShortDate(leave.until)}`
            : ' — يوم واحد'
          return `${leave.name} (${leave.service || UNASSIGNED_SERVICE})${until}${
            leave.exception ? ' [استثناء]' : ''
          }`
        })
        .join(' · ')
    : 'لا توجد إجازات'
  const coverageText = snapshot.coverage.length
    ? snapshot.coverage
        .map(
          (alert) =>
            `${alert.service}: حاضر ${alert.present} من الحد ${alert.minimum} (ناقص ${alert.gap})`,
        )
        .join(' · ')
    : 'كل الخدمات ضمن الحد المحدد'
  const attendancePercent = snapshot.counts.total
    ? Math.round((snapshot.counts.present / snapshot.counts.total) * 1000) / 10
    : 0

  return [
    snapshot.date,
    weekdayName(snapshot.date),
    snapshot.counts.total,
    snapshot.counts.present,
    snapshot.counts.leave,
    snapshot.counts.unassigned,
    snapshot.counts.unscheduled,
    snapshot.exceptions,
    snapshot.coverage.length,
    attendancePercent,
    servicesText,
    leaveText,
    coverageText,
    snapshot.note || '',
    snapshot.actor || '',
    snapshot.createdAt,
    new Date().toISOString(),
    snapshot.id,
  ]
}

export async function testSheetWrite(
  config: SheetWriteConfig,
): Promise<SheetWriteResult> {
  const error = validateSheetWriteConfig(config)
  if (error) return failedResult('test', error, 'CONFIG')

  try {
    const response = await requestSheetApp(config, { action: 'health' })
    const spreadsheet = response.spreadsheet?.trim()
    return {
      ok: true,
      mode: 'test',
      at: new Date().toISOString(),
      message: spreadsheet
        ? `الاتصال ناجح بجدول «${spreadsheet}». التبويبان جاهزان للكتابة.`
        : 'الاتصال ناجح، والتبويبان جاهزان للكتابة.',
      spreadsheet: spreadsheet || undefined,
    }
  } catch (requestError) {
    return failedFromError('test', requestError)
  }
}

export async function pushDayToSheet(
  config: SheetWriteConfig,
  state: AppState,
  date: string,
  scopes: { daily: boolean; snapshot: boolean },
  snapshotOverride?: DailySnapshot | null,
): Promise<SheetWriteResult> {
  if (!scopes.daily && !scopes.snapshot) {
    return {
      ok: false,
      skipped: true,
      mode: 'both',
      at: new Date().toISOString(),
      message: 'الكتابة التلقائية إلى Google Sheets متوقفة.',
      date,
    }
  }

  const mode: SheetWriteMode =
    scopes.daily && scopes.snapshot
      ? 'both'
      : scopes.daily
        ? 'daily'
        : 'snapshot'
  const configError = validateSheetWriteConfig(config)
  if (configError) return failedResult(mode, configError, 'CONFIG', date)
  if (!isValidISODate(date)) {
    return failedResult(mode, 'تاريخ الكتابة غير صحيح.', 'BAD_DATE', date)
  }

  const snapshot =
    snapshotOverride ?? state.snapshots.find((item) => item.date === date) ?? null
  if (scopes.snapshot && !snapshot) {
    return failedResult(
      mode,
      'لا يوجد كشف معتمد لهذا التاريخ. اعتمد الكشف أولًا ثم أعد الإرسال.',
      'NO_SNAPSHOT',
      date,
    )
  }
  if (
    scopes.snapshot &&
    snapshot &&
    !snapshotOverride &&
    isSnapshotStale(snapshot, state, date)
  ) {
    return failedResult(
      mode,
      'تغيّرت البيانات بعد اعتماد الكشف. حدّث الاعتماد أولًا ثم أعد الإرسال إلى Google Sheets حتى يتطابق السجل مع الكشف.',
      'STALE_SNAPSHOT',
      date,
    )
  }

  let payload: WriteDayPayload
  try {
    payload = {
      schemaVersion: SHEET_WRITE_SCHEMA_VERSION,
      date,
      generatedAt: new Date().toISOString(),
      daily: scopes.daily ? { rows: buildDailyRows(state, date) } : null,
      snapshot:
        scopes.snapshot && snapshot ? { row: buildSnapshotRow(snapshot) } : null,
    }
  } catch {
    return failedResult(
      mode,
      'تعذر تجهيز بيانات اليوم للإرسال إلى Google Sheets. أعد المحاولة، وإن تكرر الخطأ أعد تحميل الصفحة.',
      'BUILD_FAILED',
      date,
    )
  }

  try {
    const response = await requestSheetApp(config, {
      action: 'writeDay',
      payload,
    })
    const dailyRows =
      typeof response.dailyRows === 'number'
        ? response.dailyRows
        : payload.daily?.rows.length
    const snapshotRows =
      typeof response.snapshotRows === 'number'
        ? response.snapshotRows
        : payload.snapshot
          ? 1
          : undefined
    const parts: string[] = []
    if (scopes.daily) {
      parts.push(
        `أُرسل ${dailyRows ?? 0} صفًا إلى «${SHEET_WRITE_DAILY_TAB}»`,
      )
    }
    if (scopes.snapshot) {
      parts.push(`حُدّث صف الاعتماد في «${SHEET_WRITE_SNAPSHOTS_TAB}»`)
    }
    return {
      ok: true,
      mode,
      at: new Date().toISOString(),
      message: `تم حفظ ${formatShortDate(date)}: ${parts.join('، و')}.`,
      date,
      dailyRows,
      snapshotRows,
      spreadsheet: response.spreadsheet?.trim() || undefined,
    }
  } catch (requestError) {
    return failedFromError(mode, requestError, date)
  }
}

async function requestSheetApp(
  config: SheetWriteConfig,
  body: Record<string, unknown>,
): Promise<SheetAppResponse> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), WRITE_TIMEOUT_MS)
  let response: Response

  try {
    response = await fetch(config.url.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, token: config.token.trim() }),
      signal: controller.signal,
      redirect: 'follow',
      credentials: 'omit',
      cache: 'no-store',
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new SheetWriteError(
        'TIMEOUT',
        'انتهت مهلة الاتصال بـ Apps Script. أعد المحاولة؛ الكتابة آمنة للتكرار لأنها تستبدل صفوف التاريخ نفسه.',
      )
    }
    throw new SheetWriteError(
      'NETWORK',
      'تعذر الاتصال بـ Apps Script. تأكد أن رابط /exec منشور بصلاحية «أي شخص» (Anyone)، ثم أعد المحاولة. الكتابة آمنة للتكرار.',
    )
  } finally {
    window.clearTimeout(timer)
  }

  let raw: string
  try {
    raw = await response.text()
  } catch {
    throw new SheetWriteError(
      'NETWORK_BODY',
      'انقطع الاتصال أثناء قراءة رد Apps Script. أعد المحاولة؛ الكتابة آمنة للتكرار.',
    )
  }
  if (!response.ok) {
    throw new SheetWriteError(
      'HTTP_' + response.status,
      response.status === 401 || response.status === 403
        ? 'رفض Apps Script الطلب. أعد نشر Web App بصلاحية «أي شخص» (Anyone) ثم حدّث الرابط.'
        : `أعاد Apps Script خطأ HTTP ${response.status}. تحقق من النشر ثم أعد المحاولة.`,
    )
  }

  let data: SheetAppResponse
  try {
    data = JSON.parse(raw) as SheetAppResponse
  } catch {
    if (raw.trimStart().startsWith('<')) {
      throw new SheetWriteError(
        'HTML_RESPONSE',
        'أعاد الرابط صفحة ويب بدل بيانات الكتابة. تأكد أنك نسخت رابط /exec من Web App منشور بصلاحية Anyone.',
      )
    }
    throw new SheetWriteError(
      'BAD_RESPONSE',
      'رد Apps Script غير مفهوم. تحقق من نسخة النشر ثم أعد المحاولة.',
    )
  }

  if (data.ok !== true) {
    throw new SheetWriteError(
      data.code || 'REQUEST_REJECTED',
      data.message || 'رفض Apps Script طلب الكتابة.',
    )
  }
  return data
}

function failedResult(
  mode: SheetWriteMode,
  message: string,
  code?: string,
  date?: string,
): SheetWriteResult {
  return {
    ok: false,
    mode,
    at: new Date().toISOString(),
    message,
    code,
    date,
  }
}

function failedFromError(
  mode: SheetWriteMode,
  error: unknown,
  date?: string,
): SheetWriteResult {
  if (error instanceof SheetWriteError) {
    return failedResult(mode, error.message, error.code, date)
  }
  if (error instanceof Error && error.message) {
    return failedResult(mode, error.message, 'UNKNOWN', date)
  }
  return failedResult(
    mode,
    'حدث خطأ غير متوقع أثناء الكتابة إلى Google Sheets.',
    'UNKNOWN',
    date,
  )
}
