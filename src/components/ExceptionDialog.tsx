import { useEffect, useMemo, useState } from 'react'
import { Icon } from './Icon'
import { Modal, SearchInput, StatusBadge } from './ui'
import { calcEmployee } from '../lib/calc'
import { formatWithWeekday } from '../lib/dates'
import { useAppData } from '../lib/store'
import type { DailyExceptionKind } from '../lib/types'

export function ExceptionDialog({
  open,
  date,
  employeeId,
  onClose,
  onDone,
}: {
  open: boolean
  date: string
  employeeId?: string
  onClose: () => void
  onDone?: (message: string) => void
}) {
  const { data, saveDailyException, removeDailyException } = useAppData()
  const [selectedId, setSelectedId] = useState(employeeId ?? '')
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<DailyExceptionKind>('leave')
  const [note, setNote] = useState('')

  const employees = useMemo(
    () => [...data.employees].sort((a, b) => a.order - b.order),
    [data.employees],
  )
  const selected = employees.find((employee) => employee.id === selectedId)
  const current = selected
    ? calcEmployee(selected, date, data.settings, [], {
        leaveAdjustments: data.leaveAdjustments,
      })
    : null
  const existing = useMemo(
    () =>
      data.exceptions.find(
        (item) => item.date === date && item.employeeId === selectedId,
      ),
    [data.exceptions, date, selectedId],
  )

  useEffect(() => {
    if (!open) return
    setSelectedId(employeeId ?? '')
    setQuery('')
    setNote('')
  }, [open, employeeId, date])

  useEffect(() => {
    if (!selected) return
    const saved = data.exceptions.find(
      (item) => item.date === date && item.employeeId === selected.id,
    )
    if (saved) {
      setKind(saved.kind)
      setNote(saved.note)
      return
    }
    const auto = calcEmployee(selected, date, data.settings, [], {
      leaveAdjustments: data.leaveAdjustments,
    })
    setKind(auto.status === 'leave' ? 'present' : 'leave')
    setNote('')
  }, [selected, date, data.exceptions, data.settings, data.leaveAdjustments])

  const matches = useMemo(() => {
    const term = query.trim()
    if (!term) return employees
    return employees.filter(
      (employee) =>
        employee.name.includes(term) ||
        employee.service.includes(term) ||
        employee.type.includes(term),
    )
  }, [employees, query])

  const handleSave = () => {
    if (!selected) return
    saveDailyException({
      date,
      employeeId: selected.id,
      kind,
      note,
    })
    onDone?.(
      `تم حفظ استثناء ${selected.name}: ${
        kind === 'leave' ? 'إجازة' : 'حضور'
      } ليوم ${formatWithWeekday(date)}.`,
    )
    onClose()
  }

  const handleClear = () => {
    if (!existing) return
    removeDailyException(existing.id)
    onDone?.(`تم حذف استثناء ${selected?.name ?? 'الفرد'}.`)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="استثناء يومي سريع"
      subtitle={formatWithWeekday(date)}
      size="wide"
      footer={
        <>
          <div className="modal__actions-group">
            {existing && (
              <button
                type="button"
                className="btn btn--danger-ghost"
                onClick={handleClear}
              >
                <Icon name="trash" size={17} />
                حذف الاستثناء
              </button>
            )}
          </div>
          <div className="modal__actions-group">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              إلغاء
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleSave}
              disabled={!selected}
            >
              <Icon name="bolt" size={17} />
              حفظ الاستثناء
            </button>
          </div>
        </>
      }
    >
      <p className="settings-help exception-intro">
        الاستثناء يغيّر حالة فرد واحد في هذا اليوم فقط، ولا يمس دورة الإجازات
        أو الأذونات. يظهر فورًا في الكشف والتقويم والتغطية وCSV والطباعة.
      </p>

      {!employeeId && (
        <>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="ابحث باسم الفرد أو الخدمة…"
          />
          {!selected && (
            <ul className="exception-people">
              {matches.map((employee) => (
                <li key={employee.id}>
                  <button
                    type="button"
                    className="exception-person"
                    onClick={() => setSelectedId(employee.id)}
                  >
                    <span className="exception-person__avatar">
                      {employee.name.slice(0, 1)}
                    </span>
                    <span className="exception-person__body">
                      <strong>{employee.name}</strong>
                      <small>
                        {employee.service || 'بدون خدمة'}
                        {employee.batch ? ` · الدفعة ${employee.batch}` : ''}
                      </small>
                    </span>
                    <Icon name="chevron-left" size={16} />
                  </button>
                </li>
              ))}
              {!matches.length && (
                <li className="exception-people__empty">لا توجد نتائج مطابقة.</li>
              )}
            </ul>
          )}
        </>
      )}

      {selected && (
        <>
          <div className="exception-selected">
            <span className="exception-selected__avatar">
              {selected.name.slice(0, 1)}
            </span>
            <div className="exception-selected__body">
              <strong>{selected.name}</strong>
              <small>
                {selected.service || 'بدون خدمة'}
                {selected.batch ? ` · الدفعة ${selected.batch}` : ''}
                {current ? ` · الحالة المحسوبة: ${current.statusLabel}` : ''}
              </small>
            </div>
            {!employeeId && (
              <button
                type="button"
                className="btn btn--tiny btn--outline"
                onClick={() => setSelectedId('')}
              >
                تغيير
              </button>
            )}
          </div>

          {existing && (
            <div className="inline-alert inline-alert--info">
              <Icon name="bolt" size={17} />
              <span>
                يوجد استثناء محفوظ لهذا اليوم:{' '}
                {existing.kind === 'leave' ? 'إجازة' : 'حضور'}
                {existing.note ? ` — ${existing.note}` : ''}. الحفظ سيستبدله.
              </span>
            </div>
          )}

          <div className="exception-kinds" role="group" aria-label="نوع الاستثناء">
            <button
              type="button"
              className={`exception-kind ${kind === 'present' ? 'is-active' : ''}`}
              onClick={() => setKind('present')}
            >
              <span className="exception-kind__icon exception-kind__icon--green">
                <Icon name="check" size={18} />
              </span>
              <span>
                <strong>تسجيل حضور</strong>
                <small>يعمل اليوم رغم إجازته المحسوبة</small>
              </span>
            </button>
            <button
              type="button"
              className={`exception-kind ${kind === 'leave' ? 'is-active' : ''}`}
              onClick={() => setKind('leave')}
            >
              <span className="exception-kind__icon exception-kind__icon--amber">
                <Icon name="calendar" size={18} />
              </span>
              <span>
                <strong>تسجيل إجازة</strong>
                <small>غائب اليوم رغم حضوره المحسوب</small>
              </span>
            </button>
          </div>

          <label className="field">
            <span className="field__label">سبب الاستثناء (اختياري)</span>
            <textarea
              className="textarea"
              rows={2}
              value={note}
              maxLength={200}
              onChange={(event) => setNote(event.target.value)}
              placeholder="مثال: مأمورية خارجية أو عودة مبكرة من الإجازة."
            />
            <span className="field__hint">
              يظهر السبب في سجل التعديلات وكشف اليوم المعتمد.
            </span>
          </label>

          {current && kind !== existing?.kind && (
            <p className="exception-preview">
              <StatusBadge
                status={kind === 'leave' ? 'leave' : 'present'}
                label={kind === 'leave' ? 'إجازة (استثناء)' : 'حاضر (استثناء)'}
              />
              <span>
                ستتغير الحالة من «{current.statusLabel}» إلى{' '}
                {kind === 'leave' ? 'إجازة' : 'حضور'} في {formatWithWeekday(date)}{' '}
                فقط.
              </span>
            </p>
          )}
        </>
      )}
    </Modal>
  )
}
