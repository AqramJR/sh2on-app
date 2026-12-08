export type BatchId = '' | '1' | '2' | '3'

/**
 * A marker for people who have not been assigned to a service yet.
 * It is deliberately not part of the service catalogue.
 */
export const UNASSIGNED_SERVICE = 'تحت التوزيع'

export type StartState = 'عمل' | 'إجازة'

export type NumeralsStyle = 'latin' | 'arabic'

export type PermitStatus = 'نشط' | 'منتهي' | 'ملغي'

export interface Employee {
  id: string
  order: number
  name: string
  service: string
  batch: BatchId
  cycleStart: string | null
  startState: StartState
  workDays: number
  leaveDays: number
  type: string
  notes: string
  permitType: string
  permitStart: string | null
  permitEnd: string | null
  /**
   * @deprecated Legacy annual balance. The annual leave entitlement system was
   * removed; the value is kept only so older data is not destroyed.
   */
  annualLeaveDays: number | null
  /** @deprecated Legacy manual carryover; unused. */
  leaveCarryover: number
  createdAt?: string
  updatedAt?: string
}

export interface Permit {
  id: string
  order: number
  name: string
  employeeId: string | null
  service: string
  type: string
  start: string
  days: number
  returnDate: string
  status: PermitStatus
  note: string
  createdAt?: string
  updatedAt?: string
}

export interface PermitType {
  name: string
  days: number
  /** @deprecated Balance deduction flag retained for older stored data. */
  deductsLeave: boolean
}

/**
 * @deprecated The annual leave balance system was removed. These settings are
 * still stored for backward compatibility but are no longer shown or used.
 */
export interface LeaveSettings {
  /** Default annual entitlement in days for people without an override. */
  annualDays: number
  /** Leave-year renewal month (1-12). */
  renewalMonth: number
  /** Leave-year renewal day (1-31). */
  renewalDay: number
  /** Carry the previous year's unused permit days into the new year. */
  carryover: boolean
  /**
   * First leave-year start that participates in automatic carryover.
   * Empty disables automatic carryover (manual carryover still works).
   */
  carryoverFrom: string
  /** Also deduct the regular work/leave cycle days. */
  deductCycleLeave: boolean
  /** Permit type names that deduct from the leave balance. */
  deductPermitTypes: string[]
}

export interface LeaveAdjustment {
  id: string
  employeeId: string
  /** Date the adjustment belongs to (used to select the leave window). */
  date: string
  /** Positive adds days, negative deducts days and delays the next leave. */
  days: number
  reason: string
  createdAt: string
  actor: string
}

export interface BatchSettings {
  start: string
  workDays: number
  leaveDays: number
  offset: number
  count: number
}

export interface CoverageSettings {
  enabled: boolean
  /** Minimum number of present people per service. 0 disables the alert. */
  minimums: Record<string, number>
}

export interface AppSettings {
  orgName: string
  services: string[]
  permitTypes: PermitType[]
  leave: LeaveSettings
  numerals: NumeralsStyle
  batches: BatchSettings
  defaults: {
    workDays: number
    leaveDays: number
    lookaheadDays: number
  }
  coverage: CoverageSettings
}

export type DailyExceptionKind = 'present' | 'leave'

/** A manual, one-day override on top of the automatic cycle/permit status. */
export interface DailyException {
  id: string
  date: string
  employeeId: string
  kind: DailyExceptionKind
  note: string
  createdAt: string
}

export interface DailyExceptionInput {
  date: string
  employeeId: string
  kind: DailyExceptionKind
  note: string
}

export type BulkDailyAction = 'present' | 'leave' | 'remove'

export interface BulkDailyInput {
  date: string
  employeeIds: string[]
  action: BulkDailyAction
  note?: string
}

export interface BulkEmployeePatch {
  /** Set the exact service; an empty string moves the employee to «تحت التوزيع». */
  service?: string
  batch?: BatchId
  /** Set the exact type; an empty string clears it. */
  type?: string
  notes?:
    | { mode: 'replace'; value: string }
    | { mode: 'append'; value: string }
    | { mode: 'clear' }
}

export type BulkFailureReason = 'empty' | 'no-change' | 'cap' | 'invalid'

export interface BulkOperationResult {
  ok: boolean
  /** Number of records actually changed by the operation. */
  affected: number
  reason?: BulkFailureReason
  message?: string
}

export interface EmployeeImportRow {
  id?: string
  name: string
  service?: string
  batch?: BatchId
  cycleStart?: string | null
  startState?: StartState
  workDays?: number
  leaveDays?: number
  type?: string
  notes?: string
  permitType?: string
  permitStart?: string | null
  permitEnd?: string | null
}

export interface EmployeeImportOptions {
  updateExisting: boolean
  addNew: boolean
  deleteMissing: boolean
}

export interface EmployeeImportSummary {
  rows: number
  added: number
  updated: number
  unchanged: number
  deleted: number
  skipped: number
  warnings: string[]
}

export interface SnapshotCounts {
  total: number
  present: number
  leave: number
  unassigned: number
  unscheduled: number
}

export interface SnapshotLeave {
  id: string
  name: string
  service: string
  batch: BatchId
  /** Last day of leave, or null for a one-day exception. */
  until: string | null
  exception: boolean
}

export interface SnapshotService {
  service: string
  total: number
  present: number
  leave: number
}

export interface CoverageAlert {
  service: string
  present: number
  minimum: number
  total: number
  leave: number
  gap: number
}

/** Immutable, compact snapshot of one approved day. */
export interface DailySnapshot {
  id: string
  date: string
  createdAt: string
  actor: string
  note: string
  counts: SnapshotCounts
  leave: SnapshotLeave[]
  services: SnapshotService[]
  coverage: CoverageAlert[]
  exceptions: number
}

export type AuditAction =
  | 'employee-create'
  | 'employee-update'
  | 'employee-delete'
  | 'employee-bulk-update'
  | 'employee-bulk-delete'
  | 'employee-import'
  | 'leave-adjustment-save'
  | 'leave-adjustment-delete'
  | 'permit-create'
  | 'permit-update'
  | 'permit-delete'
  | 'settings-save'
  | 'exception-save'
  | 'exception-delete'
  | 'exception-bulk'
  | 'snapshot-save'
  | 'snapshot-delete'
  | 'sheet-sync'
  | 'data-import'
  | 'data-reset'
  | 'undo'

/**
 * A compact undo recipe. Only the values needed to reverse one action are
 * stored, so the audit log never duplicates the whole state document.
 */
export interface AuditUndo {
  kind: AuditAction
  employeeId?: string
  employee?: Employee
  employees?: Employee[]
  permits?: Permit[]
  permitId?: string
  permit?: Permit
  settings?: AppSettings
  exceptionId?: string
  exception?: DailyException
  exceptions?: DailyException[]
  exceptionIds?: string[]
  snapshotId?: string
  snapshot?: DailySnapshot
  previousSnapshot?: DailySnapshot | null
  leaveAdjustmentId?: string
  leaveAdjustment?: LeaveAdjustment
  leaveAdjustments?: LeaveAdjustment[]
  date?: string
}

export interface AuditEntry {
  id: string
  at: string
  actor: string
  action: AuditAction
  label: string
  detail: string
  undoable: boolean
  undoneAt?: string
  undo?: AuditUndo
}

export interface AppState {
  version: number
  employees: Employee[]
  permits: Permit[]
  exceptions: DailyException[]
  leaveAdjustments: LeaveAdjustment[]
  snapshots: DailySnapshot[]
  audit: AuditEntry[]
  settings: AppSettings
  updatedAt: string
}

/** Keeps the single Firestore document comfortably below its 1 MB limit. */
export const MAX_SNAPSHOTS = 90
export const MAX_AUDIT_ENTRIES = 160
export const MAX_EXCEPTIONS = 400
export const MAX_LEAVE_ADJUSTMENTS = 600

export type EmployeeStatus = 'present' | 'leave' | 'unassigned' | 'unscheduled'

export interface EmployeeCalc {
  employee: Employee
  status: EmployeeStatus
  statusLabel: string
  leaveStart: string | null
  returnDate: string | null
  nextLeave: string | null
  daysToReturn: number | null
  daysToNextLeave: number | null
  isLeavingToday: boolean
  isReturningToday: boolean
  source: 'batch' | 'cycle' | 'permit' | 'daily' | 'none'
  batchIndex: number | null
  cycleStart: string | null
  /**
   * Days a recorded deduction moved this leave's start forward. The return
   * date stays unchanged, so the person actually leaves later than scheduled.
   */
  deductionShift: number
  /** True when a one-day manual exception overrides the calculated status. */
  isException: boolean
  exceptionNote: string
}

export interface ServiceSummary {
  service: string
  total: number
  present: number
  leave: number
  unassigned: number
  unscheduled: number
}

export interface DaySummary {
  date: string
  total: number
  present: number
  leave: number
  unassigned: number
  unscheduled: number
  exceptions: number
  coverage: CoverageAlert[]
}

export interface BatchSummary {
  batch: BatchId
  label: string
  total: number
  present: number
  leave: number
  statusLabel: string
  status: EmployeeStatus | 'mixed'
  nextChange: string | null
  nextChangeLabel: string
}

export interface DayLookahead {
  date: string
  leaving: EmployeeCalc[]
  returning: EmployeeCalc[]
  present: number
  leave: number
}

export interface DashboardData {
  date: string
  total: number
  present: number
  leave: number
  unassigned: number
  unscheduled: number
  leavingToday: EmployeeCalc[]
  returningToday: EmployeeCalc[]
  services: ServiceSummary[]
  batches: BatchSummary[]
  coverage: CoverageAlert[]
  lookahead: DayLookahead[]
}
