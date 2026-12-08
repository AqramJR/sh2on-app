import { calcEmployee, employeeStatusText, permitStatus } from './calc'
import { formatShortDate, todayISO } from './dates'
import type { AppState, Employee } from './types'
import { UNASSIGNED_SERVICE } from './types'

function downloadBlob(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function stamp(): string {
  return todayISO()
}

export function exportBackup(state: AppState): void {
  downloadBlob(
    `نسخة-احتياطية-الإجازات-${stamp()}.json`,
    JSON.stringify(state, null, 2),
    'application/json;charset=utf-8',
  )
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

function csvRows(rows: unknown[][]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}

function batchLabel(employee: Employee): string {
  return employee.batch ? `الدفعة ${employee.batch}` : 'مساندة'
}

export function exportEmployeesCSV(state: AppState, date = todayISO()): void {
  const rows: unknown[][] = [
    [
      'م',
      'الاسم',
      'الخدمة / الموقع',
      'الدفعة',
      'بداية الدورة',
      'حالة البداية',
      'مدة العمل (يوم)',
      'مدة الإجازة (يوم)',
      'نوع الإذن',
      'بداية الإجازة',
      'تاريخ العودة',
      'الحالة',
      'ملاحظات',
    ],
  ]

  state.employees
    .slice()
    .sort((a, b) => a.order - b.order)
    .forEach((employee, index) => {
      const calc = calcEmployee(employee, date, state.settings, state.exceptions, {
        leaveAdjustments: state.leaveAdjustments,
      })
      rows.push([
        index + 1,
        employee.name,
        employee.service || UNASSIGNED_SERVICE,
        batchLabel(employee),
        employee.cycleStart ? formatShortDate(employee.cycleStart) : '',
        employee.startState,
        employee.workDays,
        employee.leaveDays,
        employee.type,
        calc.leaveStart ? formatShortDate(calc.leaveStart) : '',
        calc.returnDate ? formatShortDate(calc.returnDate) : '',
        employeeStatusText(calc),
        employee.notes,
      ])
    })

  downloadBlob(
    `الأفراد-${date}.csv`,
    csvRows(rows),
    'text/csv;charset=utf-8',
  )
}

export function exportDailyCSV(state: AppState, date = todayISO()): void {
  const rows: unknown[][] = [
    ['م', 'الاسم', 'الخدمة / الموقع', 'الدفعة', 'الحالة', 'تاريخ العودة'],
  ]
  state.employees
    .slice()
    .sort((a, b) => a.order - b.order)
    .forEach((employee, index) => {
      const calc = calcEmployee(employee, date, state.settings, state.exceptions, {
        leaveAdjustments: state.leaveAdjustments,
      })
      rows.push([
        index + 1,
        employee.name,
        employee.service || UNASSIGNED_SERVICE,
        batchLabel(employee),
        employeeStatusText(calc),
        calc.status === 'leave' && calc.returnDate
          ? formatShortDate(calc.returnDate)
          : '',
      ])
    })
  downloadBlob(
    `الحضور-اليومي-${date}.csv`,
    csvRows(rows),
    'text/csv;charset=utf-8',
  )
}

export function exportPermitsCSV(state: AppState): void {
  const rows: unknown[][] = [
    [
      'م',
      'الاسم',
      'الخدمة',
      'نوع الإذن',
      'تاريخ البداية',
      'المدة (يوم)',
      'تاريخ العودة',
      'الحالة',
      'الملاحظات',
      'المطابقة',
    ],
  ]
  const today = todayISO()
  state.permits
    .slice()
    .sort((a, b) => a.order - b.order)
    .forEach((permit, index) => {
      const employee = permit.employeeId
        ? state.employees.find((item) => item.id === permit.employeeId)
        : state.employees.find((item) => item.name === permit.name)
      rows.push([
        index + 1,
        permit.name,
        permit.service,
        permit.type,
        formatShortDate(permit.start),
        permit.days,
        formatShortDate(permit.returnDate),
        permitStatus(permit, today),
        permit.note,
        employee ? 'مطابق' : 'غير مطابق',
      ])
    })
  downloadBlob('الأذونات.csv', csvRows(rows), 'text/csv;charset=utf-8')
}

export function exportAllCSV(state: AppState, date = todayISO()): void {
  exportEmployeesCSV(state, date)
}
