import { useEffect, useMemo, useState } from 'react'
import { formatShortDate } from '../lib/dates'
import type {
  BulkDailyAction,
  BulkDailyInput,
  BulkOperationResult,
  DailyException,
  Employee,
} from '../lib/types'
import { MAX_EXCEPTIONS } from '../lib/types'
import { Modal, Segmented } from './ui'

interface BulkDailyDialogProps {
  open: boolean
  date: string
  employees: Employee[]
  exceptions: DailyException[]
  /** Total exceptions across all dates, used for the global cap preview. */
  totalExceptions: number
  defaultAction: BulkDailyAction
  onClose: () => void
  onApply: (input: BulkDailyInput) => BulkOperationResult
  onApplied: (result: BulkOperationResult) => void
}

export function BulkDailyDialog({
  open,
  date,
  employees,
  exceptions,
  totalExceptions,
  defaultAction,
  onClose,
  onApply,
  onApplied,
}: BulkDailyDialogProps) {
  const [action, setAction] = useState<BulkDailyAction>(defaultAction)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setAction(defaultAction)
    setNote('')
    setError('')
  }, [open, defaultAction])

  const dayExceptions = useMemo(
    () => exceptions.filter((exception) => exception.date === date),
    [exceptions, date],
  )
  const byEmployee = useMemo(
    () =>
      new Map(
        dayExceptions.map((exception) => [
          exception.employeeId,
          exception,
        ]),
      ),
    [dayExceptions],
  )

  const withException = employees.filter((employee) =>
    byEmployee.has(employee.id),
  )
  const newAdds =
    action === 'remove'
      ? 0
      : employees.filter((employee) => !byEmployee.has(employee.id)).length
  const projected =
    action === 'remove'
      ? totalExceptions - withException.length
      : totalExceptions + newAdds
  const capExceeded = action !== 'remove' && projected > MAX_EXCEPTIONS
  const kind = action === 'leave' ? 'leave' : 'present'
  const trimmedNote = note.trim().slice(0, 200)
  const affected =
    action === 'remove'
      ? withException.length
      : employees.filter((employee) => {
          const before = byEmployee.get(employee.id)
          if (!before) return true
          const nextNote = trimmedNote || before.note || ''
          return before.kind !== kind || before.note !== nextNote
        }).length

  const submit = () => {
    if (capExceeded) {
      setError(
        `سيصل عدد الاستثناءات إلى ${projected} من أصل ${MAX_EXCEPTIONS}. احذف استثناءات قديمة أولًا.`,
      )
      return
    }
    if (!affected) {
      setError('لا يوجد أفراد يمكن تطبيق الإجراء عليهم.')
      return
    }
    const result = onApply({
      date,
      employeeIds: employees.map((employee) => employee.id),
      action,
      note: action === 'remove' ? undefined : note,
    })
    if (!result.ok) {
      setError(result.message ?? 'تعذر تنفيذ الاستثناء الجماعي.')
      return
    }
    setError('')
    onClose()
    onApplied(result)
  }

  const actionLabel =
    action === 'leave'
      ? 'إجازة'
      : action === 'present'
        ? 'حضور'
        : 'إزالة الاستثناء'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="استثناء جماعي ليوم واحد"
      subtitle={`${formatShortDate(date)} — يطبّق على الأفراد المحددين فقط، ويُسجّل كإجراء واحد قابل للتراجع.`}
      size="wide"
      footer={
        <div className="modal__actions">
          <span className="modal__actions-group" />
          <div className="modal__actions-group">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              إلغاء
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={submit}
              disabled={!affected || capExceeded}
            >
              {action === 'remove'
                ? `إزالة ${affected} استثناء`
                : `تطبيق ${actionLabel} على ${affected}`}
            </button>
          </div>
        </div>
      }
    >
      <div className="bulk-dialog">
        <Segmented<BulkDailyAction>
          ariaLabel="نوع الاستثناء الجماعي"
          value={action}
          onChange={(next) => {
            setAction(next)
            setError('')
          }}
          options={[
            { value: 'present', label: 'حاضر' },
            { value: 'leave', label: 'إجازة' },
            { value: 'remove', label: 'إزالة الاستثناء' },
          ]}
        />

        <div className="bulk-preview">
          <span className="bulk-preview__count">{employees.length} محدد</span>
          <p>
            {employees
              .slice(0, 6)
              .map((employee) => employee.name)
              .join('، ')}
            {employees.length > 6
              ? ` و${employees.length - 6} آخرين`
              : ''}
          </p>
          <span className="bulk-preview__hint">
            {action === 'remove'
              ? `${withException.length} منهم لديهم استثناء حالي في هذا التاريخ.`
              : `${newAdds} استثناء جديد · الإجمالي بعد التطبيق: ${projected} من ${MAX_EXCEPTIONS}.`}
          </span>
        </div>

        {error && (
          <div className="inline-alert inline-alert--error" role="alert">
            <span>{error}</span>
          </div>
        )}
        {capExceeded && !error && (
          <div className="inline-alert inline-alert--warning">
            <span>
              لا يمكن إضافة استثناءات جديدة: سيصل العدد إلى {projected} من أصل{' '}
              {MAX_EXCEPTIONS}. احذف استثناءات قديمة أولًا.
            </span>
          </div>
        )}

        {action !== 'remove' && (
          <label className="field">
            <span className="field__label">ملاحظة اختيارية</span>
            <textarea
              className="input textarea"
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="سبب الاستثناء أو أي تفاصيل قصيرة…"
              maxLength={200}
            />
            <span className="field__hint">
              تُطبّق نفس الملاحظة على كل الأفراد المحددين.
            </span>
          </label>
        )}

        <div className="bulk-names" aria-label="حالة الأفراد المحددين">
          <div className="bulk-names__head">
            <span>الفرد</span>
            <span>الوضع الحالي</span>
          </div>
          <ul>
            {employees.map((employee) => {
              const exception = byEmployee.get(employee.id)
              return (
                <li key={employee.id}>
                  <span className="bulk-names__name">{employee.name}</span>
                  <span className="bulk-names__state">
                    {exception
                      ? exception.kind === 'leave'
                        ? 'إجازة (استثناء)'
                        : 'حضور (استثناء)'
                      : 'الوضع التلقائي'}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </Modal>
  )
}
