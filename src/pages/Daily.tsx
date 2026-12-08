import { useEffect, useMemo, useState } from 'react'
import { BulkDailyDialog } from '../components/BulkDailyDialog'
import { CoverageAlerts } from '../components/CoverageAlerts'
import { ExceptionDialog } from '../components/ExceptionDialog'
import { SnapshotDialog, SnapshotStatus } from '../components/SnapshotDialog'
import { Icon } from '../components/Icon'
import {
  DateNavigator,
  EmptyState,
  SearchInput,
  Segmented,
  StatusBadge,
} from '../components/ui'
import {
  getDailyGroups,
  getDaySummary,
  getUnassignedCalcs,
  isUnassignedService,
} from '../lib/calc'
import type { DailyGroup } from '../lib/calc'
import {
  formatShortDate,
  formatWithWeekday,
  isValidISODate,
  todayISO,
} from '../lib/dates'
import { buildWhatsAppSummary, shareWhatsApp } from '../lib/ops'
import { matchesSearch } from '../lib/search'
import { useAppData } from '../lib/store'
import type {
  BulkDailyAction,
  BulkDailyInput,
  BulkOperationResult,
  DailyException,
  Employee,
  EmployeeCalc,
  EmployeeStatus,
} from '../lib/types'
import { UNASSIGNED_SERVICE } from '../lib/types'

type Tab = 'all' | 'batches' | 'support' | 'unassigned'
type StatusFilter = 'all' | EmployeeStatus

interface ExceptionListItem {
  exception: DailyException
  employee: Employee
}

interface RowSelection {
  selecting: boolean
  selected: Set<string>
  onToggle: (employeeId: string) => void
}

function rowHint(calc: EmployeeCalc): string {
  if (calc.isException) {
    return calc.exceptionNote
      ? `استثناء: ${calc.exceptionNote}`
      : 'استثناء يومي يدوي'
  }
  if (calc.status === 'leave' && calc.returnDate) {
    return `إجازة حتى ${formatShortDate(calc.returnDate)}`
  }
  if (calc.status === 'present' && calc.nextLeave) {
    return `إجازة من ${formatShortDate(calc.nextLeave)}`
  }
  return calc.statusLabel
}

export function DailyPage({
  navigate,
  params,
}: {
  navigate: (to: string, options?: { replace?: boolean }) => void
  params: URLSearchParams
}) {
  const { data, bulkSaveDailyExceptions } = useAppData()
  const dateParam = params.get('date') ?? ''
  const date = isValidISODate(dateParam) ? dateParam : todayISO()
  const exceptionParam = params.get('exception')
  const snapshotParam = params.get('snapshot')
  const setDate = (next: string) =>
    navigate(`/daily?date=${next}`, { replace: true })
  const [tab, setTab] = useState<Tab>('all')
  const [search, setSearch] = useState('')
  const [service, setService] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [exceptionsOnly, setExceptionsOnly] = useState(false)
  const [snapshotOpen, setSnapshotOpen] = useState(false)
  const [exceptionOpen, setExceptionOpen] = useState(false)
  const [exceptionEmployee, setExceptionEmployee] = useState<string | undefined>()
  const [notice, setNotice] = useState('')
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkAction, setBulkAction] = useState<BulkDailyAction>('present')

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 6500)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (snapshotParam === '1') {
      setSnapshotOpen(true)
      navigate(`/daily?date=${date}`, { replace: true })
      return
    }
    if (!exceptionParam) return
    if (exceptionParam === 'new') {
      setExceptionEmployee(undefined)
      setExceptionOpen(true)
      navigate(`/daily?date=${date}`, { replace: true })
      return
    }
    if (data.employees.some((employee) => employee.id === exceptionParam)) {
      setExceptionEmployee(exceptionParam)
      setExceptionOpen(true)
      navigate(`/daily?date=${date}`, { replace: true })
    }
  }, [snapshotParam, exceptionParam, date, data.employees, navigate])

  useEffect(() => {
    setSelecting(false)
    setSelected(new Set())
    setBulkOpen(false)
  }, [date])

  const groups = useMemo(() => getDailyGroups(data, date), [data, date])
  const unassignedCalcs = useMemo(() => getUnassignedCalcs(data, date), [data, date])
  const daySummary = useMemo(() => getDaySummary(data, date), [data, date])
  const dayExceptions = useMemo<ExceptionListItem[]>(() => {
    const map = new Map(data.employees.map((employee) => [employee.id, employee]))
    return data.exceptions
      .filter((exception) => exception.date === date)
      .map((exception) => {
        const employee = map.get(exception.employeeId)
        return employee ? { exception, employee } : null
      })
      .filter((item): item is ExceptionListItem => item !== null)
      .sort((a, b) => a.employee.order - b.employee.order)
  }, [data.exceptions, data.employees, date])
  const batchGroups = groups.filter((group) => group.batch !== '')
  const supportGroup = groups.find((group) => group.batch === '')

  const allCalcs = groups.flatMap((group) => group.calcs)
  const totalPresent = allCalcs.filter((calc) => calc.status === 'present').length
  const totalLeave = allCalcs.filter((calc) => calc.status === 'leave').length

  const openException = (employeeId?: string) => {
    setExceptionEmployee(employeeId)
    setExceptionOpen(true)
  }

  const handleShare = async () => {
    const result = await shareWhatsApp(buildWhatsAppSummary(data, date))
    if (result === 'copied') {
      setNotice('تم نسخ الملخص — أرسله في المحادثة التي تريدها.')
    } else if (result === 'whatsapp') {
      setNotice('فُتح واتساب مع الملخص، وتم نسخ النص كاحتياط.')
    }
  }

  const serviceOptions = useMemo(() => {
    const names = new Set<string>()
    allCalcs.forEach((calc) => {
      if (!isUnassignedService(calc.employee.service)) {
        names.add(calc.employee.service)
      }
    })
    return [...names].sort((a, b) => a.localeCompare(b, 'ar'))
  }, [allCalcs])

  const filteredGroups = useMemo(() => {
    const term = search.trim()
    const visibleGroups =
      tab === 'all'
        ? groups
        : tab === 'support'
          ? groups.filter((group) => group.batch === '')
          : tab === 'batches'
            ? groups.filter((group) => group.batch !== '')
            : []

    return visibleGroups
      .map((group) => {
        const calcs = group.calcs.filter((calc) => {
          if (service && calc.employee.service !== service) return false
          if (status !== 'all' && calc.status !== status) return false
          if (exceptionsOnly && !calc.isException) return false
          if (!term) return true
          return matchesSearch(term, [
            calc.employee.name,
            calc.employee.service,
            calc.employee.type,
            calc.employee.notes,
            calc.statusLabel,
            calc.exceptionNote,
          ])
        })
        return { ...group, calcs }
      })
      .filter((group) => group.calcs.length > 0)
  }, [groups, tab, search, service, status, exceptionsOnly])

  const filteredUnassigned = useMemo(() => {
    if (service) return []
    if (exceptionsOnly) return []
    if (status !== 'all' && status !== 'unassigned') return []
    const term = search.trim()
    return unassignedCalcs.filter(
      (calc) =>
        !term ||
        matchesSearch(term, [
          calc.employee.name,
          calc.employee.service,
          calc.employee.type,
          calc.employee.notes,
        ]),
    )
  }, [unassignedCalcs, search, service, status, exceptionsOnly])

  const showUnassigned = tab === 'all' || tab === 'unassigned'
  const visibleCalcs = useMemo(
    () => [
      ...filteredGroups.flatMap((group) => group.calcs),
      ...(showUnassigned ? filteredUnassigned : []),
    ],
    [filteredGroups, filteredUnassigned, showUnassigned],
  )

  const selectedEmployees = useMemo(
    () => data.employees.filter((employee) => selected.has(employee.id)),
    [data.employees, selected],
  )
  const allVisibleSelected =
    visibleCalcs.length > 0 &&
    visibleCalcs.every((calc) => selected.has(calc.employee.id))

  const toggleSelect = (employeeId: string) => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(employeeId)) next.delete(employeeId)
      else next.add(employeeId)
      return next
    })
  }

  const selectAllVisible = () => {
    setSelected((previous) => {
      const next = new Set(previous)
      visibleCalcs.forEach((calc) => next.add(calc.employee.id))
      return next
    })
  }

  const exitSelection = () => {
    setSelecting(false)
    setSelected(new Set())
    setBulkOpen(false)
  }

  const openBulk = (action: BulkDailyAction) => {
    setBulkAction(action)
    setBulkOpen(true)
  }

  const applyBulkDaily = (input: BulkDailyInput) =>
    bulkSaveDailyExceptions(input)

  const handleBulkApplied = (result: BulkOperationResult) => {
    const actionLabel =
      bulkAction === 'remove'
        ? 'حذف'
        : bulkAction === 'leave'
          ? 'تثبيت كإجازة'
          : 'تثبيت كحضور'
    setNotice(
      `تم ${actionLabel} ${result.affected} فردًا في ${formatShortDate(date)}. يمكن التراجع عن العملية كاملة من سجل التعديلات.`,
    )
    exitSelection()
  }

  const filtersActive =
    Boolean(search) ||
    Boolean(service) ||
    status !== 'all' ||
    exceptionsOnly ||
    tab !== 'all'

  return (
    <div className="page daily-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">كشف التشغيل</p>
          <h1 className="page-title">الحضور اليومي</h1>
          <p className="page-subtitle">
            {formatWithWeekday(date)} — {totalPresent} حاضر و{totalLeave} في إجازة
            {unassignedCalcs.length
              ? ` · ${unassignedCalcs.length} تحت التوزيع`
              : ''}
            {dayExceptions.length
              ? ` · ${dayExceptions.length} استثناء`
              : ''}
            .
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() =>
              navigate(
                `/print/documents?template=ops&date=${date}&back=${encodeURIComponent(
                  '/daily',
                )}`,
              )
            }
          >
            <Icon name="print" size={18} />
            طباعة
          </button>
          <button
            type="button"
            className="btn btn--outline"
            onClick={() => openException()}
          >
            <Icon name="bolt" size={18} />
            استثناء سريع
          </button>
        </div>
      </div>

      {notice && (
        <div className="inline-alert inline-alert--success">
          <Icon name="check" size={17} />
          <span>{notice}</span>
          <button
            type="button"
            className="inline-alert__close"
            onClick={() => setNotice('')}
            aria-label="إغلاق التنبيه"
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      )}

      <SnapshotStatus
        date={date}
        onOpen={() => setSnapshotOpen(true)}
        onShare={handleShare}
      />

      <div className="control-bar">
        <DateNavigator date={date} onChange={setDate} />
        <div className="control-bar__filters">
          <label className="select-wrap">
            <Icon name="filter" size={17} />
            <select
              value={service}
              onChange={(event) => setService(event.target.value)}
              aria-label="تصفية حسب الخدمة"
            >
              <option value="">كل الخدمات</option>
              {serviceOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="select-wrap">
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as StatusFilter)}
              aria-label="تصفية حسب الحالة"
            >
              <option value="all">كل الحالات</option>
              <option value="present">حاضر</option>
              <option value="leave">في إجازة</option>
              <option value="unscheduled">غير مجدول</option>
              <option value="unassigned">تحت التوزيع</option>
            </select>
          </label>
          <label className="filter-check">
            <input
              type="checkbox"
              checked={exceptionsOnly}
              onChange={(event) => setExceptionsOnly(event.target.checked)}
            />
            <span>استثناءات فقط</span>
          </label>
        </div>
      </div>

      <div className="summary-strip">
        <div className="summary-strip__item summary-strip__item--green">
          <span className="summary-strip__label">حاضر</span>
          <strong>{totalPresent}</strong>
        </div>
        <div className="summary-strip__item summary-strip__item--amber">
          <span className="summary-strip__label">في إجازة</span>
          <strong>{totalLeave}</strong>
        </div>
        {batchGroups.map((group) => (
          <div key={group.key} className="summary-strip__item summary-strip__item--batch">
            <span className="summary-strip__label">{group.title}</span>
            <strong>{group.calcs.length}</strong>
            <StatusBadge status={group.status} label={group.statusLabel} />
          </div>
        ))}
        {supportGroup && (
          <div className="summary-strip__item summary-strip__item--support">
            <span className="summary-strip__label">مساندة</span>
            <strong>{supportGroup.calcs.length}</strong>
          </div>
        )}
        {unassignedCalcs.length > 0 && (
          <div className="summary-strip__item summary-strip__item--unassigned">
            <span className="summary-strip__label">تحت التوزيع</span>
            <strong>{unassignedCalcs.length}</strong>
          </div>
        )}
      </div>

      <CoverageAlerts alerts={daySummary.coverage} />

      {dayExceptions.length > 0 && (
        <section className="day-exceptions" aria-label="استثناءات اليوم">
          <header className="day-exceptions__head">
            <div>
              <h2>
                <Icon name="bolt" size={17} />
                استثناءات اليوم
              </h2>
              <p>تجاوزات يدوية تطبّق على هذا التاريخ فقط.</p>
            </div>
            <button
              type="button"
              className="link-btn"
              onClick={() => openException()}
            >
              إضافة استثناء
            </button>
          </header>
          <ul className="day-exceptions__list">
            {dayExceptions.map(({ exception, employee }) => (
              <li key={exception.id}>
                <button
                  type="button"
                  className="day-exception"
                  onClick={() => openException(employee.id)}
                >
                  <StatusBadge
                    status={exception.kind === 'leave' ? 'leave' : 'present'}
                    label={exception.kind === 'leave' ? 'إجازة' : 'حضور'}
                  />
                  <span className="day-exception__body">
                    <strong>{employee.name}</strong>
                    <small>
                      {employee.service || 'بدون خدمة'}
                      {exception.note ? ` · ${exception.note}` : ''}
                    </small>
                  </span>
                  <Icon name="edit" size={16} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="list-toolbar">
        <Segmented<Tab>
          ariaLabel="تصنيف الحضور"
          value={tab}
          onChange={setTab}
          options={[
            {
              value: 'all',
              label: 'الكل',
              count: allCalcs.length + unassignedCalcs.length,
            },
            {
              value: 'batches',
              label: 'الدفعات',
              count: batchGroups.reduce((sum, group) => sum + group.calcs.length, 0),
            },
            {
              value: 'support',
              label: 'المساندة',
              count: supportGroup?.calcs.length ?? 0,
            },
            ...(unassignedCalcs.length
              ? [
                  {
                    value: 'unassigned' as const,
                    label: 'تحت التوزيع',
                    count: unassignedCalcs.length,
                  },
                ]
              : []),
          ]}
        />
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="ابحث باسم أو خدمة أو ملاحظة…"
        />
        <button
          type="button"
          className={`btn btn--tiny ${
            selecting ? 'btn--soft' : 'btn--outline'
          } list-toolbar__select`}
          onClick={() => {
            if (selecting) exitSelection()
            else setSelecting(true)
          }}
        >
          <Icon name={selecting ? 'close' : 'check'} size={16} />
          {selecting ? 'إنهاء' : 'تحديد'}
        </button>
      </div>

      {selecting && (
        <div className="bulk-bar" role="region" aria-label="التحديد الجماعي">
          <div className="bulk-bar__summary">
            <span className="bulk-bar__count">
              <strong>{selectedEmployees.length}</strong> محدد
            </span>
            <button
              type="button"
              className="link-btn"
              onClick={selectAllVisible}
              disabled={!visibleCalcs.length || allVisibleSelected}
            >
              {allVisibleSelected
                ? 'كل النتائج محددة'
                : `تحديد كل النتائج (${visibleCalcs.length})`}
            </button>
          </div>
          <div className="bulk-bar__actions">
            <button
              type="button"
              className="btn btn--tiny btn--outline"
              onClick={() => openBulk('present')}
              disabled={!selectedEmployees.length}
            >
              <Icon name="check" size={15} />
              حاضر
            </button>
            <button
              type="button"
              className="btn btn--tiny btn--outline"
              onClick={() => openBulk('leave')}
              disabled={!selectedEmployees.length}
            >
              <Icon name="calendar" size={15} />
              إجازة
            </button>
            <button
              type="button"
              className="btn btn--tiny btn--ghost"
              onClick={() => openBulk('remove')}
              disabled={!selectedEmployees.length}
            >
              <Icon name="trash" size={15} />
              إزالة الاستثناء
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--ghost"
              onClick={exitSelection}
              aria-label="إنهاء التحديد"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>
      )}

      {filteredGroups.length || (showUnassigned && filteredUnassigned.length) ? (
        <>
          {filteredGroups.length > 0 && (
            <div className="daily-groups">
              {filteredGroups.map((group) => (
                <DailyGroupCard
                  key={group.key}
                  group={group}
                  navigate={navigate}
                  onException={openException}
                  showServiceGroups={group.batch === ''}
                  settingsServices={data.settings.services}
                  selection={{
                    selecting,
                    selected,
                    onToggle: toggleSelect,
                  }}
                />
              ))}
            </div>
          )}
          {showUnassigned && filteredUnassigned.length > 0 && (
            <UnassignedCard
              calcs={filteredUnassigned}
              navigate={navigate}
              onException={openException}
              selection={{
                selecting,
                selected,
                onToggle: toggleSelect,
              }}
            />
          )}
        </>
      ) : (
        <EmptyState
          icon="search"
          title="لا توجد نتائج"
          text="جرّب تغيير البحث أو الخدمة أو الحالة أو التاريخ."
          action={
            <button
              type="button"
              className="btn btn--outline"
              onClick={() => {
                setSearch('')
                setService('')
                setStatus('all')
                setExceptionsOnly(false)
                setTab('all')
              }}
            >
              مسح الفلاتر
            </button>
          }
        />
      )}

      {filtersActive && visibleCalcs.length > 0 && (
        <p className="list-meta list-meta--filters">
          <span>
            {visibleCalcs.length} نتيجة معروضة
            {selecting && selectedEmployees.length
              ? ` · ${selectedEmployees.length} محدد`
              : ''}
          </span>
          <button
            type="button"
            className="link-btn link-btn--muted"
            onClick={() => {
              setSearch('')
              setService('')
              setStatus('all')
              setExceptionsOnly(false)
              setTab('all')
            }}
          >
            مسح الفلاتر
          </button>
        </p>
      )}

      <p className="page-note">
        <Icon name="clock" size={16} />
        الحالة تُحسب تلقائيًا حسب تاريخ المتابعة، وتاريخ العودة هو أول يوم عمل بعد
        الإجازة. الاستثناء اليومي يغيّر فردًا واحدًا في هذا التاريخ فقط. «تحت
        التوزيع» ليست خدمة؛ تُعرض كقائمة مستقلة ولا تدخل في إجماليات الخدمات.
        يمكن تحديد عدة أفراد لتطبيق حضور أو إجازة أو إزالة الاستثناء عليهم مرة
        واحدة. الطباعة توزّع الدفعات الثلاث والخدمات المساندة على صفحات A4
        تلقائيًا حسب المحتوى.
      </p>

      <SnapshotDialog
        open={snapshotOpen}
        date={date}
        onClose={() => setSnapshotOpen(false)}
        onDone={setNotice}
      />
      <ExceptionDialog
        open={exceptionOpen}
        date={date}
        employeeId={exceptionEmployee}
        onClose={() => {
          setExceptionOpen(false)
          setExceptionEmployee(undefined)
        }}
        onDone={setNotice}
      />
      <BulkDailyDialog
        open={bulkOpen}
        date={date}
        employees={selectedEmployees}
        exceptions={data.exceptions}
        totalExceptions={data.exceptions.length}
        defaultAction={bulkAction}
        onClose={() => setBulkOpen(false)}
        onApply={applyBulkDaily}
        onApplied={handleBulkApplied}
      />
    </div>
  )
}

function DailyGroupCard({
  group,
  navigate,
  onException,
  showServiceGroups,
  settingsServices,
  selection,
}: {
  group: DailyGroup
  navigate: (to: string) => void
  onException: (employeeId: string) => void
  showServiceGroups: boolean
  settingsServices: string[]
  selection: RowSelection
}) {
  const present = group.calcs.filter((calc) => calc.status === 'present').length
  const leave = group.calcs.filter((calc) => calc.status === 'leave').length

  const subgroups = useMemo(() => {
    if (!showServiceGroups) return []
    const order = new Map(settingsServices.map((service, index) => [service, index]))
    const map = new Map<string, EmployeeCalc[]>()
    group.calcs.forEach((calc) => {
      const service = calc.employee.service || UNASSIGNED_SERVICE
      const list = map.get(service) ?? []
      list.push(calc)
      map.set(service, list)
    })
    return [...map.entries()]
      .sort(([a], [b]) => {
        const aIndex = order.get(a) ?? Number.MAX_SAFE_INTEGER
        const bIndex = order.get(b) ?? Number.MAX_SAFE_INTEGER
        if (aIndex !== bIndex) return aIndex - bIndex
        return a.localeCompare(b, 'ar')
      })
      .map(([service, calcs]) => ({ service, calcs }))
  }, [group.calcs, showServiceGroups, settingsServices])

  return (
    <section className={`daily-group daily-group--${group.batch || 'support'}`}>
      <header className="daily-group__head">
        <div className="daily-group__title-wrap">
          <span className="daily-group__badge">
            {group.batch ? group.batch : 'م'}
          </span>
          <div>
            <h2 className="daily-group__title">{group.title}</h2>
            <p className="daily-group__subtitle">
              {group.calcs.length} فردًا · {present} حاضر · {leave} إجازة
            </p>
          </div>
        </div>
        <StatusBadge status={group.status} label={group.statusLabel} />
      </header>

      {showServiceGroups ? (
        <div className="daily-subgroups">
          {subgroups.map((subgroup) => (
            <div key={subgroup.service} className="daily-subgroup">
              <div className="daily-subgroup__head">
                <span>{subgroup.service}</span>
                <span>{subgroup.calcs.length}</span>
              </div>
              <div className="person-list">
                {subgroup.calcs.map((calc) => (
                  <PersonRow
                    key={calc.employee.id}
                    calc={calc}
                    navigate={navigate}
                    onException={onException}
                    selection={selection}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="person-list">
          {group.calcs.map((calc) => (
            <PersonRow
              key={calc.employee.id}
              calc={calc}
              navigate={navigate}
              onException={onException}
              selection={selection}
            />
          ))}
        </div>
      )}
    </section>
  )
}

function UnassignedCard({
  calcs,
  navigate,
  onException,
  selection,
}: {
  calcs: EmployeeCalc[]
  navigate: (to: string) => void
  onException: (employeeId: string) => void
  selection: RowSelection
}) {
  return (
    <section className="daily-group daily-group--unassigned">
      <header className="daily-group__head">
        <div className="daily-group__title-wrap">
          <span className="daily-group__badge">؟</span>
          <div>
            <h2 className="daily-group__title">تحت التوزيع</h2>
            <p className="daily-group__subtitle">
              {calcs.length} فردًا بلا خدمة أو موقع — خارج إجماليات الخدمات
            </p>
          </div>
        </div>
        <StatusBadge status="unassigned" />
      </header>
      <div className="person-list">
        {calcs.map((calc) => (
          <PersonRow
            key={calc.employee.id}
            calc={calc}
            navigate={navigate}
            onException={onException}
            selection={selection}
          />
        ))}
      </div>
    </section>
  )
}

function PersonRow({
  calc,
  navigate,
  onException,
  selection,
}: {
  calc: EmployeeCalc
  navigate: (to: string) => void
  onException: (employeeId: string) => void
  selection: RowSelection
}) {
  const isSelected = selection.selected.has(calc.employee.id)
  return (
    <div
      className={`person-row ${calc.isException ? 'is-exception' : ''} ${
        selection.selecting ? 'is-selectable' : ''
      } ${isSelected ? 'is-selected' : ''}`.trim()}
    >
      <button
        type="button"
        className={`person-row__main ${
          selection.selecting ? 'person-row__main--select' : ''
        }`}
        onClick={() => {
          if (selection.selecting) selection.onToggle(calc.employee.id)
          else navigate(`/employees?edit=${calc.employee.id}`)
        }}
        aria-pressed={selection.selecting ? isSelected : undefined}
      >
        {selection.selecting && (
          <span className="pick-box" aria-hidden="true">
            {isSelected && <Icon name="check" size={14} />}
          </span>
        )}
        <span className="person-row__avatar">{calc.employee.name.slice(0, 1)}</span>
        <span className="person-row__body">
          <span className="person-row__name">{calc.employee.name}</span>
          <span className="person-row__meta">
            {calc.employee.service || UNASSIGNED_SERVICE}
            {calc.employee.batch ? ` · الدفعة ${calc.employee.batch}` : ''}
            {calc.employee.type ? ` · ${calc.employee.type}` : ''}
          </span>
        </span>
        <span className="person-row__state">
          <StatusBadge
            status={calc.status}
            label={calc.isException ? calc.statusLabel : undefined}
          />
          <span className="person-row__hint">{rowHint(calc)}</span>
        </span>
        <span className="person-row__go">
          <Icon
            name={selection.selecting ? (isSelected ? 'check' : 'plus') : 'chevron-left'}
            size={17}
          />
        </span>
      </button>
      {!selection.selecting && (
        <button
          type="button"
          className="person-row__action"
          onClick={() => onException(calc.employee.id)}
          aria-label={`استثناء يومي لـ ${calc.employee.name}`}
          title="استثناء يومي"
        >
          <Icon name="bolt" size={16} />
        </button>
      )}
    </div>
  )
}
