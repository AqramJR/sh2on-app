import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { Unsubscribe, User } from 'firebase/auth'
import {
  clearStoredFirebaseConfig,
  createAccountWithEmail,
  initializeFirebase,
  parseFirebaseConfigText,
  resolveFirebaseConfig,
  saveStoredFirebaseConfig,
  sendResetEmail,
  signInWithEmail,
  signOutFirebase,
  watchCloudState,
  writeCloudState,
} from './firebase'
import type {
  FirebaseConfig,
  FirebaseServices,
} from './firebase'
import { errorMessage } from './errors'
import {
  buildSeedState,
  makeId,
  normalizePermit,
  normalizeState,
} from './seed'
import { buildDailySnapshot } from './ops'
import { batchLabel } from './calc'
import { formatShortDate } from './dates'
import { mergeImportedEmployees } from './importMerge'
import { fetchSheetEmployees, mergeSheetEmployees } from './sheet'
import type { SheetSyncSummary } from './sheet'
import {
  createBlankSheetWriteConfig,
  isSheetWriteConfigured,
  loadSheetWriteConfig,
  loadSheetWriteStatus,
  pushDayToSheet,
  removeSheetWriteConfig,
  removeSheetWriteStatus,
  saveSheetWriteConfig as persistSheetWriteConfig,
  saveSheetWriteStatus as persistSheetWriteStatus,
  testSheetWrite,
} from './sheetWrite'
import type {
  SheetWriteConfig,
  SheetWriteConfigInput,
  SheetWriteResult,
  SheetWriteScope,
} from './sheetWrite'
import type {
  AppSettings,
  AppState,
  AuditEntry,
  BulkDailyAction,
  BulkDailyInput,
  BulkEmployeePatch,
  BulkOperationResult,
  DailyException,
  DailyExceptionInput,
  DailySnapshot,
  Employee,
  EmployeeImportOptions,
  EmployeeImportRow,
  EmployeeImportSummary,
  Permit,
} from './types'
import {
  MAX_AUDIT_ENTRIES,
  MAX_EXCEPTIONS,
  MAX_LEAVE_ADJUSTMENTS,
  MAX_SNAPSHOTS,
  UNASSIGNED_SERVICE,
} from './types'

const DATA_KEY = 'sh2on.leave.state.v1'

export type SyncStatus =
  | 'local'
  | 'loading'
  | 'saving'
  | 'saved'
  | 'error'
  | 'offline'

interface AppContextValue {
  data: AppState
  configChecked: boolean
  firebaseConfig: FirebaseConfig | null
  firebaseError: string | null
  user: User | null
  authReady: boolean
  localChoice: boolean
  syncStatus: SyncStatus
  syncError: string | null
  lastSavedAt: string | null
  cloudReady: boolean
  upsertEmployee: (employee: Employee) => void
  deleteEmployee: (id: string) => void
  deleteEmployees: (ids: string[]) => number
  bulkUpdateEmployees: (
    employeeIds: string[],
    patch: BulkEmployeePatch,
  ) => BulkOperationResult
  applyEmployeeImport: (
    rows: EmployeeImportRow[],
    options: EmployeeImportOptions,
  ) => EmployeeImportSummary
  upsertPermit: (permit: Permit) => void
  deletePermit: (id: string) => void
  updateSettings: (settings: AppSettings) => void
  approveDay: (date: string, note?: string) => Promise<SheetWriteResult | null>
  deleteSnapshot: (id: string) => void
  sheetWriteConfig: SheetWriteConfig
  sheetWriteStatus: SheetWriteResult | null
  saveSheetWriteConfig: (input: SheetWriteConfigInput) => SheetWriteConfig
  clearSheetWriteConfig: () => void
  testSheetWriteConnection: (
    input: SheetWriteConfigInput,
  ) => Promise<SheetWriteResult>
  sendDayToSheet: (
    date: string,
    scope?: SheetWriteScope,
  ) => Promise<SheetWriteResult>
  saveDailyException: (input: DailyExceptionInput) => void
  removeDailyException: (id: string) => void
  bulkSaveDailyExceptions: (input: BulkDailyInput) => BulkOperationResult
  undoAudit: (id: string) => boolean
  syncFromSheet: () => Promise<SheetSyncSummary>
  replaceData: (state: unknown) => void
  resetToSeed: () => void
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<void>
  resetPassword: (email: string) => Promise<void>
  signOutUser: () => Promise<void>
  continueLocally: () => void
  connectFirebase: (text: string) => void
  disconnectFirebase: () => void
  retryCloud: () => void
}

const AppContext = createContext<AppContextValue | null>(null)

function loadInitialState(): AppState {
  try {
    const stored = localStorage.getItem(DATA_KEY)
    if (stored) {
      const parsed = JSON.parse(stored) as unknown
      const normalized = normalizeState(parsed)
      if (normalized.employees.length) return normalized
    }
  } catch {
    // A broken local copy should never block the app; fall back to the seed.
  }
  return buildSeedState()
}

function touch(state: AppState): AppState {
  return { ...state, updatedAt: new Date().toISOString() }
}

type NewAuditEntry = Omit<AuditEntry, 'id' | 'at' | 'actor'>

function withAudit(
  state: AppState,
  actor: string,
  entry: NewAuditEntry,
): AppState {
  const log: AuditEntry = {
    id: makeId('log'),
    at: new Date().toISOString(),
    actor,
    ...entry,
  }
  return {
    ...state,
    audit: [log, ...state.audit].slice(0, MAX_AUDIT_ENTRIES),
  }
}

function sortSnapshots(snapshots: DailySnapshot[]): DailySnapshot[] {
  return snapshots
    .slice()
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    )
    .slice(0, MAX_SNAPSHOTS)
}

function sortExceptions(exceptions: DailyException[]): DailyException[] {
  return exceptions
    .slice()
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    )
}

function cleanService(value: string): string {
  const service = value.trim()
  return service === UNASSIGNED_SERVICE ? '' : service
}

function describeBulkEmployeePatch(patch: BulkEmployeePatch): string {
  const parts: string[] = []
  if (patch.service !== undefined) {
    const service = cleanService(patch.service)
    parts.push(service ? `الخدمة: ${service}` : 'إزالة الخدمة (تحت التوزيع)')
  }
  if (patch.batch !== undefined) {
    parts.push(`الدفعة: ${batchLabel(patch.batch)}`)
  }
  if (patch.type !== undefined) {
    const type = patch.type.trim()
    parts.push(type ? `النوع: ${type}` : 'إزالة النوع')
  }
  if (patch.notes) {
    parts.push(
      patch.notes.mode === 'append'
        ? 'إضافة إلى الملاحظات'
        : patch.notes.mode === 'clear'
          ? 'مسح الملاحظات'
          : 'استبدال الملاحظات',
    )
  }
  return parts.join(' · ')
}

function applyBulkEmployeeUpdate(
  state: AppState,
  employeeIds: string[],
  patch: BulkEmployeePatch,
  actor: string,
): { state?: AppState; result: BulkOperationResult } {
  const ids = new Set(employeeIds)
  if (!ids.size) {
    return {
      result: {
        ok: false,
        affected: 0,
        reason: 'empty',
        message: 'لم يتم تحديد أي فرد.',
      },
    }
  }

  const now = new Date().toISOString()
  const previous: Employee[] = []
  let changed = 0

  const employees = state.employees.map((employee) => {
    if (!ids.has(employee.id)) return employee
    let next = employee

    if (patch.service !== undefined) {
      const service = cleanService(patch.service)
      if (service !== employee.service) next = { ...next, service }
    }
    if (patch.batch !== undefined && patch.batch !== employee.batch) {
      next = { ...next, batch: patch.batch }
    }
    if (patch.type !== undefined) {
      const type = patch.type.trim()
      if (type !== employee.type) next = { ...next, type }
    }
    if (patch.notes) {
      if (patch.notes.mode === 'clear') {
        if (employee.notes) next = { ...next, notes: '' }
      } else {
        const value = patch.notes.value.trim().slice(0, 500)
        if (patch.notes.mode === 'append') {
          const notes = [employee.notes.trim(), value].filter(Boolean).join(' — ')
          if (notes !== employee.notes) next = { ...next, notes }
        } else if (value !== employee.notes) {
          next = { ...next, notes: value }
        }
      }
    }

    if (next === employee) return employee
    previous.push({ ...employee })
    changed += 1
    return { ...next, updatedAt: now }
  })

  if (!changed) {
    return {
      result: {
        ok: false,
        affected: 0,
        reason: 'no-change',
        message: 'القيم المختارة مطابقة للبيانات الحالية؛ لم يتم تغيير شيء.',
      },
    }
  }

  const services = new Set(state.settings.services)
  if (patch.service !== undefined) {
    const service = cleanService(patch.service)
    if (service) services.add(service)
  }

  const nextState = withAudit(
    touch({
      ...state,
      employees,
      settings: { ...state.settings, services: [...services] },
    }),
    actor,
    {
      action: 'employee-bulk-update',
      label: `تعديل جماعي: ${changed} فردًا`,
      detail: describeBulkEmployeePatch(patch) || 'تعديل بيانات الأفراد',
      undoable: true,
      undo: { kind: 'employee-bulk-update', employees: previous },
    },
  )

  return { state: nextState, result: { ok: true, affected: changed } }
}

function bulkDailyKindLabel(action: Exclude<BulkDailyAction, 'remove'>): string {
  return action === 'leave' ? 'إجازة' : 'حضور'
}

function applyBulkDailyExceptions(
  state: AppState,
  input: BulkDailyInput,
  actor: string,
): { state?: AppState; result: BulkOperationResult } {
  const ids = new Set(input.employeeIds)
  if (!ids.size) {
    return {
      result: {
        ok: false,
        affected: 0,
        reason: 'empty',
        message: 'لم يتم تحديد أي فرد.',
      },
    }
  }
  if (!state.employees.some((employee) => ids.has(employee.id))) {
    return {
      result: {
        ok: false,
        affected: 0,
        reason: 'invalid',
        message: 'الأفراد المحددون لم يعودوا موجودين. أعد تحميل الصفحة.',
      },
    }
  }

  const now = new Date().toISOString()
  const dayExceptions = state.exceptions.filter(
    (exception) => exception.date === input.date,
  )
  const previous: DailyException[] = []
  const createdIds: string[] = []
  let affected = 0
  let exceptions: DailyException[]
  let label: string
  let detail: string

  if (input.action === 'remove') {
    const targets = dayExceptions.filter((exception) =>
      ids.has(exception.employeeId),
    )
    if (!targets.length) {
      return {
        result: {
          ok: false,
          affected: 0,
          reason: 'no-change',
          message: 'لا توجد استثناءات لهؤلاء الأفراد في هذا التاريخ.',
        },
      }
    }
    targets.forEach((exception) => previous.push({ ...exception }))
    affected = targets.length
    exceptions = state.exceptions.filter(
      (exception) =>
        !(exception.date === input.date && ids.has(exception.employeeId)),
    )
    label = `إزالة استثناءات جماعية: ${affected} فردًا`
    detail = `حذف استثناءات ${formatShortDate(input.date)}`
  } else {
    const kind = input.action === 'present' ? 'present' : 'leave'
    const note = (input.note ?? '').trim().slice(0, 200)
    const existingByEmployee = new Map(
      dayExceptions.map((exception) => [exception.employeeId, exception]),
    )
    const replacements: DailyException[] = []

    for (const employee of state.employees) {
      if (!ids.has(employee.id)) continue
      const before = existingByEmployee.get(employee.id)
      const nextNote = note || before?.note || ''
      if (before && before.kind === kind && before.note === nextNote) continue

      const exception: DailyException = {
        id: before?.id ?? makeId('exc'),
        date: input.date,
        employeeId: employee.id,
        kind,
        note: nextNote,
        createdAt: now,
      }
      if (before) {
        previous.push({ ...before })
      } else {
        createdIds.push(exception.id)
      }
      replacements.push(exception)
      affected += 1
    }

    if (!affected) {
      return {
        result: {
          ok: false,
          affected: 0,
          reason: 'no-change',
          message: 'الاستثناءات المختارة مطابقة للوضع الحالي؛ لم يتم تغيير شيء.',
        },
      }
    }

    const replacedIds = new Set(replacements.map((item) => item.id))
    exceptions = sortExceptions([
      ...state.exceptions.filter((item) => !replacedIds.has(item.id)),
      ...replacements,
    ])

    if (exceptions.length > MAX_EXCEPTIONS) {
      return {
        result: {
          ok: false,
          affected: 0,
          reason: 'cap',
          message: `لا يمكن تنفيذ الاستثناء الجماعي: سيصل العدد إلى ${exceptions.length} من أصل ${MAX_EXCEPTIONS}. احذف استثناءات قديمة أولًا، أو اختر عددًا أقل.`,
        },
      }
    }

    label = `استثناء جماعي: ${affected} فردًا ${bulkDailyKindLabel(input.action)}`
    detail = `${formatShortDate(input.date)}${
      note ? ` — ${note}` : ''
    }`
  }

  const nextState = withAudit(touch({ ...state, exceptions }), actor, {
    action: 'exception-bulk',
    label,
    detail,
    undoable: true,
    undo: {
      kind: 'exception-bulk',
      date: input.date,
      exceptions: previous,
      exceptionIds: createdIds,
    },
  })

  return { state: nextState, result: { ok: true, affected } }
}

function applyAuditUndo(
  state: AppState,
  entry: AuditEntry,
  actor: string,
): AppState | null {
  const undo = entry.undo
  if (!undo) return null
  let next = state

  switch (entry.action) {
    case 'employee-create': {
      if (!undo.employeeId) return null
      next = {
        ...state,
        employees: state.employees.filter(
          (employee) => employee.id !== undo.employeeId,
        ),
      }
      break
    }
    case 'employee-update': {
      const before = undo.employee
      if (!before) return null
      next = {
        ...state,
        employees: state.employees.map((employee) =>
          employee.id === before.id ? before : employee,
        ),
      }
      break
    }
    case 'employee-delete': {
      const employee = undo.employee
      if (!employee) return null
      const exists = state.employees.some((item) => item.id === employee.id)
      const employees = exists
        ? state.employees.map((item) =>
            item.id === employee.id ? employee : item,
          )
        : [...state.employees, employee]
      const restored = new Map(
        (undo.permits ?? []).map((permit) => [permit.id, permit]),
      )
      const permits = state.permits.map((permit) => {
        const saved = restored.get(permit.id)
        if (!saved) return permit
        restored.delete(permit.id)
        return { ...saved, employeeId: employee.id }
      })
      restored.forEach((permit) =>
        permits.push({ ...permit, employeeId: employee.id }),
      )
      next = { ...state, employees, permits }
      break
    }
    case 'employee-bulk-update': {
      const before = undo.employees ?? []
      if (!before.length) return null
      const byId = new Map(before.map((employee) => [employee.id, employee]))
      next = {
        ...state,
        employees: state.employees.map(
          (employee) => byId.get(employee.id) ?? employee,
        ),
      }
      break
    }
    case 'employee-bulk-delete': {
      const restored = undo.employees ?? []
      if (!restored.length) return null
      const existing = new Set(state.employees.map((employee) => employee.id))
      const employees = [
        ...state.employees,
        ...restored.filter((employee) => !existing.has(employee.id)),
      ]
      const beforePermits = new Map(
        (undo.permits ?? []).map((permit) => [permit.id, permit]),
      )
      const permits = state.permits.map((permit) => {
        const before = beforePermits.get(permit.id)
        return before ? { ...before } : permit
      })
      const exceptionIds = new Set(state.exceptions.map((item) => item.id))
      const exceptions = [
        ...state.exceptions,
        ...(undo.exceptions ?? []).filter((item) => !exceptionIds.has(item.id)),
      ]
      const adjustmentIds = new Set(
        state.leaveAdjustments.map((item) => item.id),
      )
      const leaveAdjustments = [
        ...state.leaveAdjustments,
        ...(undo.leaveAdjustments ?? []).filter(
          (item) => !adjustmentIds.has(item.id),
        ),
      ]
      next = { ...state, employees, permits, exceptions, leaveAdjustments }
      break
    }
    case 'leave-adjustment-save': {
      const id = undo.leaveAdjustmentId ?? undo.leaveAdjustment?.id
      if (undo.leaveAdjustment) {
        const before = undo.leaveAdjustment
        next = {
          ...state,
          leaveAdjustments: state.leaveAdjustments.some(
            (item) => item.id === before.id,
          )
            ? state.leaveAdjustments.map((item) =>
                item.id === before.id ? before : item,
              )
            : [before, ...state.leaveAdjustments].slice(
                0,
                MAX_LEAVE_ADJUSTMENTS,
              ),
        }
      } else {
        if (!id) return null
        next = {
          ...state,
          leaveAdjustments: state.leaveAdjustments.filter(
            (item) => item.id !== id,
          ),
        }
      }
      break
    }
    case 'leave-adjustment-delete': {
      const adjustment = undo.leaveAdjustment
      if (!adjustment) return null
      const exists = state.leaveAdjustments.some(
        (item) => item.id === adjustment.id,
      )
      next = {
        ...state,
        leaveAdjustments: exists
          ? state.leaveAdjustments.map((item) =>
              item.id === adjustment.id ? adjustment : item,
            )
          : [adjustment, ...state.leaveAdjustments].slice(
              0,
              MAX_LEAVE_ADJUSTMENTS,
            ),
      }
      break
    }
    case 'permit-create': {
      const id = undo.permitId ?? undo.permit?.id
      if (!id) return null
      next = {
        ...state,
        permits: state.permits.filter((permit) => permit.id !== id),
      }
      break
    }
    case 'permit-update': {
      const before = undo.permit
      if (!before) return null
      next = {
        ...state,
        permits: state.permits.map((permit) =>
          permit.id === before.id ? before : permit,
        ),
      }
      break
    }
    case 'permit-delete': {
      const permit = undo.permit
      if (!permit) return null
      const exists = state.permits.some((item) => item.id === permit.id)
      next = {
        ...state,
        permits: exists
          ? state.permits.map((item) =>
              item.id === permit.id ? permit : item,
            )
          : [...state.permits, permit],
      }
      break
    }
    case 'settings-save': {
      if (!undo.settings) return null
      next = { ...state, settings: undo.settings }
      break
    }
    case 'exception-save': {
      const before = undo.exception
      if (before) {
        const exists = state.exceptions.some((item) => item.id === before.id)
        next = {
          ...state,
          exceptions: exists
            ? state.exceptions.map((item) =>
                item.id === before.id ? before : item,
              )
            : [...state.exceptions, before],
        }
      } else {
        if (!undo.exceptionId) return null
        next = {
          ...state,
          exceptions: state.exceptions.filter(
            (item) => item.id !== undo.exceptionId,
          ),
        }
      }
      break
    }
    case 'exception-delete': {
      const exception = undo.exception
      if (!exception) return null
      const exists = state.exceptions.some(
        (item) => item.id === exception.id,
      )
      next = {
        ...state,
        exceptions: exists
          ? state.exceptions.map((item) =>
              item.id === exception.id ? exception : item,
            )
          : [...state.exceptions, exception].slice(0, MAX_EXCEPTIONS),
      }
      break
    }
    case 'exception-bulk': {
      const removedIds = new Set(undo.exceptionIds ?? [])
      const restore = new Map(
        (undo.exceptions ?? []).map((exception) => [
          exception.id,
          exception,
        ]),
      )
      const exceptions = state.exceptions
        .filter((exception) => !removedIds.has(exception.id))
        .map((exception) => restore.get(exception.id) ?? exception)
      restore.forEach((exception, id) => {
        if (!exceptions.some((item) => item.id === id)) {
          exceptions.push(exception)
        }
      })
      next = {
        ...state,
        exceptions: sortExceptions(exceptions).slice(0, MAX_EXCEPTIONS),
      }
      break
    }
    case 'snapshot-save': {
      const date =
        undo.date ?? undo.previousSnapshot?.date ?? undo.snapshot?.date
      if (!date) return null
      const others = state.snapshots.filter((item) => item.date !== date)
      next = {
        ...state,
        snapshots: undo.previousSnapshot
          ? sortSnapshots([undo.previousSnapshot, ...others])
          : sortSnapshots(others),
      }
      break
    }
    case 'snapshot-delete': {
      const snapshot = undo.snapshot
      if (!snapshot) return null
      if (state.snapshots.some((item) => item.date === snapshot.date)) break
      next = {
        ...state,
        snapshots: sortSnapshots([...state.snapshots, snapshot]),
      }
      break
    }
    default:
      return null
  }

  const undoneAt = new Date().toISOString()
  const audit = state.audit.map((item) =>
    item.id === entry.id ? { ...item, undoneAt } : item,
  )
  const undoLog: AuditEntry = {
    id: makeId('log'),
    at: undoneAt,
    actor,
    action: 'undo',
    label: `تراجع: ${entry.label}`,
    detail: entry.detail,
    undoable: false,
  }
  return touch({
    ...next,
    audit: [undoLog, ...audit].slice(0, MAX_AUDIT_ENTRIES),
  })
}


export function AppDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppState>(loadInitialState)
  const dataRef = useRef(data)
  const [configChecked, setConfigChecked] = useState(false)
  const [firebaseConfig, setFirebaseConfig] = useState<FirebaseConfig | null>(
    null,
  )
  const [firebaseError, setFirebaseError] = useState<string | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [localChoice, setLocalChoice] = useState(
    () => localStorage.getItem('sh2on.localMode') === '1',
  )
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local')
  const [syncError, setSyncError] = useState<string | null>(null)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
  const [cloudReady, setCloudReady] = useState(false)
  const [retryToken, setRetryToken] = useState(0)
  const [sheetWriteConfig, setSheetWriteConfig] = useState<SheetWriteConfig>(
    loadSheetWriteConfig,
  )
  const [sheetWriteStatus, setSheetWriteStatus] =
    useState<SheetWriteResult | null>(loadSheetWriteStatus)

  const servicesRef = useRef<FirebaseServices | null>(null)
  const lastSyncedRef = useRef('')
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const actor = user?.email?.trim() || (localChoice ? 'وضع محلي' : 'مستخدم النظام')

  useEffect(() => {
    dataRef.current = data
    try {
      localStorage.setItem(DATA_KEY, JSON.stringify(data))
      setLastSavedAt(new Date().toISOString())
    } catch {
      setSyncError('تعذر حفظ نسخة محلية على هذا الجهاز (مساحة التخزين ممتلئة).')
    }
  }, [data])

  useEffect(() => {
    let active = true
    resolveFirebaseConfig()
      .then((config) => {
        if (!active) return
        setFirebaseConfig(config)
        setConfigChecked(true)
        if (!config) {
          setAuthReady(true)
          setSyncStatus('local')
        }
      })
      .catch((error) => {
        if (!active) return
        setFirebaseError(errorMessage(error))
        setConfigChecked(true)
        setAuthReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!firebaseConfig) return
    let active = true
    let unsubscribe: Unsubscribe | undefined
    setAuthReady(false)

    initializeFirebase(firebaseConfig)
      .then(async (services) => {
        if (!active) return
        servicesRef.current = services
        const stop = await watchAuth(services)
        if (!active) {
          stop?.()
          return
        }
        unsubscribe = stop
      })
      .catch((error) => {
        if (!active) return
        setFirebaseError(errorMessage(error))
        setAuthReady(true)
      })

    async function watchAuth(services: FirebaseServices) {
      const { observeAuth } = await import('./firebase')
      return observeAuth(services.auth, (nextUser) => {
        if (!active) return
        setUser(nextUser)
        setAuthReady(true)
        if (nextUser) {
          setLocalChoice(false)
          setSyncStatus(navigator.onLine ? 'loading' : 'offline')
        } else {
          setSyncStatus('local')
          setCloudReady(false)
          lastSyncedRef.current = ''
        }
      })
    }

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [firebaseConfig])

  useEffect(() => {
    if (!user || !firebaseConfig) {
      setCloudReady(false)
      return
    }
    const services = servicesRef.current
    if (!services) return

    let active = true
    let unsubscribe: Unsubscribe | undefined
    let initialHandled = false

    const handleSnapshot = (snapshot: {
      state: AppState | null
      fromCache: boolean
    }) => {
      if (!active) return
      const remoteRaw = snapshot.state
      if (!remoteRaw) {
        if (initialHandled) return
        initialHandled = true
        const local = dataRef.current
        setSyncStatus(navigator.onLine ? 'saving' : 'offline')
        writeCloudState(services.db, local)
          .then(() => {
            if (!active) return
            lastSyncedRef.current = local.updatedAt
            setCloudReady(true)
            setSyncStatus('saved')
            setSyncError(null)
          })
          .catch((error) => {
            if (!active) return
            setCloudReady(true)
            setSyncStatus('error')
            setSyncError(errorMessage(error))
          })
        return
      }

      const remote = normalizeState(remoteRaw)
      const local = dataRef.current

      if (!initialHandled) {
        initialHandled = true
        if (local.updatedAt > remote.updatedAt) {
          setSyncStatus(navigator.onLine ? 'saving' : 'offline')
          writeCloudState(services.db, local)
            .then(() => {
              if (!active) return
              lastSyncedRef.current = local.updatedAt
              setCloudReady(true)
              setSyncStatus('saved')
              setSyncError(null)
            })
            .catch((error) => {
              if (!active) return
              setCloudReady(true)
              setSyncStatus('error')
              setSyncError(errorMessage(error))
            })
          return
        }
      }

      if (remote.updatedAt > local.updatedAt) {
        lastSyncedRef.current = remote.updatedAt
        setData(remote)
        setCloudReady(true)
        setSyncStatus(snapshot.fromCache ? 'offline' : 'saved')
        return
      }

      lastSyncedRef.current = remote.updatedAt
      setCloudReady(true)
      setSyncStatus(snapshot.fromCache ? 'offline' : 'saved')
    }

    watchCloudState(
      services.db,
      handleSnapshot,
      (error) => {
        if (!active) return
        setSyncStatus('error')
        setSyncError(errorMessage(error))
        setCloudReady(true)
      },
    )
      .then((stop) => {
        if (active) unsubscribe = stop
        else stop()
      })
      .catch((error) => {
        if (!active) return
        setSyncStatus('error')
        setSyncError(errorMessage(error))
        setCloudReady(true)
      })

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [user, firebaseConfig, retryToken])

  const scheduleCloudSave = useCallback((state: AppState) => {
    const services = servicesRef.current
    if (!services) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    setSyncStatus(navigator.onLine ? 'saving' : 'offline')
    saveTimerRef.current = setTimeout(() => {
      writeCloudState(services.db, state)
        .then(() => {
          lastSyncedRef.current = state.updatedAt
          setSyncStatus('saved')
          setSyncError(null)
        })
        .catch((error) => {
          setSyncStatus('error')
          setSyncError(errorMessage(error))
        })
    }, 700)
  }, [])

  useEffect(() => {
    if (!cloudReady || !user) return
    if (data.updatedAt === lastSyncedRef.current) return
    scheduleCloudSave(data)
  }, [data, cloudReady, user, scheduleCloudSave])

  useEffect(() => {
    const onOnline = () => {
      if (user) setSyncStatus(navigator.onLine ? 'saving' : 'offline')
    }
    const onOffline = () => {
      if (user) setSyncStatus('offline')
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [user])

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [])

  const upsertEmployee = useCallback(
    (employee: Employee) => {
      setData((previous) => {
        const now = new Date().toISOString()
        const before = previous.employees.find(
          (item) => item.id === employee.id,
        )
        const exists = Boolean(before)
        const order = exists
          ? employee.order
          : Math.max(0, ...previous.employees.map((item) => item.order)) + 1
        const nextEmployee: Employee = {
          ...employee,
          order,
          createdAt: employee.createdAt ?? now,
          updatedAt: now,
        }
        const employees = exists
          ? previous.employees.map((item) =>
              item.id === employee.id ? nextEmployee : item,
            )
          : [...previous.employees, nextEmployee]
        const services =
          nextEmployee.service &&
          !previous.settings.services.includes(nextEmployee.service)
            ? [...previous.settings.services, nextEmployee.service]
            : previous.settings.services
        const next = touch({
          ...previous,
          employees,
          settings: { ...previous.settings, services },
        })
        return withAudit(next, actor, {
          action: exists ? 'employee-update' : 'employee-create',
          label: `${exists ? 'تعديل' : 'إضافة'} فرد: ${nextEmployee.name}`,
          detail: [
            nextEmployee.service || 'بدون خدمة',
            nextEmployee.batch
              ? `الدفعة ${nextEmployee.batch}`
              : 'الخدمات المساندة',
          ].join(' · '),
          undoable: true,
          undo: {
            kind: exists ? 'employee-update' : 'employee-create',
            employeeId: nextEmployee.id,
            employee: before ? { ...before } : undefined,
          },
        })
      })
    },
    [actor],
  )

  const deleteEmployee = useCallback(
    (id: string) => {
      setData((previous) => {
        const before = previous.employees.find((item) => item.id === id)
        const affected = before
          ? previous.permits.filter((permit) => permit.employeeId === before.id)
          : []
        const next = touch({
          ...previous,
          employees: previous.employees.filter((item) => item.id !== id),
          permits: previous.permits.map((permit) =>
            permit.employeeId === id ? { ...permit, employeeId: null } : permit,
          ),
        })
        return withAudit(next, actor, {
          action: 'employee-delete',
          label: `حذف فرد: ${before?.name ?? id}`,
          detail: affected.length
            ? `تم فصل ${affected.length} إذنًا عن الفرد`
            : 'بدون أذونات مرتبطة',
          undoable: Boolean(before),
          undo: before
            ? {
                kind: 'employee-delete',
                employeeId: before.id,
                employee: { ...before },
                permits: affected.map((permit) => ({ ...permit })),
              }
            : undefined,
        })
      })
    },
    [actor],
  )

  const deleteEmployees = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids)
      const current = dataRef.current
      const removed = current.employees.filter((employee) =>
        idSet.has(employee.id),
      )
      if (!removed.length) return 0
      const removedIds = new Set(removed.map((employee) => employee.id))
      const affectedPermits = current.permits.filter(
        (permit) =>
          permit.employeeId && removedIds.has(permit.employeeId),
      )
      const affectedExceptions = current.exceptions.filter((item) =>
        removedIds.has(item.employeeId),
      )
      const affectedAdjustments = current.leaveAdjustments.filter((item) =>
        removedIds.has(item.employeeId),
      )
      const next = touch({
        ...current,
        employees: current.employees.filter(
          (employee) => !removedIds.has(employee.id),
        ),
        permits: current.permits.map((permit) =>
          permit.employeeId && removedIds.has(permit.employeeId)
            ? { ...permit, employeeId: null }
            : permit,
        ),
        exceptions: current.exceptions.filter(
          (item) => !removedIds.has(item.employeeId),
        ),
        leaveAdjustments: current.leaveAdjustments.filter(
          (item) => !removedIds.has(item.employeeId),
        ),
      })
      const names = removed
        .slice(0, 6)
        .map((employee) => employee.name)
        .join('، ')
      const audited = withAudit(next, actor, {
        action: 'employee-bulk-delete',
        label: `حذف ${removed.length} أفراد`,
        detail: `${names}${removed.length > 6 ? '…' : ''}${
          affectedPermits.length
            ? ` · فصل ${affectedPermits.length} إذنًا`
            : ''
        }`,
        undoable: true,
        undo: {
          kind: 'employee-bulk-delete',
          employees: removed.map((employee) => ({ ...employee })),
          permits: affectedPermits.map((permit) => ({ ...permit })),
          exceptions: affectedExceptions.map((item) => ({ ...item })),
          leaveAdjustments: affectedAdjustments.map((item) => ({ ...item })),
        },
      })
      dataRef.current = audited
      setData(audited)
      return removed.length
    },
    [actor],
  )

  const applyEmployeeImport = useCallback(
    (rows: EmployeeImportRow[], options: EmployeeImportOptions) => {
      const current = dataRef.current
      const merged = mergeImportedEmployees(current, rows, options, actor)
      const summary = merged.summary
      if (
        !summary.added &&
        !summary.updated &&
        !summary.deleted &&
        !summary.warnings.length
      ) {
        return summary
      }
      const next = withAudit(touch(merged.state), actor, {
        action: 'employee-import',
        label: 'استيراد الأفراد من Excel',
        detail: `${summary.rows} صفًا · ${summary.added} جديد · ${summary.updated} محدّث · ${summary.deleted} محذوف · ${summary.skipped} متجاوز`,
        undoable: false,
      })
      dataRef.current = next
      setData(next)
      return summary
    },
    [actor],
  )

  const bulkUpdateEmployees = useCallback(
    (employeeIds: string[], patch: BulkEmployeePatch) => {
      const outcome = applyBulkEmployeeUpdate(
        dataRef.current,
        employeeIds,
        patch,
        actor,
      )
      if (outcome.state) {
        dataRef.current = outcome.state
        setData(outcome.state)
      }
      return outcome.result
    },
    [actor],
  )

  const upsertPermit = useCallback(
    (permit: Permit) => {
      setData((previous) => {
        const now = new Date().toISOString()
        const before = previous.permits.find((item) => item.id === permit.id)
        const exists = Boolean(before)
        const normalized =
          normalizePermit(
            { ...permit, updatedAt: now, createdAt: permit.createdAt ?? now },
            0,
          ) ?? permit
        const order = exists
          ? permit.order
          : Math.max(0, ...previous.permits.map((item) => item.order)) + 1
        const nextPermit: Permit = { ...normalized, order }
        const permits = exists
          ? previous.permits.map((item) =>
              item.id === permit.id ? nextPermit : item,
            )
          : [...previous.permits, nextPermit]
        const services =
          nextPermit.service &&
          !previous.settings.services.includes(nextPermit.service)
            ? [...previous.settings.services, nextPermit.service]
            : previous.settings.services
        const next = touch({
          ...previous,
          permits,
          settings: { ...previous.settings, services },
        })
        return withAudit(next, actor, {
          action: exists ? 'permit-update' : 'permit-create',
          label: `${exists ? 'تعديل' : 'إضافة'} إذن: ${nextPermit.name}`,
          detail: [
            nextPermit.type || 'إذن',
            nextPermit.service || 'بدون خدمة',
            `حتى ${formatShortDate(nextPermit.returnDate)}`,
          ].join(' · '),
          undoable: true,
          undo: {
            kind: exists ? 'permit-update' : 'permit-create',
            permitId: nextPermit.id,
            permit: before ? { ...before } : undefined,
          },
        })
      })
    },
    [actor],
  )

  const deletePermit = useCallback(
    (id: string) => {
      setData((previous) => {
        const before = previous.permits.find((item) => item.id === id)
        const next = touch({
          ...previous,
          permits: previous.permits.filter((item) => item.id !== id),
        })
        return withAudit(next, actor, {
          action: 'permit-delete',
          label: `حذف إذن: ${before?.name ?? id}`,
          detail: before ? before.type : '',
          undoable: Boolean(before),
          undo: before
            ? { kind: 'permit-delete', permit: { ...before } }
            : undefined,
        })
      })
    },
    [actor],
  )

  const updateSettings = useCallback(
    (settings: AppSettings) => {
      setData((previous) => {
        const next = touch({ ...previous, settings })
        return withAudit(next, actor, {
          action: 'settings-save',
          label: 'تعديل الإعدادات',
          detail: [
            settings.orgName,
            `${settings.coverage.enabled ? 'تنبيهات التغطية مفعلة' : 'تنبيهات التغطية متوقفة'}`,
          ].join(' · '),
          undoable: true,
          undo: {
            kind: 'settings-save',
            settings: {
              ...previous.settings,
              services: [...previous.settings.services],
              permitTypes: previous.settings.permitTypes.map((type) => ({
                ...type,
              })),
              leave: {
                ...previous.settings.leave,
                deductPermitTypes: [
                  ...previous.settings.leave.deductPermitTypes,
                ],
              },
              batches: { ...previous.settings.batches },
              defaults: { ...previous.settings.defaults },
              coverage: {
                enabled: previous.settings.coverage.enabled,
                minimums: { ...previous.settings.coverage.minimums },
              },
            },
          },
        })
      })
    },
    [actor],
  )

  const recordSheetWriteResult = useCallback((result: SheetWriteResult) => {
    setSheetWriteStatus(result)
    persistSheetWriteStatus(result)
  }, [])

  const saveSheetWriteConfiguration = useCallback(
    (input: SheetWriteConfigInput) => {
      const next = persistSheetWriteConfig(input)
      setSheetWriteConfig(next)
      return next
    },
    [],
  )

  const clearSheetWriteConfiguration = useCallback(() => {
    removeSheetWriteConfig()
    removeSheetWriteStatus()
    setSheetWriteConfig(createBlankSheetWriteConfig())
    setSheetWriteStatus(null)
  }, [])

  const testSheetWriteConnection = useCallback(
    async (input: SheetWriteConfigInput) => {
      const result = await testSheetWrite({
        ...createBlankSheetWriteConfig(),
        ...input,
        updatedAt: sheetWriteConfig.updatedAt,
      })
      recordSheetWriteResult(result)
      return result
    },
    [recordSheetWriteResult, sheetWriteConfig.updatedAt],
  )

  const sendDayToSheet = useCallback(
    async (date: string, scope: SheetWriteScope = 'both') => {
      const result = await pushDayToSheet(
        sheetWriteConfig,
        dataRef.current,
        date,
        {
          daily: scope === 'both' || scope === 'daily',
          snapshot: scope === 'both' || scope === 'snapshot',
        },
      )
      recordSheetWriteResult(result)
      return result
    },
    [recordSheetWriteResult, sheetWriteConfig],
  )

  const approveDay = useCallback(
    async (date: string, note = '') => {
      const approvalState = dataRef.current
      const before =
        approvalState.snapshots.find((item) => item.date === date) ?? null
      const snapshot = buildDailySnapshot(
        approvalState,
        date,
        note,
        actor,
        before?.id,
      )
      setData((previous) => {
        const snapshots = sortSnapshots([
          snapshot,
          ...previous.snapshots.filter((item) => item.date !== date),
        ])
        const next = touch({ ...previous, snapshots })
        return withAudit(next, actor, {
          action: 'snapshot-save',
          label: `${before ? 'تحديث اعتماد' : 'اعتماد'} كشف ${formatShortDate(date)}`,
          detail: `حاضر ${snapshot.counts.present} · إجازة ${snapshot.counts.leave}${
            snapshot.coverage.length
              ? ` · ${snapshot.coverage.length} تنبيه تغطية`
              : ''
          }`,
          undoable: true,
          undo: {
            kind: 'snapshot-save',
            date,
            snapshotId: snapshot.id,
            previousSnapshot: before ? { ...before } : null,
          },
        })
      })

      if (!isSheetWriteConfigured(sheetWriteConfig)) return null
      if (!sheetWriteConfig.autoDaily && !sheetWriteConfig.autoSnapshot) {
        return null
      }

      // Writing is best effort and happens after the approval state update.
      // A network failure never rolls back or blocks the approved snapshot.
      const result = await pushDayToSheet(
        sheetWriteConfig,
        approvalState,
        date,
        {
          daily: sheetWriteConfig.autoDaily,
          snapshot: sheetWriteConfig.autoSnapshot,
        },
        snapshot,
      )
      recordSheetWriteResult(result)
      return result
    },
    [actor, recordSheetWriteResult, sheetWriteConfig],
  )

  const deleteSnapshot = useCallback(
    (id: string) => {
      setData((previous) => {
        const before = previous.snapshots.find((item) => item.id === id)
        if (!before) return previous
        const next = touch({
          ...previous,
          snapshots: previous.snapshots.filter((item) => item.id !== id),
        })
        return withAudit(next, actor, {
          action: 'snapshot-delete',
          label: `حذف أرشيف ${formatShortDate(before.date)}`,
          detail: `حاضر ${before.counts.present} · إجازة ${before.counts.leave}`,
          undoable: true,
          undo: { kind: 'snapshot-delete', snapshot: { ...before } },
        })
      })
    },
    [actor],
  )

  const saveDailyException = useCallback(
    (input: DailyExceptionInput) => {
      setData((previous) => {
        const employee = previous.employees.find(
          (item) => item.id === input.employeeId,
        )
        if (!employee) return previous
        const now = new Date().toISOString()
        const before =
          previous.exceptions.find(
            (item) =>
              item.date === input.date &&
              item.employeeId === input.employeeId,
          ) ?? null
        const exception: DailyException = {
          id: before?.id ?? makeId('exc'),
          date: input.date,
          employeeId: input.employeeId,
          kind: input.kind,
          note: input.note.trim().slice(0, 200),
          createdAt: now,
        }
        const exceptions = [
          exception,
          ...previous.exceptions.filter(
            (item) =>
              !(
                item.date === input.date &&
                item.employeeId === input.employeeId
              ),
          ),
        ]
          .sort(
            (a, b) =>
              b.date.localeCompare(a.date) ||
              b.createdAt.localeCompare(a.createdAt),
          )
          .slice(0, MAX_EXCEPTIONS)
        const next = touch({ ...previous, exceptions })
        const kindLabel = exception.kind === 'leave' ? 'إجازة' : 'حضور'
        return withAudit(next, actor, {
          action: 'exception-save',
          label: `${before ? 'تعديل' : 'إضافة'} استثناء ${employee.name}`,
          detail: `${kindLabel} يوم ${formatShortDate(input.date)}${
            exception.note ? ` — ${exception.note}` : ''
          }`,
          undoable: true,
          undo: {
            kind: 'exception-save',
            exceptionId: exception.id,
            exception: before ? { ...before } : undefined,
          },
        })
      })
    },
    [actor],
  )

  const removeDailyException = useCallback(
    (id: string) => {
      setData((previous) => {
        const before = previous.exceptions.find((item) => item.id === id)
        if (!before) return previous
        const employee = previous.employees.find(
          (item) => item.id === before.employeeId,
        )
        const next = touch({
          ...previous,
          exceptions: previous.exceptions.filter((item) => item.id !== id),
        })
        return withAudit(next, actor, {
          action: 'exception-delete',
          label: `حذف استثناء ${employee?.name ?? before.employeeId}`,
          detail: `${before.kind === 'leave' ? 'إجازة' : 'حضور'} يوم ${formatShortDate(before.date)}`,
          undoable: true,
          undo: { kind: 'exception-delete', exception: { ...before } },
        })
      })
    },
    [actor],
  )

  const bulkSaveDailyExceptions = useCallback(
    (input: BulkDailyInput) => {
      const outcome = applyBulkDailyExceptions(dataRef.current, input, actor)
      if (outcome.state) {
        dataRef.current = outcome.state
        setData(outcome.state)
      }
      return outcome.result
    },
    [actor],
  )

  const undoAudit = useCallback(
    (id: string) => {
      const entry = dataRef.current.audit.find((item) => item.id === id)
      if (!entry?.undoable || entry.undoneAt || !entry.undo) return false
      setData((previous) => {
        const current = previous.audit.find((item) => item.id === id)
        if (!current?.undoable || current.undoneAt || !current.undo) {
          return previous
        }
        return applyAuditUndo(previous, current, actor) ?? previous
      })
      return true
    },
    [actor],
  )

  const syncFromSheet = useCallback(async () => {
    const rows = await fetchSheetEmployees()
    const merged = mergeSheetEmployees(dataRef.current, rows)
    const summary = merged.summary
    const next = withAudit(touch(merged.state), actor, {
      action: 'sheet-sync',
      label: 'مزامنة من Google Sheets',
      detail: `${summary.sheetRows} صفًا · ${summary.added} جديد · ${summary.updated} محدّث · ${summary.unchanged} بدون تغيير`,
      undoable: false,
    })
    setData(next)
    return summary
  }, [actor])

  const replaceData = useCallback(
    (state: unknown) => {
      const normalized = normalizeState(state)
      const next = withAudit(
        touch({
          ...normalized,
          updatedAt: new Date().toISOString(),
        }),
        actor,
        {
          action: 'data-import',
          label: 'استيراد نسخة احتياطية',
          detail: `${normalized.employees.length} فردًا · ${normalized.permits.length} إذنًا`,
          undoable: false,
        },
      )
      setData(next)
    },
    [actor],
  )

  const resetToSeed = useCallback(() => {
    const next = withAudit(
      touch({ ...buildSeedState(), updatedAt: new Date().toISOString() }),
      actor,
      {
        action: 'data-reset',
        label: 'استعادة البيانات الأصلية',
        detail: 'تم استبدال البيانات بالنسخة الأولية',
        undoable: false,
      },
    )
    setData(next)
  }, [actor])

  const signIn = useCallback(async (email: string, password: string) => {
    const services = servicesRef.current
    if (!services) throw new Error('Firebase غير مهيأ على هذا الجهاز.')
    await signInWithEmail(services.auth, email.trim(), password)
    localStorage.removeItem('sh2on.localMode')
    setLocalChoice(false)
  }, [])

  const signUp = useCallback(async (email: string, password: string) => {
    const services = servicesRef.current
    if (!services) throw new Error('Firebase غير مهيأ على هذا الجهاز.')
    await createAccountWithEmail(services.auth, email.trim(), password)
    localStorage.removeItem('sh2on.localMode')
    setLocalChoice(false)
  }, [])

  const resetPassword = useCallback(async (email: string) => {
    const services = servicesRef.current
    if (!services) throw new Error('Firebase غير مهيأ على هذا الجهاز.')
    await sendResetEmail(services.auth, email.trim())
  }, [])

  const signOutUser = useCallback(async () => {
    const services = servicesRef.current
    if (services) await signOutFirebase(services.auth)
    setUser(null)
    setLocalChoice(false)
    setCloudReady(false)
    lastSyncedRef.current = ''
    setSyncStatus('local')
  }, [])

  const continueLocally = useCallback(() => {
    localStorage.setItem('sh2on.localMode', '1')
    setLocalChoice(true)
    setSyncStatus('local')
  }, [])

  const connectFirebase = useCallback((text: string) => {
    const config = parseFirebaseConfigText(text)
    saveStoredFirebaseConfig(config)
    localStorage.removeItem('sh2on.localMode')
    window.location.reload()
  }, [])

  const disconnectFirebase = useCallback(() => {
    clearStoredFirebaseConfig()
    localStorage.removeItem('sh2on.localMode')
    window.location.reload()
  }, [])

  const retryCloud = useCallback(() => {
    setSyncError(null)
    setSyncStatus(navigator.onLine ? 'loading' : 'offline')
    setRetryToken((token) => token + 1)
  }, [])

  const value = useMemo<AppContextValue>(
    () => ({
      data,
      configChecked,
      firebaseConfig,
      firebaseError,
      user,
      authReady,
      localChoice,
      syncStatus,
      syncError,
      lastSavedAt,
      cloudReady,
      upsertEmployee,
      deleteEmployee,
      deleteEmployees,
      bulkUpdateEmployees,
      applyEmployeeImport,
      upsertPermit,
      deletePermit,
      updateSettings,
      approveDay,
      deleteSnapshot,
      sheetWriteConfig,
      sheetWriteStatus,
      saveSheetWriteConfig: saveSheetWriteConfiguration,
      clearSheetWriteConfig: clearSheetWriteConfiguration,
      testSheetWriteConnection,
      sendDayToSheet,
      saveDailyException,
      removeDailyException,
      bulkSaveDailyExceptions,
      undoAudit,
      syncFromSheet,
      replaceData,
      resetToSeed,
      signIn,
      signUp,
      resetPassword,
      signOutUser,
      continueLocally,
      connectFirebase,
      disconnectFirebase,
      retryCloud,
    }),
    [
      data,
      configChecked,
      firebaseConfig,
      firebaseError,
      user,
      authReady,
      localChoice,
      syncStatus,
      syncError,
      lastSavedAt,
      cloudReady,
      upsertEmployee,
      deleteEmployee,
      deleteEmployees,
      bulkUpdateEmployees,
      applyEmployeeImport,
      upsertPermit,
      deletePermit,
      updateSettings,
      approveDay,
      deleteSnapshot,
      sheetWriteConfig,
      sheetWriteStatus,
      saveSheetWriteConfiguration,
      clearSheetWriteConfiguration,
      testSheetWriteConnection,
      sendDayToSheet,
      saveDailyException,
      removeDailyException,
      bulkSaveDailyExceptions,
      undoAudit,
      syncFromSheet,
      replaceData,
      resetToSeed,
      signIn,
      signUp,
      resetPassword,
      signOutUser,
      continueLocally,
      connectFirebase,
      disconnectFirebase,
      retryCloud,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useAppData(): AppContextValue {
  const context = useContext(AppContext)
  if (!context) {
    throw new Error('useAppData must be used inside AppDataProvider')
  }
  return context
}
