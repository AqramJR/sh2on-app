import {
  addDays,
  diffDays,
  formatLeaveUntil,
  formatWithWeekday,
  todayISO,
} from './dates'
import type {
  AppSettings,
  AppState,
  BatchId,
  BatchSummary,
  CoverageAlert,
  DailyException,
  DashboardData,
  DayLookahead,
  DaySummary,
  Employee,
  EmployeeCalc,
  EmployeeStatus,
  LeaveAdjustment,
  Permit,
  PermitStatus,
  ServiceSummary,
} from './types'
import { UNASSIGNED_SERVICE } from './types'

export const BATCH_LABELS: Record<Exclude<BatchId, ''>, string> = {
  '1': 'الدفعة الأولى',
  '2': 'الدفعة الثانية',
  '3': 'الدفعة الثالثة',
}

export const STATUS_LABELS: Record<EmployeeStatus, string> = {
  present: 'حاضر',
  leave: 'في إجازة',
  unassigned: 'تحت التوزيع',
  unscheduled: 'غير مجدول',
}

const MISSION_PERMIT_PATTERN = /م[أاآ]موري[ةه]/

/**
 * Mission permits are a special case: the person is out on an assignment,
 * not on leave. They stay present in every daily count and never get a leave
 * or return date, exactly like daily staff.
 */
export function isMissionPermit(employee: Employee): boolean {
  return (
    MISSION_PERMIT_PATTERN.test(employee.permitType) ||
    MISSION_PERMIT_PATTERN.test(employee.type)
  )
}

/**
 * Daily staff (يومي) work every day and never enter a leave cycle. They stay
 * present with no leave/return dates, exactly like mission permits.
 */
export function isDailyStaff(employee: Employee): boolean {
  return employee.service.trim() === 'يومي' || employee.type.trim() === 'يومي'
}

const GATE_SERVICES = new Set([
  'استعلامات',
  'بوابة امامية',
  'بوابة خلفية',
  'حماية',
])

export function isGateService(service: string): boolean {
  const trimmed = service.trim()
  return (
    GATE_SERVICES.has(trimmed) ||
    trimmed.startsWith('بوابة') ||
    trimmed.includes('استعلام')
  )
}

export interface CalcOptions {
  allowUnassigned?: boolean
  leaveAdjustments?: LeaveAdjustment[]
}

/**
 * A deduction delays the next leave: every negative adjustment recorded in the
 * cycle before a leave moves that leave's start forward by one day. The return
 * date stays unchanged, so the person works the deducted days and then leaves.
 *
 * The window starts at the previous leave's start, which means each deduction
 * applies to exactly one upcoming leave and never shifts later cycles again.
 */
export function deductionShiftDays(
  employee: Employee,
  leaveStart: string,
  leaveDays: number,
  cycleLength: number,
  adjustments: LeaveAdjustment[] = [],
): number {
  if (leaveDays <= 0 || cycleLength <= 0 || !adjustments.length) return 0
  const windowStart = addDays(leaveStart, -cycleLength)
  // A manual permit is its own leave request: deductions already applied to it
  // must not delay the regular cycle that follows it a second time.
  const permitStart = employee.permitStart
  const lowerBound =
    permitStart && permitStart > windowStart && permitStart < leaveStart
      ? permitStart
      : windowStart
  const total = adjustments.reduce((sum, item) => {
    if (item.employeeId !== employee.id) return sum
    if (item.days >= 0) return sum
    if (item.date <= lowerBound || item.date > leaveStart) return sum
    return sum + Math.round(Math.abs(item.days))
  }, 0)
  // Keep at least one leave day; a bigger deduction cannot erase the leave.
  return Math.min(total, Math.max(0, leaveDays - 1))
}

/** The work+leave cycle used to decide how far back a deduction reaches. */
export function leaveCycleLength(employee: Employee, settings: AppSettings): number {
  if (employee.batch) {
    return Math.max(1, settings.batches.workDays + settings.batches.leaveDays)
  }
  const personal =
    Math.max(0, employee.workDays) + Math.max(0, employee.leaveDays)
  if (personal > 0) return personal
  return Math.max(
    1,
    settings.defaults.workDays + settings.defaults.leaveDays,
  )
}

/**
 * The permit register is dated, so an entry imported as «نشط» becomes
 * «منتهي» once its return date passes. Cancelling is always manual.
 */
export function permitStatus(
  permit: Permit,
  date: string = todayISO(),
): PermitStatus {
  if (permit.status === 'ملغي' || permit.status === 'منتهي') {
    return permit.status
  }
  return permit.returnDate <= date ? 'منتهي' : 'نشط'
}

function mod(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor
}

export function isUnassignedService(service: string): boolean {
  const trimmed = service.trim()
  return trimmed === '' || trimmed === UNASSIGNED_SERVICE
}

export function batchLabel(batch: BatchId): string {
  return batch ? BATCH_LABELS[batch] : 'الخدمات المساندة'
}

function baseResult(employee: Employee): EmployeeCalc {
  return {
    employee,
    status: 'unscheduled',
    statusLabel: STATUS_LABELS.unscheduled,
    leaveStart: null,
    returnDate: null,
    nextLeave: null,
    daysToReturn: null,
    daysToNextLeave: null,
    isLeavingToday: false,
    isReturningToday: false,
    source: 'none',
    batchIndex: null,
    cycleStart: null,
    deductionShift: 0,
    isException: false,
    exceptionNote: '',
  }
}

function leaveResult(
  employee: Employee,
  leaveStart: string,
  returnDate: string,
  date: string,
  source: EmployeeCalc['source'],
  batchIndex: number | null,
  cycleStart: string | null,
  isLeavingToday = false,
): EmployeeCalc {
  return {
    employee,
    status: 'leave',
    statusLabel: STATUS_LABELS.leave,
    leaveStart,
    returnDate,
    nextLeave: leaveStart,
    daysToReturn: Math.max(0, diffDays(returnDate, date)),
    daysToNextLeave: 0,
    isLeavingToday,
    isReturningToday: false,
    source,
    batchIndex,
    cycleStart,
    deductionShift: 0,
    isException: false,
    exceptionNote: '',
  }
}

function presentResult(
  employee: Employee,
  nextLeave: string | null,
  returnDate: string | null,
  date: string,
  source: EmployeeCalc['source'],
  batchIndex: number | null,
  cycleStart: string | null,
  isReturningToday = false,
): EmployeeCalc {
  return {
    employee,
    status: 'present',
    statusLabel: STATUS_LABELS.present,
    leaveStart: nextLeave,
    returnDate,
    nextLeave,
    daysToReturn: null,
    daysToNextLeave: nextLeave ? Math.max(0, diffDays(nextLeave, date)) : null,
    isLeavingToday: false,
    isReturningToday,
    source,
    batchIndex,
    cycleStart,
    deductionShift: 0,
    isException: false,
    exceptionNote: '',
  }
}

function withException(
  calc: EmployeeCalc,
  exception: DailyException | undefined,
  date: string,
): EmployeeCalc {
  if (!exception) return calc

  if (exception.kind === 'present') {
    return {
      ...calc,
      status: 'present',
      statusLabel: 'حاضر (استثناء)',
      leaveStart: null,
      returnDate: null,
      nextLeave: null,
      daysToReturn: null,
      daysToNextLeave: null,
      isLeavingToday: false,
      isReturningToday: false,
      isException: true,
      exceptionNote: exception.note,
    }
  }

  return {
    ...calc,
    status: 'leave',
    statusLabel: 'إجازة (استثناء)',
    leaveStart: date,
    returnDate: null,
    nextLeave: date,
    daysToReturn: null,
    daysToNextLeave: 0,
    isLeavingToday: false,
    isReturningToday: false,
    isException: true,
    exceptionNote: exception.note,
  }
}

export function calcEmployee(
  employee: Employee,
  date: string,
  settings: AppSettings,
  exceptions: DailyException[] = [],
  options: CalcOptions = {},
): EmployeeCalc {
  const result = baseResult(employee)

  if (!options.allowUnassigned && isUnassignedService(employee.service)) {
    result.status = 'unassigned'
    result.statusLabel = STATUS_LABELS.unassigned
    return result
  }

  const exception = exceptions.find(
    (item) => item.employeeId === employee.id && item.date === date,
  )

  // Mission permits never count as leave. Return a plain present result with
  // no leave/return dates before any cycle or manual-permit handling.
  if (isMissionPermit(employee) || isDailyStaff(employee)) {
    return withException(
      presentResult(
        employee,
        null,
        null,
        date,
        isDailyStaff(employee) ? 'daily' : 'permit',
        employee.batch ? Number(employee.batch) : null,
        null,
      ),
      exception,
      date,
    )
  }

  // A manual permit (إذن يدوي) overrides the regular cycle while it is active.
  // Deductions recorded before it move its start and shorten the leave, while
  // the return date stays exactly as entered.
  if (
    employee.permitType &&
    employee.permitStart &&
    employee.permitEnd
  ) {
    const permitDays = Math.max(
      0,
      diffDays(employee.permitEnd, employee.permitStart),
    )
    const permitShift = deductionShiftDays(
      employee,
      employee.permitStart,
      permitDays,
      leaveCycleLength(employee, settings),
      options.leaveAdjustments,
    )
    const permitStart = addDays(employee.permitStart, permitShift)

    if (date >= permitStart && date < employee.permitEnd) {
      const calc = leaveResult(
        employee,
        permitStart,
        employee.permitEnd,
        date,
        'permit',
        employee.batch ? Number(employee.batch) : null,
        null,
        date === permitStart,
      )
      calc.deductionShift = permitShift
      return withException(calc, exception, date)
    }

    if (date >= employee.permitStart && date < permitStart) {
      const calc = presentResult(
        employee,
        permitStart,
        employee.permitEnd,
        date,
        'permit',
        employee.batch ? Number(employee.batch) : null,
        null,
      )
      calc.deductionShift = permitShift
      return withException(calc, exception, date)
    }
  }

  let calc: EmployeeCalc

  if (employee.batch) {
    const batchIndex = Number(employee.batch)
    const { start, workDays, leaveDays, offset, count } = settings.batches
    const cycleLength = workDays + leaveDays

    if (
      !start ||
      batchIndex < 1 ||
      batchIndex > Math.max(3, count) ||
      cycleLength <= 0
    ) {
      return withException(result, exception, date)
    }

    const anchor = addDays(start, (batchIndex - 1) * offset)
    if (date < anchor) {
      const baseLeaveStart = addDays(anchor, workDays)
      const returnDate = addDays(baseLeaveStart, leaveDays)
      const shift = deductionShiftDays(
        employee,
        baseLeaveStart,
        leaveDays,
        cycleLength,
        options.leaveAdjustments,
      )
      const leaveStart = addDays(baseLeaveStart, shift)
      calc = presentResult(
        employee,
        leaveStart,
        returnDate,
        date,
        'batch',
        batchIndex,
        anchor,
      )
      calc.deductionShift = shift
    } else {
      const elapsed = diffDays(date, anchor)
      const pos = mod(elapsed, cycleLength)
      const cycleStart = addDays(anchor, Math.floor(elapsed / cycleLength) * cycleLength)
      const baseLeaveStart = addDays(cycleStart, workDays)
      const returnDate = addDays(baseLeaveStart, leaveDays)
      const shift = deductionShiftDays(
        employee,
        baseLeaveStart,
        leaveDays,
        cycleLength,
        options.leaveAdjustments,
      )
      const leaveStart = addDays(baseLeaveStart, shift)

      if (leaveDays > 0 && date >= leaveStart) {
        calc = leaveResult(
          employee,
          leaveStart,
          returnDate,
          date,
          'batch',
          batchIndex,
          cycleStart,
          date === leaveStart,
        )
      } else {
        calc = presentResult(
          employee,
          leaveStart,
          returnDate,
          date,
          'batch',
          batchIndex,
          cycleStart,
          pos === 0 && elapsed >= cycleLength,
        )
      }
      calc.deductionShift = shift
    }
  } else {
    const workDays = Math.max(0, employee.workDays)
    const leaveDays = Math.max(0, employee.leaveDays)
    const cycleLength = workDays + leaveDays

    if (!employee.cycleStart || cycleLength <= 0) {
      return withException(result, exception, date)
    }

    const elapsed = diffDays(date, employee.cycleStart)
    const pos = mod(elapsed, cycleLength)
    const cycleStart = addDays(date, -pos)

    if (employee.startState === 'إجازة') {
      if (leaveDays > 0 && pos < leaveDays) {
        // The first cycle starts inside the leave period. The leave therefore
        // ends after `leaveDays` from the cycle start — not after a full
        // work+leave cycle. The old code showed the following leave date.
        const leaveEnd = addDays(cycleStart, leaveDays)
        const shift = deductionShiftDays(
          employee,
          cycleStart,
          leaveDays,
          cycleLength,
          options.leaveAdjustments,
        )
        const leaveStart = addDays(cycleStart, shift)
        calc =
          date >= leaveStart
            ? leaveResult(
                employee,
                leaveStart,
                leaveEnd,
                date,
                'cycle',
                null,
                cycleStart,
                date === leaveStart,
              )
            : presentResult(
                employee,
                leaveStart,
                leaveEnd,
                date,
                'cycle',
                null,
                cycleStart,
              )
        calc.deductionShift = shift
      } else {
        const baseLeaveStart = addDays(cycleStart, cycleLength)
        const returnDate = addDays(baseLeaveStart, leaveDays)
        const shift = deductionShiftDays(
          employee,
          baseLeaveStart,
          leaveDays,
          cycleLength,
          options.leaveAdjustments,
        )
        const nextLeave = addDays(baseLeaveStart, shift)
        calc = presentResult(
          employee,
          nextLeave,
          returnDate,
          date,
          'cycle',
          null,
          cycleStart,
          leaveDays > 0 && pos === leaveDays,
        )
        calc.deductionShift = shift
      }
    } else {
      const baseLeaveStart = addDays(cycleStart, workDays)
      const returnDate = addDays(baseLeaveStart, leaveDays)
      const shift = deductionShiftDays(
        employee,
        baseLeaveStart,
        leaveDays,
        cycleLength,
        options.leaveAdjustments,
      )
      const leaveStart = addDays(baseLeaveStart, shift)

      if (leaveDays > 0 && date >= leaveStart) {
        calc = leaveResult(
          employee,
          leaveStart,
          returnDate,
          date,
          'cycle',
          null,
          cycleStart,
          date === leaveStart,
        )
      } else {
        calc = presentResult(
          employee,
          leaveStart,
          returnDate,
          date,
          'cycle',
          null,
          cycleStart,
          pos === 0 && elapsed >= cycleLength,
        )
      }
      calc.deductionShift = shift
    }
  }

  // A future manual permit is surfaced as the next leave even when the
  // employee is currently present.
  if (
    calc.status === 'present' &&
    employee.permitType &&
    employee.permitStart &&
    employee.permitEnd &&
    employee.permitStart > date
  ) {
    const permitDays = Math.max(
      0,
      diffDays(employee.permitEnd, employee.permitStart),
    )
    const permitShift = deductionShiftDays(
      employee,
      employee.permitStart,
      permitDays,
      leaveCycleLength(employee, settings),
      options.leaveAdjustments,
    )
    const permitStart = addDays(employee.permitStart, permitShift)
    if (!calc.nextLeave || permitStart < calc.nextLeave) {
      calc.nextLeave = permitStart
      calc.leaveStart = permitStart
      calc.returnDate = employee.permitEnd
      calc.daysToNextLeave = diffDays(permitStart, date)
      calc.deductionShift = permitShift
    }
  }

  return withException(calc, exception, date)
}

/** Text used on the daily sheet and the shared list rows. */
export function employeeStatusText(calc: EmployeeCalc): string {
  if (calc.status === 'leave' && calc.returnDate) {
    return formatLeaveUntil(calc.returnDate)
  }
  return calc.statusLabel
}

export function movementText(calc: EmployeeCalc): string {
  if (calc.status === 'leave' && calc.returnDate) {
    return `حتى ${formatWithWeekday(calc.returnDate)}`
  }
  if (calc.status === 'present' && calc.nextLeave) {
    return `إجازة من ${formatWithWeekday(calc.nextLeave)}`
  }
  return calc.statusLabel
}

function resolveServiceName(service: string): string {
  return service.trim() || 'بدون خدمة'
}

function sortServices(
  names: string[],
  settings: AppSettings,
): string[] {
  const order = new Map(settings.services.map((service, index) => [service, index]))
  return [...names].sort((a, b) => {
    const aIndex = order.get(a) ?? Number.MAX_SAFE_INTEGER
    const bIndex = order.get(b) ?? Number.MAX_SAFE_INTEGER
    if (aIndex !== bIndex) return aIndex - bIndex
    return a.localeCompare(b, 'ar')
  })
}

function serviceSummaries(
  calcs: EmployeeCalc[],
  settings: AppSettings,
): ServiceSummary[] {
  const serviceMap = new Map<string, ServiceSummary>()
  for (const calc of calcs) {
    // People under distribution are not a service. They stay in the headline
    // count and the dedicated KPI, but never in service totals or filters.
    if (calc.status === 'unassigned') continue
    const service = resolveServiceName(calc.employee.service)
    const current = serviceMap.get(service) ?? {
      service,
      total: 0,
      present: 0,
      leave: 0,
      unassigned: 0,
      unscheduled: 0,
    }
    current.total += 1
    current[calc.status] += 1
    serviceMap.set(service, current)
  }

  return sortServices([...serviceMap.keys()], settings).map(
    (service) => serviceMap.get(service)!,
  )
}

export function getCoverageAlerts(
  services: ServiceSummary[],
  settings: AppSettings,
): CoverageAlert[] {
  if (!settings.coverage.enabled) return []
  return services
    .map((summary) => {
      const minimum = settings.coverage.minimums[summary.service] ?? 1
      if (minimum <= 0 || summary.present >= minimum) return null
      return {
        service: summary.service,
        present: summary.present,
        minimum,
        total: summary.total,
        leave: summary.leave,
        gap: minimum - summary.present,
      }
    })
    .filter((alert): alert is CoverageAlert => alert !== null)
    .sort((a, b) => b.gap - a.gap || a.service.localeCompare(b.service, 'ar'))
}

export function getDashboardData(
  state: AppState,
  date: string,
  serviceFilter = '',
): DashboardData {
  const employees = state.employees.filter(
    (employee) =>
      !serviceFilter ||
      resolveServiceName(employee.service) === serviceFilter,
  )
  const calcs = employees.map((employee) =>
    calcEmployee(employee, date, state.settings, state.exceptions, {
      leaveAdjustments: state.leaveAdjustments,
    }),
  )

  const present = calcs.filter((calc) => calc.status === 'present').length
  const leave = calcs.filter((calc) => calc.status === 'leave').length
  const unassigned = calcs.filter((calc) => calc.status === 'unassigned').length
  const unscheduled = calcs.filter((calc) => calc.status === 'unscheduled').length

  const services = serviceSummaries(calcs, state.settings)

  const batches: BatchSummary[] = (['1', '2', '3'] as const)
    .map((batch) => {
      const batchCalcs = calcs.filter(
        (calc) =>
          calc.employee.batch === batch && calc.status !== 'unassigned',
      )
      const countPresent = batchCalcs.filter(
        (calc) => calc.status === 'present',
      ).length
      const countLeave = batchCalcs.filter((calc) => calc.status === 'leave').length
      const first = batchCalcs[0]
      const status: EmployeeStatus | 'mixed' =
        !first || batchCalcs.length === 0
          ? 'unscheduled'
          : countLeave === batchCalcs.length
            ? 'leave'
            : countPresent === batchCalcs.length
              ? 'present'
              : 'mixed'
      const statusLabel =
        status === 'mixed'
          ? 'مختلط'
          : status === 'present'
            ? 'حاضر'
            : status === 'leave'
              ? 'في إجازة'
              : 'غير مجدول'

      // The batch card shows the nearest event for the whole group. A single
      // shifted employee must not make the whole batch look delayed.
      const changes: { date: string; label: string }[] = []
      for (const calc of batchCalcs) {
        if (calc.status === 'present' && calc.leaveStart) {
          changes.push({ date: calc.leaveStart, label: 'بداية الإجازة' })
        } else if (calc.status === 'leave' && calc.returnDate) {
          changes.push({ date: calc.returnDate, label: 'العودة للعمل' })
        }
      }
      changes.sort((a, b) => a.date.localeCompare(b.date))
      const nextChange = changes[0]?.date ?? null
      const nextChangeLabel = changes[0]?.label ?? ''

      return {
        batch,
        label: batchLabel(batch),
        total: batchCalcs.length,
        present: countPresent,
        leave: countLeave,
        status,
        statusLabel,
        nextChange,
        nextChangeLabel,
      }
    })
    .filter((batch) => batch.total > 0)

  const lookahead: DayLookahead[] = []
  const days = Math.max(1, state.settings.defaults.lookaheadDays)
  for (let index = 0; index <= days; index += 1) {
    const day = addDays(date, index)
    const dayCalcs = employees.map((employee) =>
      calcEmployee(employee, day, state.settings, state.exceptions, {
        leaveAdjustments: state.leaveAdjustments,
      }),
    )
    lookahead.push({
      date: day,
      leaving: dayCalcs.filter((calc) => calc.isLeavingToday),
      returning: dayCalcs.filter((calc) => calc.isReturningToday),
      present: dayCalcs.filter((calc) => calc.status === 'present').length,
      leave: dayCalcs.filter((calc) => calc.status === 'leave').length,
    })
  }

  return {
    date,
    total: calcs.length,
    present,
    leave,
    unassigned,
    unscheduled,
    leavingToday: calcs.filter((calc) => calc.isLeavingToday),
    returningToday: calcs.filter((calc) => calc.isReturningToday),
    services,
    batches,
    coverage: getCoverageAlerts(services, state.settings),
    lookahead,
  }
}

/** A lightweight day summary used by the calendar, snapshots and alerts. */
export function getDaySummary(state: AppState, date: string): DaySummary {
  const calcs = state.employees.map((employee) =>
    calcEmployee(employee, date, state.settings, state.exceptions, {
      leaveAdjustments: state.leaveAdjustments,
    }),
  )
  const services = serviceSummaries(calcs, state.settings)
  return {
    date,
    total: calcs.length,
    present: calcs.filter((calc) => calc.status === 'present').length,
    leave: calcs.filter((calc) => calc.status === 'leave').length,
    unassigned: calcs.filter((calc) => calc.status === 'unassigned').length,
    unscheduled: calcs.filter((calc) => calc.status === 'unscheduled').length,
    exceptions: state.exceptions.filter((item) => item.date === date).length,
    coverage: getCoverageAlerts(services, state.settings),
  }
}

export interface DailyGroup {
  key: string
  batch: BatchId
  title: string
  subtitle: string
  calcs: EmployeeCalc[]
  status: EmployeeStatus | 'mixed'
  statusLabel: string
}

export function getDailyGroups(
  state: AppState,
  date: string,
): DailyGroup[] {
  const calcs = state.employees
    .filter((employee) => !isUnassignedService(employee.service))
    .map((employee) =>
      calcEmployee(employee, date, state.settings, state.exceptions, {
        leaveAdjustments: state.leaveAdjustments,
      }),
    )
  const groups: DailyGroup[] = []

  for (const batch of ['1', '2', '3'] as const) {
    const batchCalcs = calcs
      .filter((calc) => calc.employee.batch === batch)
      .sort((a, b) => a.employee.order - b.employee.order)
    if (!batchCalcs.length) continue
    const leave = batchCalcs.filter((calc) => calc.status === 'leave').length
    const present = batchCalcs.filter((calc) => calc.status === 'present').length
    const status: EmployeeStatus | 'mixed' =
      leave === batchCalcs.length ? 'leave' : present === batchCalcs.length ? 'present' : 'mixed'
    groups.push({
      key: `batch-${batch}`,
      batch,
      title: BATCH_LABELS[batch],
      subtitle: `${batchCalcs.length} فردًا`,
      calcs: batchCalcs,
      status,
      statusLabel:
        status === 'leave' ? 'في إجازة' : status === 'present' ? 'حاضر' : 'مختلط',
    })
  }

  const supportCalcs = calcs
    .filter((calc) => calc.employee.batch === '')
    .sort((a, b) => {
      const serviceOrder = new Map(
        state.settings.services.map((service, index) => [service, index]),
      )
      const aOrder =
        serviceOrder.get(a.employee.service) ?? Number.MAX_SAFE_INTEGER
      const bOrder =
        serviceOrder.get(b.employee.service) ?? Number.MAX_SAFE_INTEGER
      if (aOrder !== bOrder) return aOrder - bOrder
      return a.employee.order - b.employee.order
    })

  if (supportCalcs.length) {
    const leave = supportCalcs.filter((calc) => calc.status === 'leave').length
    const present = supportCalcs.filter((calc) => calc.status === 'present').length
    const status: EmployeeStatus | 'mixed' =
      leave === supportCalcs.length
        ? 'leave'
        : present === supportCalcs.length
          ? 'present'
          : 'mixed'
    groups.push({
      key: 'support',
      batch: '',
      title: 'الخدمات المساندة',
      subtitle: `${supportCalcs.length} فردًا`,
      calcs: supportCalcs,
      status,
      statusLabel:
        status === 'leave' ? 'في إجازة' : status === 'present' ? 'حاضر' : 'مختلط',
    })
  }

  return groups
}

/**
 * People with no assigned service. They are shown on the daily screen as a
 * separate pool and never mixed into batch or support-service totals.
 */
export function getUnassignedCalcs(
  state: AppState,
  date: string,
): EmployeeCalc[] {
  return state.employees
    .filter((employee) => isUnassignedService(employee.service))
    .map((employee) =>
      calcEmployee(employee, date, state.settings, state.exceptions, {
        leaveAdjustments: state.leaveAdjustments,
      }),
    )
    .sort((a, b) => a.employee.order - b.employee.order)
}

export function getEmployeeById(
  state: AppState,
  id: string | null,
): Employee | null {
  if (!id) return null
  return state.employees.find((employee) => employee.id === id) ?? null
}

export function findEmployeeByName(
  employees: Employee[],
  name: string,
): Employee | null {
  const target = name.trim()
  if (!target) return null
  return employees.find((employee) => employee.name.trim() === target) ?? null
}
