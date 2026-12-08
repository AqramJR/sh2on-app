import { useEffect, useMemo, useState } from 'react'
import {
  addDays,
  diffDays,
  formatShortDate,
  todayISO,
} from '../lib/dates'
import { findEmployeeByName } from '../lib/calc'
import { makeId } from '../lib/seed'
import type {
  AppSettings,
  Employee,
  Permit,
  PermitStatus,
} from '../lib/types'
import {
  FormField,
  Modal,
  SelectInput,
  TextInput,
} from './ui'
import { StatusBadge } from './ui'

interface PermitFormProps {
  open: boolean
  initial: Permit | null
  employees: Employee[]
  settings: AppSettings
  onClose: () => void
  onSave: (permit: Permit) => void
  onDelete?: (id: string) => void
}

interface FormState {
  name: string
  service: string
  type: string
  start: string
  days: string
  status: PermitStatus
  note: string
}

function initialState(permit: Permit | null): FormState {
  if (!permit) {
    return {
      name: '',
      service: '',
      type: '',
      start: todayISO(),
      days: '',
      status: 'نشط',
      note: '',
    }
  }
  return {
    name: permit.name,
    service: permit.service,
    type: permit.type,
    start: permit.start,
    days: String(permit.days),
    status:
      permit.status === 'نشط' && permit.returnDate <= todayISO()
        ? 'منتهي'
        : permit.status,
    note: permit.note,
  }
}

export function PermitForm({
  open,
  initial,
  employees,
  settings,
  onClose,
  onSave,
  onDelete,
}: PermitFormProps) {
  const [form, setForm] = useState<FormState>(() => initialState(initial))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [linkedId, setLinkedId] = useState<string | null>(
    initial?.employeeId ?? null,
  )

  useEffect(() => {
    if (open) {
      setForm(initialState(initial))
      setLinkedId(initial?.employeeId ?? null)
      setErrors({})
    }
  }, [open, initial])

  const linkedEmployee = useMemo(
    () =>
      employees.find((employee) => employee.id === linkedId) ??
      findEmployeeByName(employees, form.name),
    [employees, linkedId, form.name],
  )

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }))
    setErrors((previous) => {
      if (!previous[key]) return previous
      const next = { ...previous }
      delete next[key]
      return next
    })
  }

  const updateName = (name: string) => {
    const match = findEmployeeByName(employees, name)
    setLinkedId(match?.id ?? null)
    setForm((previous) => ({
      ...previous,
      name,
      service: match && !previous.service ? match.service : previous.service,
    }))
  }

  const updateType = (type: string) => {
    const previousDefault = settings.permitTypes.find(
      (item) => item.name === form.type,
    )?.days
    const nextDefault = settings.permitTypes.find((item) => item.name === type)?.days
    setForm((previous) => ({
      ...previous,
      type,
      days:
        nextDefault !== undefined &&
        (!previous.days || Number(previous.days) === previousDefault || previousDefault === 0)
          ? String(nextDefault)
          : previous.days,
    }))
  }

  const days = Math.max(0, Number(form.days) || 0)
  const returnDate = form.start ? addDays(form.start, days) : todayISO()
  const durationDays =
    form.start && returnDate > form.start ? diffDays(returnDate, form.start) : 0

  const submit = () => {
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = 'اسم الفرد مطلوب.'
    if (!form.type.trim()) next.type = 'نوع الإذن مطلوب.'
    if (!form.start) next.start = 'تاريخ البداية مطلوب.'
    if (!Number.isFinite(Number(form.days)) || Number(form.days) < 0) {
      next.days = 'المدة يجب أن تكون رقمًا صحيحًا.'
    }
    if (days === 0) next.days = 'المدة يجب أن تكون أكبر من صفر.'
    setErrors(next)
    if (Object.keys(next).length) return

    const permit: Permit = {
      id: initial?.id ?? makeId('permit'),
      order: initial?.order ?? 0,
      name: form.name.trim(),
      employeeId: linkedEmployee?.id ?? linkedId,
      service: form.service.trim() || linkedEmployee?.service || '',
      type: form.type.trim(),
      start: form.start,
      days,
      returnDate,
      status: form.status,
      note: form.note.trim(),
      createdAt: initial?.createdAt,
      updatedAt: initial?.updatedAt,
    }
    onSave(permit)
    onClose()
  }

  const confirmDelete = () => {
    if (!initial || !onDelete) return
    if (!window.confirm(`هل تريد حذف إذن «${initial.name}»؟`)) return
    onDelete(initial.id)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'تعديل الإذن' : 'تسجيل إذن جديد'}
      subtitle="سجل الأذونات مرجع مستقل، ويمكن ربط الإذن بفرد من الأفراد."
      size="wide"
      footer={
        <div className="modal__actions">
          {initial && onDelete ? (
            <button
              type="button"
              className="btn btn--danger-ghost"
              onClick={confirmDelete}
            >
              حذف الإذن
            </button>
          ) : (
            <span />
          )}
          <div className="modal__actions-group">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              إلغاء
            </button>
            <button type="button" className="btn btn--primary" onClick={submit}>
              {initial ? 'حفظ التعديلات' : 'تسجيل الإذن'}
            </button>
          </div>
        </div>
      }
    >
      <div className="form-grid">
        <FormField label="اسم الفرد" required error={errors.name}>
          <TextInput
            list="permit-employees-datalist"
            value={form.name}
            onChange={(event) => updateName(event.target.value)}
            placeholder="اكتب الاسم أو اختر من الأفراد"
            autoComplete="off"
          />
          <datalist id="permit-employees-datalist">
            {employees.map((employee) => (
              <option key={employee.id} value={employee.name} />
            ))}
          </datalist>
        </FormField>

        <FormField label="الخدمة / الموقع">
          <TextInput
            list="permit-services-datalist"
            value={form.service}
            onChange={(event) => update('service', event.target.value)}
            placeholder="خدمة الفرد"
            autoComplete="off"
          />
          <datalist id="permit-services-datalist">
            {settings.services.map((service) => (
              <option key={service} value={service} />
            ))}
          </datalist>
        </FormField>

        <FormField label="نوع الإذن" required error={errors.type}>
          <TextInput
            list="permit-form-types-datalist"
            value={form.type}
            onChange={(event) => updateType(event.target.value)}
            placeholder="مثال: إذن خدمات"
            autoComplete="off"
          />
          <datalist id="permit-form-types-datalist">
            {settings.permitTypes.map((type) => (
              <option key={type.name} value={type.name} />
            ))}
          </datalist>
        </FormField>

        <FormField label="تاريخ البداية" required error={errors.start}>
          <TextInput
            type="date"
            value={form.start}
            onChange={(event) => update('start', event.target.value)}
          />
        </FormField>

        <FormField
          label="المدة (يوم)"
          required
          error={errors.days}
          hint={durationDays ? `تاريخ العودة: ${formatShortDate(returnDate)}` : undefined}
        >
          <TextInput
            type="number"
            min={1}
            max={120}
            inputMode="numeric"
            value={form.days}
            onChange={(event) => update('days', event.target.value)}
          />
        </FormField>

        <FormField
          label="الحالة"
          hint="تُحسب تلقائيًا حسب تاريخ العودة؛ اختر «ملغي» لإيقاف الإذن."
        >
          <SelectInput
            value={form.status}
            onChange={(event) =>
              update('status', event.target.value as PermitStatus)
            }
          >
            <option value="نشط">نشط</option>
            <option value="منتهي">منتهي</option>
            <option value="ملغي">ملغي</option>
          </SelectInput>
        </FormField>

        <FormField label="ملاحظات" className="form-grid__full">
          <textarea
            className="input textarea"
            rows={2}
            value={form.note}
            onChange={(event) => update('note', event.target.value)}
            placeholder="ملاحظات اختيارية…"
          />
        </FormField>
      </div>

      <div className="link-box">
        <div className="link-box__text">
          <span className="link-box__label">المطابقة مع الأفراد</span>
          {linkedEmployee ? (
            <span className="link-box__value">
              مرتبط بـ {linkedEmployee.name} — {linkedEmployee.service || 'بدون خدمة'}
            </span>
          ) : (
            <span className="link-box__value link-box__value--muted">
              الاسم غير مطابق لأي فرد في القائمة. يمكن حفظ الإذن كمرجع فقط.
            </span>
          )}
        </div>
        <StatusBadge status={linkedEmployee ? 'present' : 'unscheduled'} label={linkedEmployee ? 'مطابق' : 'غير مطابق'} />
      </div>

      <div className="return-preview">
        <span className="return-preview__label">تاريخ العودة المحسوب</span>
        <strong className="return-preview__value">
          {formatShortDate(returnDate)}
        </strong>
        <span className="return-preview__hint">
          {durationDays} يومًا — يُحسب تلقائيًا من تاريخ البداية والمدة.
        </span>
      </div>
    </Modal>
  )
}
