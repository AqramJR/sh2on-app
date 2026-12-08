import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { PermitForm } from '../components/PermitForm'
import {
  EmptyState,
  Pill,
  SearchInput,
} from '../components/ui'
import {
  addDays,
  endOfMonthISO,
  formatShortDate,
  startOfMonthISO,
  todayISO,
} from '../lib/dates'
import { permitStatus } from '../lib/calc'
import { matchesSearch } from '../lib/search'
import { useAppData } from '../lib/store'
import type { PermitStatus } from '../lib/types'

type StatusFilter = 'all' | PermitStatus
type PeriodFilter = 'all' | 'active' | 'month' | 'next30' | 'past'
type LinkFilter = 'all' | 'linked' | 'unlinked'
type SortMode = 'default' | 'start' | 'return' | 'name'

export function PermitsPage({
  navigate,
  params,
}: {
  navigate: (to: string, options?: { replace?: boolean }) => void
  params: URLSearchParams
}) {
  const { data, upsertPermit, deletePermit } = useAppData()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [service, setService] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [period, setPeriod] = useState<PeriodFilter>('all')
  const [link, setLink] = useState<LinkFilter>('all')
  const [sort, setSort] = useState<SortMode>('default')

  const editId = params.get('edit')
  const creating = params.get('new') === '1'
  const editingPermit =
    (editId && data.permits.find((permit) => permit.id === editId)) || null
  const modalOpen = creating || Boolean(editingPermit)

  const employeesById = useMemo(
    () => new Map(data.employees.map((employee) => [employee.id, employee])),
    [data.employees],
  )
  const employeesByName = useMemo(
    () => new Map(data.employees.map((employee) => [employee.name, employee])),
    [data.employees],
  )

  const sorted = useMemo(
    () => data.permits.slice().sort((a, b) => a.order - b.order),
    [data.permits],
  )

  const dated = useMemo(() => {
    const today = todayISO()
    return sorted.map((permit) => ({
      permit,
      status: permitStatus(permit, today),
      employee:
        (permit.employeeId && employeesById.get(permit.employeeId)) ||
        employeesByName.get(permit.name) ||
        null,
    }))
  }, [sorted, employeesById, employeesByName])

  const serviceOptions = useMemo(() => {
    const names = new Set<string>(data.settings.services)
    data.permits.forEach((permit) => {
      if (permit.service) names.add(permit.service)
    })
    return [...names].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ar'))
  }, [data.permits, data.settings.services])

  const typeOptions = useMemo(() => {
    const names = new Set<string>(
      data.settings.permitTypes.map((item) => item.name),
    )
    data.permits.forEach((permit) => {
      if (permit.type) names.add(permit.type)
    })
    return [...names].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ar'))
  }, [data.permits, data.settings.permitTypes])

  const filtered = useMemo(() => {
    const term = search.trim()
    const today = todayISO()
    const monthStart = startOfMonthISO(today)
    const monthEnd = endOfMonthISO(today)
    const next30 = addDays(today, 30)
    return dated.filter(({ permit, status: effectiveStatus, employee }) => {
      if (status !== 'all' && effectiveStatus !== status) return false
      if (service && permit.service !== service) return false
      if (typeFilter && permit.type !== typeFilter) return false
      if (link === 'linked' && !employee) return false
      if (link === 'unlinked' && employee) return false
      if (period === 'active' && effectiveStatus !== 'نشط') return false
      if (period === 'month') {
        if (permit.returnDate < monthStart || permit.start > monthEnd) {
          return false
        }
      }
      if (period === 'next30') {
        if (permit.returnDate < today || permit.start > next30) return false
      }
      if (period === 'past' && permit.returnDate >= today) return false
      if (!term) return true
      return matchesSearch(term, [
        permit.name,
        permit.type,
        permit.service,
        permit.note,
        effectiveStatus,
        employee?.name,
        employee?.service,
        formatShortDate(permit.start),
        formatShortDate(permit.returnDate),
        permit.start,
        permit.returnDate,
      ])
    })
  }, [
    dated,
    status,
    service,
    typeFilter,
    link,
    period,
    search,
  ])

  const visible = useMemo(() => {
    const list = filtered.slice()
    if (sort === 'start') {
      list.sort((a, b) => a.permit.start.localeCompare(b.permit.start))
    } else if (sort === 'return') {
      list.sort(
        (a, b) => a.permit.returnDate.localeCompare(b.permit.returnDate),
      )
    } else if (sort === 'name') {
      list.sort((a, b) => a.permit.name.localeCompare(b.permit.name, 'ar'))
    }
    return list
  }, [filtered, sort])

  const counts = useMemo(
    () => ({
      total: dated.length,
      active: dated.filter((row) => row.status === 'نشط').length,
      ended: dated.filter((row) => row.status === 'منتهي').length,
      cancelled: dated.filter((row) => row.status === 'ملغي').length,
    }),
    [dated],
  )

  const filtersActive =
    Boolean(search) ||
    Boolean(service) ||
    Boolean(typeFilter) ||
    status !== 'all' ||
    period !== 'all' ||
    link !== 'all'

  const clearFilters = () => {
    setSearch('')
    setStatus('all')
    setService('')
    setTypeFilter('')
    setPeriod('all')
    setLink('all')
  }

  const closeModal = () => navigate('/permits', { replace: true })

  return (
    <div className="page permits-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">سجل الأذونات</p>
          <h1 className="page-title">الأذونات والإجازات</h1>
          <p className="page-subtitle">
            {counts.total} إذنًا · {counts.active} نشط · {counts.ended} منتهي
            {counts.cancelled ? ` · ${counts.cancelled} ملغي` : ''}
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => navigate('/print/permits')}
          >
            <Icon name="print" size={18} />
            طباعة السجل
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => navigate('/permits?new=1')}
          >
            <Icon name="plus" size={18} />
            تسجيل إذن
          </button>
        </div>
      </div>

      <div className="permit-intro">
        <span className="permit-intro__icon">
          <Icon name="permit" size={20} />
        </span>
        <p>
          هذا السجل مرجع للأذونات والأجازات الفردية. تُحسب حالة الإذن تلقائيًا
          حسب تاريخ العودة، ويمكن إلغاؤه يدويًا. لتغيير حالة فرد في الحضور
          اليومي، استخدم «إذن يدوي» من صفحة تعديل الفرد.
        </p>
      </div>

      <div className="filter-panel">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="ابحث باسم الفرد أو نوع الإذن أو الخدمة أو الملاحظة…"
        />
        <div className="segmented segmented--inline" role="tablist" aria-label="حالة الإذن">
          {(
            [
              { value: 'all', label: 'الكل', count: counts.total },
              { value: 'نشط', label: 'نشط', count: counts.active },
              { value: 'منتهي', label: 'منتهي', count: counts.ended },
              { value: 'ملغي', label: 'ملغي', count: counts.cancelled },
            ] as { value: StatusFilter; label: string; count?: number }[]
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={status === option.value}
              className={`segmented__item ${status === option.value ? 'is-active' : ''}`}
              onClick={() => setStatus(option.value)}
            >
              {option.label}
              {typeof option.count === 'number' && (
                <span className="segmented__count">{option.count}</span>
              )}
            </button>
          ))}
        </div>
        <div className="filter-panel__grid">
          <label className="select-wrap">
            <span className="select-wrap__label">الخدمة</span>
            <select
              value={service}
              onChange={(event) => setService(event.target.value)}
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
            <span className="select-wrap__label">الفترة</span>
            <select
              value={period}
              onChange={(event) =>
                setPeriod(event.target.value as PeriodFilter)
              }
            >
              <option value="all">كل الفترات</option>
              <option value="active">النشطة الآن</option>
              <option value="month">هذا الشهر</option>
              <option value="next30">خلال 30 يومًا</option>
              <option value="past">منتهية سابقًا</option>
            </select>
          </label>
          <label className="select-wrap">
            <span className="select-wrap__label">الربط بفرد</span>
            <select
              value={link}
              onChange={(event) => setLink(event.target.value as LinkFilter)}
            >
              <option value="all">الكل</option>
              <option value="linked">مطابق لفرد</option>
              <option value="unlinked">مرجع فقط</option>
            </select>
          </label>
          <label className="select-wrap">
            <span className="select-wrap__label">الترتيب</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortMode)}
            >
              <option value="default">الترتيب الافتراضي</option>
              <option value="start">تاريخ البداية</option>
              <option value="return">تاريخ العودة</option>
              <option value="name">الاسم (أ–ي)</option>
            </select>
          </label>
        </div>
      </div>

      <div className="list-meta">
        <span>{visible.length} نتيجة</span>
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

      {visible.length ? (
        <div className="permit-list">
          {visible.map(({ permit, status: effectiveStatus, employee }, index) => (
            <button
              type="button"
              key={permit.id}
              className="permit-card"
              onClick={() => navigate(`/permits?edit=${permit.id}`)}
            >
              <span className={`permit-card__stripe permit-card__stripe--${effectiveStatus}`} />
              <span className="permit-card__index">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="permit-card__body">
                <span className="permit-card__top">
                  <span className="permit-card__name">{permit.name}</span>
                  <Pill
                    tone={
                      effectiveStatus === 'نشط'
                        ? 'green'
                        : effectiveStatus === 'ملغي'
                          ? 'rose'
                          : 'neutral'
                    }
                  >
                    {effectiveStatus}
                  </Pill>
                </span>
                <span className="permit-card__meta">
                  {permit.type} · {permit.service || 'بدون خدمة'}
                </span>
                <span className="permit-card__dates">
                  <span>
                    <Icon name="calendar" size={14} />
                    {formatShortDate(permit.start)}
                  </span>
                  <span className="permit-card__arrow">
                    <Icon name="arrow-left" size={13} />
                  </span>
                  <span>
                    <Icon name="clock" size={14} />
                    {formatShortDate(permit.returnDate)}
                  </span>
                  <span className="permit-card__days">{permit.days} يومًا</span>
                </span>
                {permit.note && (
                  <span className="permit-card__note">{permit.note}</span>
                )}
              </span>
              <span className="permit-card__side">
                <Pill tone={employee ? 'green' : 'neutral'}>
                  {employee ? 'مطابق لفرد' : 'مرجع فقط'}
                </Pill>
                <span className="permit-card__edit">
                  <Icon name="edit" size={17} />
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="permit"
          title="لا توجد أذونات مطابقة"
          text="جرّب تغيير الفلاتر أو سجّل إذنًا جديدًا."
          action={
            filtersActive ? (
              <button
                type="button"
                className="btn btn--outline"
                onClick={clearFilters}
              >
                مسح الفلاتر
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => navigate('/permits?new=1')}
              >
                <Icon name="plus" size={18} />
                تسجيل إذن
              </button>
            )
          }
        />
      )}

      <PermitForm
        open={modalOpen}
        initial={editingPermit}
        employees={data.employees}
        settings={data.settings}
        onClose={closeModal}
        onSave={(permit) => upsertPermit(permit)}
        onDelete={(id) => deletePermit(id)}
      />
    </div>
  )
}
