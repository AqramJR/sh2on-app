import { calcEmployee, getDashboardData, getDaySummary } from './calc'
import {
  formatFullDate,
  formatShortDate,
  formatTimestamp,
} from './dates'
import { makeId } from './seed'
import type {
  AppState,
  CoverageAlert,
  DailyException,
  DailySnapshot,
  DaySummary,
  Employee,
  EmployeeCalc,
  ServiceSummary,
} from './types'

export interface ExceptionRow {
  exception: DailyException
  employee: Employee
  calc: EmployeeCalc
}

export interface DayReport {
  date: string
  summary: DaySummary
  calcs: EmployeeCalc[]
  leave: EmployeeCalc[]
  exceptionRows: ExceptionRow[]
  services: ServiceSummary[]
}

export function getDayReport(state: AppState, date: string): DayReport {
  const calcs = state.employees.map((employee) =>
    calcEmployee(employee, date, state.settings, state.exceptions, {
      leaveAdjustments: state.leaveAdjustments,
    }),
  )
  const summary = getDaySummary(state, date)
  const dashboard = getDashboardData(state, date)
  const exceptionRows = state.exceptions
    .filter((exception) => exception.date === date)
    .map((exception) => {
      const employee = state.employees.find(
        (item) => item.id === exception.employeeId,
      )
      if (!employee) return null
      const calc = calcs.find((item) => item.employee.id === employee.id)
      return calc ? { exception, employee, calc } : null
    })
    .filter((row): row is ExceptionRow => row !== null)
    .sort((a, b) => a.employee.order - b.employee.order)

  return {
    date,
    summary,
    calcs,
    leave: calcs
      .filter((calc) => calc.status === 'leave')
      .sort((a, b) => a.employee.order - b.employee.order),
    exceptionRows,
    services: dashboard.services,
  }
}

export function buildDailySnapshot(
  state: AppState,
  date: string,
  note: string,
  actor: string,
  existingId?: string,
): DailySnapshot {
  const report = getDayReport(state, date)
  const coverage: CoverageAlert[] = report.summary.coverage.map((alert) => ({
    ...alert,
  }))
  return {
    id: existingId ?? makeId('snap'),
    date,
    createdAt: new Date().toISOString(),
    actor,
    note: note.trim().slice(0, 400),
    counts: {
      total: report.summary.total,
      present: report.summary.present,
      leave: report.summary.leave,
      unassigned: report.summary.unassigned,
      unscheduled: report.summary.unscheduled,
    },
    leave: report.leave.map((calc) => ({
      id: calc.employee.id,
      name: calc.employee.name,
      service: calc.employee.service,
      batch: calc.employee.batch,
      until: calc.returnDate,
      exception: calc.isException,
    })),
    services: report.services.map((summary) => ({
      service: summary.service,
      total: summary.total,
      present: summary.present,
      leave: summary.leave,
    })),
    coverage,
    exceptions: report.exceptionRows.length,
  }
}

export function isSnapshotStale(
  snapshot: DailySnapshot,
  state: AppState,
  date: string,
): boolean {
  const report = getDayReport(state, date)
  const currentLeave = report.leave
    .map((calc) => calc.employee.id)
    .sort()
    .join('|')
  const savedLeave = snapshot.leave
    .map((item) => item.id)
    .sort()
    .join('|')
  const currentCoverage = report.summary.coverage
    .map((alert) => `${alert.service}:${alert.gap}`)
    .sort()
    .join('|')
  const savedCoverage = snapshot.coverage
    .map((alert) => `${alert.service}:${alert.gap}`)
    .sort()
    .join('|')
  const currentServices = report.services
    .map(
      (summary) =>
        `${summary.service}:${summary.total}:${summary.present}:${summary.leave}`,
    )
    .sort()
    .join('|')
  const savedServices = snapshot.services
    .map(
      (summary) =>
        `${summary.service}:${summary.total}:${summary.present}:${summary.leave}`,
    )
    .sort()
    .join('|')

  return (
    snapshot.counts.total !== report.summary.total ||
    snapshot.counts.present !== report.summary.present ||
    snapshot.counts.leave !== report.summary.leave ||
    snapshot.counts.unassigned !== report.summary.unassigned ||
    snapshot.counts.unscheduled !== report.summary.unscheduled ||
    snapshot.exceptions !== report.exceptionRows.length ||
    currentLeave !== savedLeave ||
    currentCoverage !== savedCoverage ||
    currentServices !== savedServices
  )
}

export function buildWhatsAppSummary(state: AppState, date: string): string {
  const report = getDayReport(state, date)
  const snapshot = state.snapshots.find((item) => item.date === date)
  const stale = snapshot ? isSnapshotStale(snapshot, state, date) : false
  const lines: string[] = [
    `*كشف التشغيل — ${formatFullDate(date)}*`,
    state.settings.orgName ? `الجهة: ${state.settings.orgName}` : '',
    `الإجمالي: ${report.summary.total} | حاضر: ${report.summary.present} | إجازة: ${report.summary.leave}`,
  ]

  if (report.summary.unassigned > 0) {
    lines.push(`تحت التوزيع: ${report.summary.unassigned}`)
  }
  if (report.summary.unscheduled > 0) {
    lines.push(`غير مجدول: ${report.summary.unscheduled}`)
  }
  if (report.exceptionRows.length > 0) {
    lines.push(`استثناءات اليوم: ${report.exceptionRows.length}`)
  }

  lines.push('')
  if (snapshot) {
    lines.push(
      `*الاعتماد:* معتمد — ${formatTimestamp(snapshot.createdAt)}${stale ? ' (توجد تغييرات بعد الاعتماد)' : ''}`,
    )
  } else {
    lines.push('*الاعتماد:* غير معتمد حتى الآن')
  }

  if (report.summary.coverage.length > 0) {
    lines.push('')
    lines.push('*تنبيه تغطية الخدمات:*')
    report.summary.coverage.slice(0, 8).forEach((alert) => {
      lines.push(
        `• ${alert.service}: حاضر ${alert.present} من الحد ${alert.minimum}`,
      )
    })
    if (report.summary.coverage.length > 8) {
      lines.push(`• و${report.summary.coverage.length - 8} خدمة أخرى`)
    }
  } else {
    lines.push('')
    lines.push('*التغطية:* كل الخدمات ضمن الحد المحدد.')
  }

  lines.push('')
  if (report.leave.length > 0) {
    lines.push(`*الإجازات (${report.leave.length}):*`)
    report.leave.slice(0, 12).forEach((calc) => {
      const until =
        calc.status === 'leave' && calc.returnDate
          ? `حتى ${formatShortDate(calc.returnDate)}`
          : 'يوم واحد'
      lines.push(
        `• ${calc.employee.name} — ${calc.employee.service || 'بدون خدمة'} — ${until}`,
      )
    })
    if (report.leave.length > 12) {
      lines.push(`• و${report.leave.length - 12} فردًا آخرين`)
    }
  } else {
    lines.push('*الإجازات:* لا توجد إجازات في هذا اليوم.')
  }

  if (report.exceptionRows.length > 0) {
    lines.push('')
    lines.push(`*استثناءات اليوم (${report.exceptionRows.length}):*`)
    report.exceptionRows.slice(0, 10).forEach((row) => {
      const kind = row.exception.kind === 'leave' ? 'إجازة' : 'حضور'
      lines.push(
        `• ${row.employee.name}: ${kind}${row.exception.note ? ` — ${row.exception.note}` : ''}`,
      )
    })
    if (report.exceptionRows.length > 10) {
      lines.push(`• و${report.exceptionRows.length - 10} استثناءات أخرى`)
    }
  }

  return lines.filter((line, index, all) => line !== '' || all[index - 1] !== '').join('\n')
}

export type ShareResult = 'shared' | 'whatsapp' | 'copied' | 'cancelled'

/** Opens the native share sheet when available, then falls back to WhatsApp. */
export async function shareWhatsApp(text: string): Promise<ShareResult> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return 'cancelled'
      }
    }
  }

  const url = `https://wa.me/?text=${encodeURIComponent(text)}`
  const opened = window.open(url, '_blank', 'noopener,noreferrer')
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // The WhatsApp window is still open; copying is only a convenience.
  }
  return opened ? 'whatsapp' : 'copied'
}
