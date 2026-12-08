const MS_PER_DAY = 86_400_000

export const ARABIC_WEEKDAYS = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
] as const

export const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const

export function isValidISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

export function toUtcTime(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

export function fromUtcTime(time: number): string {
  const date = new Date(time)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function todayISO(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addDays(iso: string, days: number): string {
  return fromUtcTime(toUtcTime(iso) + days * MS_PER_DAY)
}

export function diffDays(later: string, earlier: string): number {
  return Math.round((toUtcTime(later) - toUtcTime(earlier)) / MS_PER_DAY)
}

export function weekdayIndex(iso: string): number {
  return new Date(toUtcTime(iso)).getUTCDay()
}

export function weekdayName(iso: string): string {
  return ARABIC_WEEKDAYS[weekdayIndex(iso)]
}

export function monthName(iso: string): string {
  return ARABIC_MONTHS[Number(iso.slice(5, 7)) - 1]
}

/** 2/11/2026 — same shape used across the printed sheets. */
export function formatShortDate(iso: string): string {
  const [year, month, day] = iso.split('-')
  return `${Number(day)}/${Number(month)}/${year}`
}

/** 2 نوفمبر 2026 */
export function formatLongDate(iso: string): string {
  const day = Number(iso.slice(8, 10))
  return `${day} ${monthName(iso)} ${iso.slice(0, 4)}`
}

/** الاثنين 2 نوفمبر 2026 */
export function formatFullDate(iso: string): string {
  return `${weekdayName(iso)} ${formatLongDate(iso)}`
}

/** الاثنين الموافق 2/11/2026 */
export function formatWithWeekday(iso: string): string {
  return `${weekdayName(iso)} الموافق ${formatShortDate(iso)}`
}

/** إجازة حتى يوم الاثنين الموافق 2/11/2026 */
export function formatLeaveUntil(iso: string): string {
  return `إجازة حتى يوم ${formatWithWeekday(iso)}`
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${day}/${month}/${date.getFullYear()} — ${hours}:${minutes}`
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value)
}

export function isWeekend(iso: string): boolean {
  const day = weekdayIndex(iso)
  return day === 5 || day === 6
}

export function startOfMonthISO(iso: string): string {
  return `${iso.slice(0, 7)}-01`
}

export function endOfMonthISO(iso: string): string {
  const year = Number(iso.slice(0, 4))
  const month = Number(iso.slice(5, 7))
  const date = new Date(Date.UTC(year, month, 0))
  return fromUtcTime(date.getTime())
}

export function daysInMonth(iso: string): number {
  return Number(endOfMonthISO(iso).slice(8, 10))
}
