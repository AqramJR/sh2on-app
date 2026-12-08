import { useEffect, useMemo, useState } from 'react'
import { BulkEmployeeDialog } from '../components/BulkEmployeeDialog'
import { EmployeeForm } from '../components/EmployeeForm'
import { Icon } from '../components/Icon'
import {
  EmptyState,
  SearchInput,
  StatusBadge,
} from '../components/ui'
import {
  batchLabel,
  calcEmployee,
  employeeStatusText,
  isUnassignedService,
} from '../lib/calc'
import { formatShortDate, todayISO } from '../lib/dates'
import { matchesSearch } from '../lib/search'
import { useAppData } from '../lib/store'
import type {
  BulkOperationResult,
  Employee,
  EmployeeStatus,
} from '../lib/types'
import { UNASSIGNED_SERVICE } from '../lib/types'

type StatusFilter = 'all' | EmployeeStatus
type PermitFilter = 'all' | 'manual' | 'none'
type SortMode = 'default' | 'name' | 'service'

export function EmployeesPage({
  navigate,
  params,
}: {
  navigate: (to: string, options?: { replace?: boolean }) => void
  params: URLSearchParams
}) {
  const { data, upsertEmployee, deleteEmployee, deleteEmployees, bulkUpdateEmployees } =
    useAppData()
  const [search, setSearch] = useState('')
  const [service, setService] = useState('')
  const [batch, setBatch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [typeFilter, setTypeFilter] = useState('')
  const [permitFilter, setPermitFilter] = useState<PermitFilter>('all')
  const [sort, setSort] = useState<SortMode>('default')
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [bulkOpen, setBulkOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const today = todayISO()
  const editId = params.get('edit')
  const creating = params.get('new') === '1'
  const editingEmployee =
    (editId && data.employees.find((employee) => employee.id === editId)) || null
  const modalOpen = creating || Boolean(editingEmployee)

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 6500)
    return () => window.clearTimeout(timer)
  }, [notice])

  const rows = useMemo(() => {
    return data.employees
      .map((employee) => ({
        employee,
        calc: calcEmployee(employee, today, data.settings, data.exceptions, {
          leaveAdjustments: data.leaveAdjustments,
        }),
      }))
      .sort((a, b) => a.employee.order - b.employee.order)
  }, [data, today])

  const serviceOptions = useMemo(() => {
    const names = new Set(
      data.employees
        .filter((employee) => !isUnassignedService(employee.service))
        .map((employee) => employee.service),
    )
    return [...names].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ar'))
  }, [data.employees])

  const typeOptions = useMemo(() => {
    const names = new Set(
      data.employees.map((employee) => employee.type).filter(Boolean),
    )
    return [...names].sort((a, b) => a.localeCompare(b, 'ar'))
  }, [data.employees])

  const filtered = useMemo(() => {
    const term = search.trim()
    return rows.filter(({ employee, calc }) => {
      if (service === '__unassigned') {
        if (!isUnassignedService(employee.service)) return false
      } else if (service && employee.service !== service) {
        return false
      }
      if (batch === 'none' && employee.batch !== '') return false
      if (batch && batch !== 'none' && employee.batch !== batch) return false
      if (status !== 'all' && calc.status !== status) return false
      if (typeFilter && employee.type !== typeFilter) return false
      if (permitFilter === 'manual' && !employee.permitType) return false
      if (permitFilter === 'none' && employee.permitType) return false
      if (!term) return true
      return matchesSearch(term, [
        employee.name,
        employee.service || UNASSIGNED_SERVICE,
        batchLabel(employee.batch),
        employee.type,
        employee.notes,
        employee.permitType,
        calc.statusLabel,
      ])
    })
  }, [
    rows,
    search,
    service,
    batch,
    status,
    typeFilter,
    permitFilter,
  ])

  const visible = useMemo(() => {
    const list = filtered.slice()
    if (sort === 'name') {
      list.sort((a, b) => a.employee.name.localeCompare(b.employee.name, 'ar'))
    } else if (sort === 'service') {
      list.sort(
        (a, b) =>
          (a.employee.service || UNASSIGNED_SERVICE).localeCompare(
            b.employee.service || UNASSIGNED_SERVICE,
            'ar',
          ) || a.employee.order - b.employee.order,
      )
    }
    return list
  }, [filtered, sort])

  const counts = useMemo(() => {
    return {
      total: rows.length,
      present: rows.filter((row) => row.calc.status === 'present').length,
      leave: rows.filter((row) => row.calc.status === 'leave').length,
      unassigned: rows.filter((row) => row.calc.status === 'unassigned').length,
    }
  }, [rows])

  const selectedEmployees = useMemo(
    () => data.employees.filter((employee) => selected.has(employee.id)),
    [data.employees, selected],
  )
  const allVisibleSelected =
    visible.length > 0 &&
    visible.every(({ employee }) => selected.has(employee.id))
  const filtersActive =
    Boolean(search) ||
    Boolean(service) ||
    Boolean(batch) ||
    status !== 'all' ||
    Boolean(typeFilter) ||
    permitFilter !== 'all'

  const clearFilters = () => {
    setSearch('')
    setService('')
    setBatch('')
    setStatus('all')
    setTypeFilter('')
    setPermitFilter('all')
  }

  const toggleSelect = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectAllVisible = () => {
    setSelected((previous) => {
      const next = new Set(previous)
      visible.forEach(({ employee }) => next.add(employee.id))
      return next
    })
  }

  const exitSelection = () => {
    setSelecting(false)
    setSelected(new Set())
    setBulkOpen(false)
  }

  const closeModal = () => navigate('/employees', { replace: true })

  const save = (employee: Employee) => {
    upsertEmployee(employee)
  }

  const applyBulk = (patch: Parameters<typeof bulkUpdateEmployees>[1]) =>
    bulkUpdateEmployees(
      selectedEmployees.map((employee) => employee.id),
      patch,
    )

  const handleBulkApplied = (result: BulkOperationResult) => {
    setNotice(
      `تم تعديل ${result.affected} فردًا بنجاح. يمكن التراجع عن العملية كاملة من سجل التعديلات.`,
    )
    exitSelection()
  }

  const handleBulkDelete = () => {
    const count = selectedEmployees.length
    if (!count) return
    const names = selectedEmployees
      .slice(0, 10)
      .map((employee) => `• ${employee.name}`)
      .join('\n')
    const confirmed = window.confirm(
      `حذف ${count} فردًا نهائيًا؟\n\n${names}${
        count > 10 ? `\n… و${count - 10} آخرين` : ''
      }\n\nسيتم فصل أذوناتهم اليومية وحذف استثناءاتهم وخصوماتهم المسجلة. يمكن التراجع عن العملية كاملة من سجل التعديلات.`,
    )
    if (!confirmed) return
    const removed = deleteEmployees(selectedEmployees.map((employee) => employee.id))
    if (!removed) return
    setNotice(
      `تم حذف ${removed} فردًا. يمكن التراجع عن العملية كاملة من سجل التعديلات.`,
    )
    exitSelection()
  }

  return (
    <div className="page employees-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">قاعدة البيانات</p>
          <h1 className="page-title">الأفراد</h1>
          <p className="page-subtitle">
            {counts.total} فردًا · {counts.present} حاضر · {counts.leave} في إجازة
            {counts.unassigned ? ` · ${counts.unassigned} تحت التوزيع` : ''}
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className={`btn ${selecting ? 'btn--soft' : 'btn--ghost'}`}
            onClick={() => {
              if (selecting) exitSelection()
              else setSelecting(true)
            }}
          >
            <Icon name={selecting ? 'close' : 'check'} size={18} />
            {selecting ? 'إنهاء التحديد' : 'تحديد'}
          </button>
          <button
            type="button"
            className="btn btn--outline"
            onClick={() => navigate('/print/employees?date=' + today)}
          >
            <Icon name="print" size={18} />
            طباعة القائمة
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => navigate('/employees?new=1')}
          >
            <Icon name="plus" size={18} />
            إضافة فرد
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

      <div className="filter-panel">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="ابحث بالاسم أو الخدمة أو النوع أو الملاحظات…"
        />
        <div className="filter-panel__grid">
          <label className="select-wrap">
            <span className="select-wrap__label">الخدمة</span>
            <select
              value={service}
              onChange={(event) => setService(event.target.value)}
            >
              <option value="">كل الخدمات</option>
              <option value="__unassigned">تحت التوزيع</option>
              {serviceOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="select-wrap">
            <span className="select-wrap__label">الدفعة</span>
            <select
              value={batch}
              onChange={(event) => setBatch(event.target.value)}
            >
              <option value="">كل الدفعات</option>
              <option value="1">الدفعة الأولى</option>
              <option value="2">الدفعة الثانية</option>
              <option value="3">الدفعة الثالثة</option>
              <option value="none">الخدمات المساندة</option>
            </select>
          </label>
          <label className="select-wrap">
            <span className="select-wrap__label">الحالة اليوم</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as StatusFilter)}
            >
              <option value="all">كل الحالات</option>
              <option value="present">حاضر</option>
              <option value="leave">في إجازة</option>
              <option value="unassigned">تحت التوزيع</option>
              <option value="unscheduled">غير مجدول</option>
            </select>
          </label>
          <label className="select-wrap">
            <span className="select-wrap__label">نوع الإذن</span>
            <select
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
            >
              <option value="">كل الأنواع</option>
              {typeOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="select-wrap">
            <span className="select-wrap__label">الإذن اليدوي</span>
            <select
              value={permitFilter}
              onChange={(event) =>
                setPermitFilter(event.target.value as PermitFilter)
              }
            >
              <option value="all">الكل</option>
              <option value="manual">عليه إذن يدوي</option>
              <option value="none">بدون إذن يدوي</option>
            </select>
          </label>
          <label className="select-wrap">
            <span className="select-wrap__label">الترتيب</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortMode)}
            >
              <option value="default">الترتيب الافتراضي</option>
              <option value="name">الاسم (أ–ي)</option>
              <option value="service">الخدمة</option>
            </select>
          </label>
        </div>
      </div>

      <div className="list-meta">
        <span>
          {visible.length} نتيجة
          {selecting && selectedEmployees.length
            ? ` · ${selectedEmployees.length} محدد`
            : ''}
        </span>
        {filtersActive && (
          <button
            type="button"
            className="link-btn link-btn--muted"
            onClick={clearFilters}
          >
            مسح الفلاتر
          </button>
        )}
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
              disabled={!visible.length || allVisibleSelected}
            >
              {allVisibleSelected
                ? 'كل النتائج محددة'
                : `تحديد كل النتائج (${visible.length})`}
            </button>
          </div>
          <div className="bulk-bar__actions">
            <button
              type="button"
              className="btn btn--tiny btn--ghost"
              onClick={() => setSelected(new Set())}
              disabled={!selectedEmployees.length}
            >
              مسح
            </button>
            <button
              type="button"
              className="btn btn--tiny btn--primary"
              onClick={() => setBulkOpen(true)}
              disabled={!selectedEmployees.length}
            >
              <Icon name="edit" size={16} />
              تعديل جماعي
            </button>
            <button
              type="button"
              className="btn btn--tiny btn--danger-ghost"
              onClick={handleBulkDelete}
              disabled={!selectedEmployees.length}
            >
              <Icon name="trash" size={16} />
              حذف المحدد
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

      {visible.length ? (
        <div className="employee-list">
          {visible.map(({ employee, calc }, index) => {
            const isSelected = selected.has(employee.id)
            return (
              <button
                type="button"
                key={employee.id}
                className={`employee-card ${
                  selecting ? 'is-selectable' : ''
                } ${isSelected ? 'is-selected' : ''}`.trim()}
                aria-pressed={selecting ? isSelected : undefined}
                onClick={() =>
                  selecting
                    ? toggleSelect(employee.id)
                    : navigate(`/employees?edit=${employee.id}`)
                }
              >
                {selecting ? (
                  <span className="pick-box" aria-hidden="true">
                    {isSelected && <Icon name="check" size={14} />}
                  </span>
                ) : (
                  <span className="employee-card__index">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                )}
                <span className="employee-card__avatar">
                  {employee.name.slice(0, 1)}
                </span>
                <span className="employee-card__body">
                  <span className="employee-card__name">{employee.name}</span>
                  <span className="employee-card__meta">
                    {employee.service || UNASSIGNED_SERVICE} ·{' '}
                    {batchLabel(employee.batch)}
                  </span>
                  <span className="employee-card__tags">
                    {employee.type && <span className="tag">{employee.type}</span>}
                    {employee.permitType && (
                      <span className="tag tag--gold">إذن يدوي</span>
                    )}
                    {employee.notes && (
                      <span className="tag tag--muted" title={employee.notes}>
                        ملاحظة
                      </span>
                    )}
                  </span>
                </span>
                <span className="employee-card__state">
                  <StatusBadge status={calc.status} />
                  <span
                    className="employee-card__hint"
                    title={
                      calc.status === 'leave' && calc.returnDate
                        ? employeeStatusText(calc)
                        : undefined
                    }
                  >
                    {calc.status === 'leave' && calc.returnDate
                      ? `حتى ${formatShortDate(calc.returnDate)}`
                      : calc.status === 'present' && calc.nextLeave
                        ? `إجازة ${formatShortDate(calc.nextLeave)}`
                        : calc.statusLabel}
                  </span>
                </span>
                <span className="employee-card__edit">
                  {!selecting && <Icon name="edit" size={17} />}
                </span>
              </button>
            )
          })}
        </div>
      ) : (
        <EmptyState
          icon="users"
          title="لا يوجد أفراد مطابقون"
          text="جرّب تغيير الفلاتر أو أضف فردًا جديدًا."
          action={
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => navigate('/employees?new=1')}
            >
              <Icon name="plus" size={18} />
              إضافة فرد
            </button>
          }
        />
      )}

      <BulkEmployeeDialog
        open={bulkOpen}
        employees={selectedEmployees}
        settings={data.settings}
        onClose={() => setBulkOpen(false)}
        onApply={applyBulk}
        onApplied={handleBulkApplied}
      />

      <EmployeeForm
        open={modalOpen}
        initial={editingEmployee}
        settings={data.settings}
        onClose={closeModal}
        onSave={save}
        onDelete={(id) => {
          deleteEmployee(id)
        }}
      />
    </div>
  )
}
