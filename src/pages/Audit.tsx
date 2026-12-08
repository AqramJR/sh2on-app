import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import type { IconName } from '../components/Icon'
import {
  EmptyState,
  Modal,
  Pill,
  SearchInput,
  Segmented,
} from '../components/ui'
import {
  addDays,
  formatFullDate,
  formatTimestamp,
  todayISO,
} from '../lib/dates'
import { matchesSearch } from '../lib/search'
import { useAppData } from '../lib/store'
import { MAX_AUDIT_ENTRIES } from '../lib/types'
import type { AuditAction, AuditEntry } from '../lib/types'

type Filter = 'all' | 'undoable' | 'undone'
type ActionFilter = 'all' | AuditAction
type ActorFilter = 'all' | string

const ACTION_META: Record<
  AuditAction,
  { label: string; icon: IconName; tone: string }
> = {
  'employee-create': { label: 'إضافة فرد', icon: 'plus', tone: 'green' },
  'employee-update': { label: 'تعديل فرد', icon: 'edit', tone: 'blue' },
  'employee-delete': { label: 'حذف فرد', icon: 'trash', tone: 'rose' },
  'employee-bulk-update': {
    label: 'تعديل جماعي للأفراد',
    icon: 'users',
    tone: 'blue',
  },
  'employee-bulk-delete': {
    label: 'حذف جماعي للأفراد',
    icon: 'trash',
    tone: 'rose',
  },
  'employee-import': {
    label: 'استيراد أفراد من Excel',
    icon: 'upload',
    tone: 'amber',
  },
  'leave-adjustment-save': {
    label: 'تسوية خصم إجازات',
    icon: 'calendar',
    tone: 'green',
  },
  'leave-adjustment-delete': {
    label: 'حذف تسوية خصم إجازات',
    icon: 'trash',
    tone: 'rose',
  },
  'permit-create': { label: 'إضافة إذن', icon: 'permit', tone: 'green' },
  'permit-update': { label: 'تعديل إذن', icon: 'permit', tone: 'blue' },
  'permit-delete': { label: 'حذف إذن', icon: 'trash', tone: 'rose' },
  'settings-save': { label: 'تعديل الإعدادات', icon: 'settings', tone: 'slate' },
  'exception-save': { label: 'استثناء يومي', icon: 'bolt', tone: 'amber' },
  'exception-delete': { label: 'حذف استثناء', icon: 'bolt', tone: 'rose' },
  'exception-bulk': {
    label: 'استثناء جماعي',
    icon: 'bolt',
    tone: 'amber',
  },
  'snapshot-save': { label: 'اعتماد كشف', icon: 'archive', tone: 'green' },
  'snapshot-delete': { label: 'حذف أرشيف', icon: 'trash', tone: 'rose' },
  'sheet-sync': { label: 'مزامنة الشيت', icon: 'refresh', tone: 'blue' },
  'data-import': { label: 'استيراد نسخة', icon: 'upload', tone: 'amber' },
  'data-reset': { label: 'استعادة البيانات', icon: 'alert', tone: 'rose' },
  undo: { label: 'تراجع', icon: 'history', tone: 'slate' },
}

const ACTION_OPTIONS = Object.keys(ACTION_META) as AuditAction[]

function localDayKey(timestamp: string): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return timestamp.slice(0, 10)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function dayLabel(key: string): string {
  const today = todayISO()
  if (key === today) return 'اليوم'
  if (key === addDays(today, -1)) return 'أمس'
  return formatFullDate(key)
}

export function AuditPage({
  navigate,
}: {
  navigate: (to: string) => void
}) {
  const { data, undoAudit } = useAppData()
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [action, setAction] = useState<ActionFilter>('all')
  const [actor, setActor] = useState<ActorFilter>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [target, setTarget] = useState<AuditEntry | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const actors = useMemo(() => {
    const unique = new Set<string>()
    data.audit.forEach((entry) => {
      if (entry.actor) unique.add(entry.actor)
    })
    return [...unique].sort((a, b) => a.localeCompare(b, 'ar'))
  }, [data.audit])

  const filtersActive =
    filter !== 'all' ||
    Boolean(search.trim()) ||
    action !== 'all' ||
    actor !== 'all' ||
    Boolean(from) ||
    Boolean(to)

  const clearFilters = () => {
    setFilter('all')
    setSearch('')
    setAction('all')
    setActor('all')
    setFrom('')
    setTo('')
  }

  const entries = useMemo(() => {
    const term = search.trim()
    return data.audit
      .filter((entry) => {
        if (filter === 'undoable') {
          return entry.undoable && !entry.undoneAt && Boolean(entry.undo)
        }
        if (filter === 'undone') return Boolean(entry.undoneAt)
        return true
      })
      .filter((entry) => action === 'all' || entry.action === action)
      .filter((entry) => actor === 'all' || entry.actor === actor)
      .filter((entry) => {
        const day = localDayKey(entry.at)
        if (from && day < from) return false
        if (to && day > to) return false
        return true
      })
      .filter((entry) => {
        if (!term) return true
        return matchesSearch(term, [
          entry.label,
          entry.detail,
          entry.actor,
          entry.action,
          ACTION_META[entry.action].label,
          formatTimestamp(entry.at),
          localDayKey(entry.at),
          formatFullDate(localDayKey(entry.at)),
        ])
      })
      .sort((a, b) => b.at.localeCompare(a.at))
  }, [data.audit, filter, search, action, actor, from, to])

  const groups = useMemo(() => {
    const map = new Map<string, AuditEntry[]>()
    entries.forEach((entry) => {
      const key = localDayKey(entry.at)
      const list = map.get(key) ?? []
      list.push(entry)
      map.set(key, list)
    })
    return [...map.entries()]
  }, [entries])

  const undoableCount = data.audit.filter(
    (entry) => entry.undoable && !entry.undoneAt && Boolean(entry.undo),
  ).length
  const undoneCount = data.audit.filter((entry) => entry.undoneAt).length

  const handleUndo = () => {
    if (!target) return
    const ok = undoAudit(target.id)
    if (!ok) {
      setError('تعذر التراجع عن هذا الإجراء — ربما تم التراجع عنه بالفعل.')
      return
    }
    setNotice(`تم التراجع عن «${target.label}».`)
    setError('')
    setTarget(null)
  }

  return (
    <div className="page audit-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">تتبع التغييرات</p>
          <h1 className="page-title">سجل التعديلات</h1>
          <p className="page-subtitle">
            كل إضافة أو تعديل أو اعتماد، مع إمكانية التراجع عن آخر الإجراءات.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => navigate('/calendar')}
          >
            <Icon name="calendar" size={18} />
            التقويم
          </button>
          <button
            type="button"
            className="btn btn--outline"
            onClick={() => navigate('/daily')}
          >
            <Icon name="table" size={18} />
            الحضور اليومي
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

      <div className="audit-summary">
        <div className="audit-summary__item">
          <span className="audit-summary__icon">
            <Icon name="history" size={18} />
          </span>
          <div>
            <span>إجمالي السجل</span>
            <strong>{data.audit.length}</strong>
          </div>
        </div>
        <div className="audit-summary__item audit-summary__item--green">
          <span className="audit-summary__icon">
            <Icon name="history" size={18} />
          </span>
          <div>
            <span>قابل للتراجع</span>
            <strong>{undoableCount}</strong>
          </div>
        </div>
        <div className="audit-summary__item audit-summary__item--amber">
          <span className="audit-summary__icon">
            <Icon name="check" size={18} />
          </span>
          <div>
            <span>تم التراجع عنه</span>
            <strong>{undoneCount}</strong>
          </div>
        </div>
      </div>

      <div className="audit-toolbar">
        <Segmented<Filter>
          ariaLabel="تصفية السجل"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'الكل', count: data.audit.length },
            { value: 'undoable', label: 'قابل للتراجع', count: undoableCount },
            { value: 'undone', label: 'تم التراجع', count: undoneCount },
          ]}
        />
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="ابحث في السجل بالاسم أو التفاصيل أو المستخدم…"
          label="بحث في سجل التعديلات"
        />
      </div>

      <div className="filter-panel">
        <div className="filter-panel__grid">
          <label className="select-wrap">
            <span className="select-wrap__label">نوع الإجراء</span>
            <select
              value={action}
              onChange={(event) =>
                setAction(event.target.value as ActionFilter)
              }
            >
              <option value="all">كل الإجراءات</option>
              {ACTION_OPTIONS.map((key) => (
                <option key={key} value={key}>
                  {ACTION_META[key].label}
                </option>
              ))}
            </select>
          </label>
          <label className="select-wrap">
            <span className="select-wrap__label">المستخدم</span>
            <select
              value={actor}
              onChange={(event) => setActor(event.target.value)}
            >
              <option value="all">كل المستخدمين</option>
              {actors.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="select-wrap select-wrap--date">
            <span className="select-wrap__label">من تاريخ</span>
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label className="select-wrap select-wrap--date">
            <span className="select-wrap__label">إلى تاريخ</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
        </div>
      </div>

      <div className="list-meta">
        <span>
          {entries.length} إجراء
          {filtersActive ? ` من أصل ${data.audit.length}` : ''}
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

      {error && (
        <div className="inline-alert inline-alert--error">
          <Icon name="alert" size={17} />
          <span>{error}</span>
        </div>
      )}

      {groups.length ? (
        <div className="audit-groups">
          {groups.map(([day, dayEntries]) => (
            <section key={day} className="audit-group">
              <header className="audit-group__head">
                <h2>{dayLabel(day)}</h2>
                <span>{dayEntries.length} إجراء</span>
              </header>
              <ul className="audit-list">
                {dayEntries.map((entry) => {
                  const meta = ACTION_META[entry.action]
                  const canUndo =
                    entry.undoable && !entry.undoneAt && Boolean(entry.undo)
                  return (
                    <li
                      key={entry.id}
                      className={`audit-row ${entry.undoneAt ? 'is-undone' : ''}`.trim()}
                    >
                      <span
                        className={`audit-row__icon audit-row__icon--${meta.tone}`}
                      >
                        <Icon name={meta.icon} size={17} />
                      </span>
                      <div className="audit-row__body">
                        <div className="audit-row__title">
                          <strong>{entry.label || meta.label}</strong>
                          {entry.undoneAt ? (
                            <Pill tone="neutral">تم التراجع</Pill>
                          ) : canUndo ? (
                            <Pill tone="green">قابل للتراجع</Pill>
                          ) : (
                            <Pill tone="neutral">محفوظ</Pill>
                          )}
                        </div>
                        {entry.detail && (
                          <p className="audit-row__detail">{entry.detail}</p>
                        )}
                        <p className="audit-row__meta">
                          <span>{formatTimestamp(entry.at)}</span>
                          {entry.actor && <span>بواسطة {entry.actor}</span>}
                          {entry.undoneAt && (
                            <span>تراجع {formatTimestamp(entry.undoneAt)}</span>
                          )}
                        </p>
                      </div>
                      <div className="audit-row__actions">
                        {canUndo && (
                          <button
                            type="button"
                            className="btn btn--tiny btn--outline"
                            onClick={() => {
                              setTarget(entry)
                              setError('')
                            }}
                          >
                            <Icon name="history" size={15} />
                            تراجع
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="history"
          title="لا توجد إجراءات مطابقة"
          text={
            data.audit.length
              ? 'جرّب تغيير التصفية أو مسح البحث.'
              : 'ستظهر هنا كل التعديلات والاعتمادات فور تنفيذها.'
          }
          action={
            data.audit.length ? (
              <button
                type="button"
                className="btn btn--outline"
                onClick={clearFilters}
              >
                مسح الفلاتر
              </button>
            ) : undefined
          }
        />
      )}

      <p className="page-note">
        <Icon name="clock" size={16} />
        يُحفظ آخر {MAX_AUDIT_ENTRIES} إجراء في مستند واحد. التراجع يعيد القيم
        السابقة للفرد أو الإذن أو الاستثناء أو الاعتماد، ويُسجّل نفسه كإجراء
        جديد. التعديل الجماعي يُسجّل مرة واحدة، ويمكن التراجع عنه كاملًا. المزامنة
        والاستيراد واستعادة البيانات غير قابلة للتراجع.
      </p>

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="التراجع عن التعديل"
        subtitle={target?.label}
        footer={
          <>
            <div className="modal__actions-group" />
            <div className="modal__actions-group">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setTarget(null)}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={handleUndo}
              >
                <Icon name="history" size={17} />
                تأكيد التراجع
              </button>
            </div>
          </>
        }
      >
        <div className="inline-alert inline-alert--warning">
          <Icon name="alert" size={17} />
          <span>
            سيُعاد النظام إلى الحالة السابقة لهذا الإجراء. أي تعديل لاحق على نفس
            العنصر سيبقى كما هو، وسيُضاف هذا التراجع إلى السجل.
          </span>
        </div>
        {target?.detail && <p className="muted-text">{target.detail}</p>}
        {target?.action === 'snapshot-save' && (
          <div className="inline-alert inline-alert--info">
            <Icon name="archive" size={17} />
            <span>
              التراجع عن الاعتماد يحذف الكشف من الأرشيف أو يعيد النسخة المعتمدة
              السابقة إن وجدت.
            </span>
          </div>
        )}
        {target?.action === 'employee-delete' && (
          <div className="inline-alert inline-alert--info">
            <Icon name="users" size={17} />
            <span>سيُعاد الفرد مع الأذونات المرتبطة به كما كانت قبل الحذف.</span>
          </div>
        )}
        {target?.action === 'employee-bulk-update' && (
          <div className="inline-alert inline-alert--info">
            <Icon name="users" size={17} />
            <span>
              سيُعاد {target.undo?.employees?.length ?? 0} فردًا إلى بياناتهم
              السابقة (الخدمة، الدفعة، النوع، الملاحظات).
            </span>
          </div>
        )}
        {target?.action === 'exception-bulk' && (
          <div className="inline-alert inline-alert--info">
            <Icon name="bolt" size={17} />
            <span>
              سيُعاد {target.undo?.exceptions?.length ?? 0} استثناء سابق كما كان
              {target.undo?.exceptionIds?.length
                ? `، وتُحذف ${target.undo.exceptionIds.length} استثناءًا أنشأتها العملية`
                : ''}
              .
            </span>
          </div>
        )}
      </Modal>
    </div>
  )
}
