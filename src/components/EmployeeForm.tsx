import { useEffect, useState } from 'react'
import { addDays, diffDays, todayISO } from '../lib/dates'
import { isUnassignedService } from '../lib/calc'
import { makeId } from '../lib/seed'
import type { AppSettings, BatchId, Employee, StartState } from '../lib/types'
import {
  FormField,
  Modal,
  SelectInput,
  TextInput,
} from './ui'

interface EmployeeFormProps {
  open: boolean
  initial: Employee | null
  settings: AppSettings
  onClose: () => void
  onSave: (employee: Employee) => void
  onDelete?: (id: string) => void
}

interface FormState {
  name: string
  service: string
  unassigned: boolean
  batch: BatchId
  cycleStart: string
  startState: StartState
  workDays: string
  leaveDays: string
  type: string
  notes: string
  manualPermit: boolean
  permitType: string
  permitStart: string
  permitEnd: string
}

function initialState(
  employee: Employee | null,
  settings: AppSettings,
): FormState {
  if (!employee) {
    return {
      name: '',
      service: '',
      unassigned: false,
      batch: '',
      cycleStart: todayISO(),
      startState: 'عمل',
      workDays: String(settings.defaults.workDays),
      leaveDays: String(settings.defaults.leaveDays),
      type: '',
      notes: '',
      manualPermit: false,
      permitType: '',
      permitStart: todayISO(),
      permitEnd: addDays(todayISO(), 14),
    }
  }
  return {
    name: employee.name,
    service: isUnassignedService(employee.service) ? '' : employee.service,
    unassigned: isUnassignedService(employee.service),
    batch: employee.batch,
    cycleStart: employee.cycleStart ?? todayISO(),
    startState: employee.startState,
    workDays: String(employee.workDays),
    leaveDays: String(employee.leaveDays),
    type: employee.type,
    notes: employee.notes,
    manualPermit: Boolean(
      employee.permitType && employee.permitStart && employee.permitEnd,
    ),
    permitType: employee.permitType,
    permitStart: employee.permitStart ?? todayISO(),
    permitEnd: employee.permitEnd ?? addDays(todayISO(), 14),
  }
}

export function EmployeeForm({
  open,
  initial,
  settings,
  onClose,
  onSave,
  onDelete,
}: EmployeeFormProps) {
  const [form, setForm] = useState<FormState>(() =>
    initialState(initial, settings),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (open) {
      setForm(initialState(initial, settings))
      setErrors({})
    }
  }, [open, initial, settings])

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }))
    setErrors((previous) => {
      if (!previous[key]) return previous
      const next = { ...previous }
      delete next[key]
      return next
    })
  }

  const validate = (): Record<string, string> => {
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = 'اسم الفرد مطلوب.'
    if (!form.unassigned && !form.service.trim()) {
      next.service = 'اختر الخدمة أو حدّد «تحت التوزيع».'
    }
    if (!form.batch) {
      if (!form.cycleStart) next.cycleStart = 'تاريخ بداية الدورة مطلوب.'
      if (!Number.isFinite(Number(form.workDays)) || Number(form.workDays) < 0) {
        next.workDays = 'أدخل عدد أيام عمل صحيحًا.'
      }
      if (!Number.isFinite(Number(form.leaveDays)) || Number(form.leaveDays) < 0) {
        next.leaveDays = 'أدخل عدد أيام إجازة صحيحًا.'
      }
      if (Number(form.workDays) + Number(form.leaveDays) <= 0) {
        next.workDays = 'مجموع أيام العمل والإجازة يجب أن يكون أكبر من صفر.'
      }
    }
    if (form.manualPermit) {
      if (!form.permitType.trim()) next.permitType = 'نوع الإذن مطلوب.'
      if (!form.permitStart) next.permitStart = 'تاريخ بداية الإذن مطلوب.'
      if (!form.permitEnd) next.permitEnd = 'تاريخ نهاية الإذن مطلوب.'
      if (
        form.permitStart &&
        form.permitEnd &&
        form.permitEnd <= form.permitStart
      ) {
        next.permitEnd = 'تاريخ نهاية الإذن يجب أن يكون بعد بدايته.'
      }
    }
    return next
  }

  const submit = () => {
    const nextErrors = validate()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    const employee: Employee = {
      id: initial?.id ?? makeId('emp'),
      order: initial?.order ?? 0,
      name: form.name.trim(),
      service: form.unassigned ? '' : form.service.trim(),
      batch: form.batch,
      cycleStart: form.cycleStart || null,
      startState: form.startState,
      workDays: Number(form.workDays) || 0,
      leaveDays: Number(form.leaveDays) || 0,
      type: form.type.trim(),
      notes: form.notes.trim(),
      permitType: form.manualPermit ? form.permitType.trim() : '',
      permitStart: form.manualPermit ? form.permitStart : null,
      permitEnd: form.manualPermit ? form.permitEnd : null,
      annualLeaveDays: initial?.annualLeaveDays ?? null,
      leaveCarryover: initial?.leaveCarryover ?? 0,
      createdAt: initial?.createdAt,
      updatedAt: initial?.updatedAt,
    }
    onSave(employee)
    onClose()
  }

  const confirmDelete = () => {
    if (!initial || !onDelete) return
    const confirmed = window.confirm(
      `هل تريد حذف «${initial.name}»؟ لا يمكن التراجع عن هذه الخطوة.`,
    )
    if (!confirmed) return
    onDelete(initial.id)
    onClose()
  }

  const permitDays =
    form.permitStart && form.permitEnd && form.permitEnd > form.permitStart
      ? diffDays(form.permitEnd, form.permitStart)
      : 0

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'تعديل بيانات الفرد' : 'إضافة فرد جديد'}
      subtitle={
        initial
          ? 'عدّل الدورة أو الإذن اليدوي، وستتحدث كل الشاشات تلقائيًا.'
          : 'أضف الفرد إلى الخدمة والدفعة المناسبة.'
      }
      size="wide"
      footer={
        <div className="modal__actions">
          {initial && onDelete ? (
            <button type="button" className="btn btn--danger-ghost" onClick={confirmDelete}>
              حذف الفرد
            </button>
          ) : (
            <span />
          )}
          <div className="modal__actions-group">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              إلغاء
            </button>
            <button type="button" className="btn btn--primary" onClick={submit}>
              {initial ? 'حفظ التعديلات' : 'إضافة الفرد'}
            </button>
          </div>
        </div>
      }
    >
      <div className="form-grid">
        <FormField label="اسم الفرد" required error={errors.name} className="form-grid__full">
          <TextInput
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="مثال: محمد أحمد علي"
            autoComplete="off"
          />
        </FormField>

        <FormField
          label="الخدمة / الموقع"
          required={!form.unassigned}
          error={errors.service}
        >
          <TextInput
            list="services-datalist"
            value={form.service}
            onChange={(event) => update('service', event.target.value)}
            placeholder={
              form.unassigned ? 'لم تُسند خدمة بعد' : 'اختر أو اكتب خدمة جديدة'
            }
            autoComplete="off"
            disabled={form.unassigned}
          />
          <datalist id="services-datalist">
            {settings.services.map((service) => (
              <option key={service} value={service} />
            ))}
          </datalist>
          <div className="switch-row switch-row--compact">
            <span>
              <span className="switch-row__title">تحت التوزيع</span>
              <span className="switch-row__hint">
                فرد لم يُسند إلى خدمة أو موقع بعد.
              </span>
            </span>
            <input
              type="checkbox"
              className="switch"
              checked={form.unassigned}
              aria-label="تحت التوزيع"
              onChange={(event) => {
                update('unassigned', event.target.checked)
                if (event.target.checked) update('service', '')
              }}
            />
          </div>
        </FormField>

        <FormField label="الدفعة" hint="اتركها «بدون دفعة» للخدمات المساندة.">
          <SelectInput
            value={form.batch}
            onChange={(event) => update('batch', event.target.value as BatchId)}
          >
            <option value="">بدون دفعة (خدمات مساندة)</option>
            <option value="1">الدفعة الأولى</option>
            <option value="2">الدفعة الثانية</option>
            <option value="3">الدفعة الثالثة</option>
          </SelectInput>
        </FormField>

        {!form.batch && (
          <>
            <FormField label="بداية دورة الفرد" required error={errors.cycleStart}>
              <TextInput
                type="date"
                value={form.cycleStart}
                onChange={(event) => update('cycleStart', event.target.value)}
              />
            </FormField>
            <FormField label="حالة البداية">
              <SelectInput
                value={form.startState}
                onChange={(event) =>
                  update('startState', event.target.value as StartState)
                }
              >
                <option value="عمل">عمل</option>
                <option value="إجازة">إجازة</option>
              </SelectInput>
            </FormField>
            <FormField label="مدة العمل (يوم)" required error={errors.workDays}>
              <TextInput
                type="number"
                min={0}
                max={90}
                value={form.workDays}
                onChange={(event) => update('workDays', event.target.value)}
                inputMode="numeric"
              />
            </FormField>
            <FormField label="مدة الإجازة (يوم)" required error={errors.leaveDays}>
              <TextInput
                type="number"
                min={0}
                max={90}
                value={form.leaveDays}
                onChange={(event) => update('leaveDays', event.target.value)}
                inputMode="numeric"
              />
            </FormField>
          </>
        )}

        {form.batch && (
          <div className="form-note form-grid__full">
            <strong>دورة الدفعة تُحسب تلقائيًا</strong>
            <span>
              {settings.batches.workDays} يوم عمل ثم {settings.batches.leaveDays} يوم
              إجازة، بدءًا من {settings.batches.start}. يمكن تعديل إعدادات الدفعات من
              صفحة الإعدادات.
            </span>
          </div>
        )}

        <FormField label="نوع الإذن / الإجازة" hint="مثال: إذن خدمات أو إجازة دورية.">
          <TextInput
            list="employee-type-datalist"
            value={form.type}
            onChange={(event) => update('type', event.target.value)}
            placeholder="نوع الإذن"
            autoComplete="off"
          />
          <datalist id="employee-type-datalist">
            {settings.permitTypes.map((type) => (
              <option key={type.name} value={type.name} />
            ))}
          </datalist>
        </FormField>

        <FormField label="ملاحظات" className="form-grid__full">
          <textarea
            className="input textarea"
            value={form.notes}
            onChange={(event) => update('notes', event.target.value)}
            rows={2}
            placeholder="ملاحظات اختيارية…"
          />
        </FormField>
      </div>

      <div className={`permit-box ${form.manualPermit ? 'is-open' : ''}`}>
        <label className="switch-row">
          <span>
            <span className="switch-row__title">إذن يدوي (له أولوية على الدورة)</span>
            <span className="switch-row__hint">
              استخدمه لإجازة أو مأمورية خارج دورة الفرد.
            </span>
          </span>
          <input
            type="checkbox"
            className="switch"
            checked={form.manualPermit}
            onChange={(event) => update('manualPermit', event.target.checked)}
          />
        </label>

        {form.manualPermit && (
          <div className="form-grid form-grid--tight">
            <FormField label="نوع الإذن" required error={errors.permitType}>
              <TextInput
                list="permit-types-datalist"
                value={form.permitType}
                onChange={(event) => update('permitType', event.target.value)}
                placeholder="مثال: إذن مأمورية"
                autoComplete="off"
              />
            </FormField>
            <FormField label="من تاريخ" required error={errors.permitStart}>
              <TextInput
                type="date"
                value={form.permitStart}
                onChange={(event) => update('permitStart', event.target.value)}
              />
            </FormField>
            <FormField
              label="إلى تاريخ"
              required
              error={errors.permitEnd}
              hint={permitDays ? `المدة: ${permitDays} يومًا` : undefined}
            >
              <TextInput
                type="date"
                value={form.permitEnd}
                onChange={(event) => update('permitEnd', event.target.value)}
              />
            </FormField>
          </div>
        )}
      </div>
    </Modal>
  )
}
