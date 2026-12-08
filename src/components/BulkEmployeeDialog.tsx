import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { isUnassignedService } from '../lib/calc'
import type {
  AppSettings,
  BatchId,
  BulkEmployeePatch,
  BulkOperationResult,
  Employee,
} from '../lib/types'
import { Modal, SelectInput, TextInput } from './ui'

type NotesMode = 'keep' | 'replace' | 'append' | 'clear'

interface BulkEmployeeDialogProps {
  open: boolean
  employees: Employee[]
  settings: AppSettings
  onClose: () => void
  onApply: (patch: BulkEmployeePatch) => BulkOperationResult
  onApplied: (result: BulkOperationResult) => void
}

function FieldBlock({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className="field bulk-field">
      <span className="field__label">{label}</span>
      {children}
      {hint && <span className="field__hint">{hint}</span>}
    </div>
  )
}

export function BulkEmployeeDialog({
  open,
  employees,
  settings,
  onClose,
  onApply,
  onApplied,
}: BulkEmployeeDialogProps) {
  const [serviceMode, setServiceMode] = useState<'keep' | 'set'>('keep')
  const [service, setService] = useState('')
  const [batchMode, setBatchMode] = useState<'keep' | 'set'>('keep')
  const [batch, setBatch] = useState<BatchId>('')
  const [typeMode, setTypeMode] = useState<'keep' | 'set'>('keep')
  const [type, setType] = useState('')
  const [notesMode, setNotesMode] = useState<NotesMode>('keep')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setServiceMode('keep')
    setService('')
    setBatchMode('keep')
    setBatch('')
    setTypeMode('keep')
    setType('')
    setNotesMode('keep')
    setNotes('')
    setError('')
  }, [open])

  const changes = useMemo(() => {
    const list: string[] = []
    if (serviceMode === 'set') {
      list.push(
        service.trim()
          ? `الخدمة ← ${service.trim()}`
          : 'الخدمة ← تحت التوزيع',
      )
    }
    if (batchMode === 'set') {
      list.push(
        batch
          ? `الدفعة ← ${batch === '1' ? 'الأولى' : batch === '2' ? 'الثانية' : 'الثالثة'}`
          : 'الدفعة ← الخدمات المساندة',
      )
    }
    if (typeMode === 'set') {
      list.push(type.trim() ? `النوع ← ${type.trim()}` : 'مسح النوع')
    }
    if (notesMode === 'replace') {
      const value = notes.trim()
      list.push(
        value
          ? `استبدال الملاحظات بـ «${value.slice(0, 60)}${value.length > 60 ? '…' : ''}»`
          : 'مسح الملاحظات',
      )
    }
    if (notesMode === 'append') {
      const value = notes.trim()
      list.push(
        value
          ? `إضافة إلى الملاحظات: «${value.slice(0, 60)}${value.length > 60 ? '…' : ''}»`
          : 'إضافة إلى الملاحظات',
      )
    }
    if (notesMode === 'clear') list.push('مسح الملاحظات')
    return list
  }, [serviceMode, service, batchMode, batch, typeMode, type, notesMode, notes])

  const submit = () => {
    const patch: BulkEmployeePatch = {}
    if (serviceMode === 'set') patch.service = service.trim()
    if (batchMode === 'set') patch.batch = batch
    if (typeMode === 'set') patch.type = type.trim()
    if (notesMode !== 'keep') {
      patch.notes =
        notesMode === 'clear'
          ? { mode: 'clear' }
          : { mode: notesMode, value: notes }
    }

    if (!Object.keys(patch).length) {
      setError('اختر حقلًا واحدًا على الأقل لتعديله.')
      return
    }
    if (notesMode === 'append' && !notes.trim()) {
      setError('اكتب الملاحظة التي تريد إضافتها.')
      return
    }

    const result = onApply(patch)
    if (!result.ok) {
      setError(result.message ?? 'تعذر تنفيذ التعديل الجماعي.')
      return
    }
    setError('')
    onClose()
    onApplied(result)
  }

  const unassignedCount = employees.filter((employee) =>
    isUnassignedService(employee.service),
  ).length

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="تعديل جماعي للأفراد"
      subtitle="عدّل حقولًا مختارة فقط. لن تتغير بقية بيانات الفرد، وتستطيع التراجع عن العملية كاملة من سجل التعديلات."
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
              disabled={!changes.length}
            >
              تطبيق على {employees.length}
            </button>
          </div>
        </div>
      }
    >
      <div className="bulk-dialog">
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
          {unassignedCount > 0 && serviceMode === 'keep' && (
            <span className="bulk-preview__hint">
              بينهم {unassignedCount} تحت التوزيع.
            </span>
          )}
        </div>

        {error && (
          <div className="inline-alert inline-alert--error" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="bulk-fields">
          <FieldBlock
            label="الخدمة / الموقع"
            hint="اترك القيمة فارغة لإرجاع الأفراد إلى «تحت التوزيع»."
          >
            <label className="bulk-check">
              <input
                type="checkbox"
                checked={serviceMode === 'set'}
                onChange={(event) =>
                  setServiceMode(event.target.checked ? 'set' : 'keep')
                }
              />
              <span>تعديل الخدمة</span>
            </label>
            {serviceMode === 'set' && (
              <>
                <TextInput
                  list="bulk-services"
                  value={service}
                  onChange={(event) => setService(event.target.value)}
                  placeholder="اكتب أو اختر الخدمة"
                  autoComplete="off"
                />
                <datalist id="bulk-services">
                  {settings.services.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </>
            )}
          </FieldBlock>

          <FieldBlock label="الدفعة">
            <label className="bulk-check">
              <input
                type="checkbox"
                checked={batchMode === 'set'}
                onChange={(event) =>
                  setBatchMode(event.target.checked ? 'set' : 'keep')
                }
              />
              <span>تعديل الدفعة</span>
            </label>
            {batchMode === 'set' && (
              <SelectInput
                value={batch}
                onChange={(event) =>
                  setBatch(event.target.value as BatchId)
                }
              >
                <option value="1">الدفعة الأولى</option>
                <option value="2">الدفعة الثانية</option>
                <option value="3">الدفعة الثالثة</option>
                <option value="">الخدمات المساندة</option>
              </SelectInput>
            )}
          </FieldBlock>

          <FieldBlock
            label="نوع الإذن / الإجازة"
            hint="اتركه فارغًا لمسح النوع من جميع المحددين."
          >
            <label className="bulk-check">
              <input
                type="checkbox"
                checked={typeMode === 'set'}
                onChange={(event) =>
                  setTypeMode(event.target.checked ? 'set' : 'keep')
                }
              />
              <span>تعديل النوع</span>
            </label>
            {typeMode === 'set' && (
              <>
                <TextInput
                  list="bulk-types"
                  value={type}
                  onChange={(event) => setType(event.target.value)}
                  placeholder="نوع الإذن"
                  autoComplete="off"
                />
                <datalist id="bulk-types">
                  {settings.permitTypes.map((item) => (
                    <option key={item.name} value={item.name} />
                  ))}
                </datalist>
              </>
            )}
          </FieldBlock>

          <FieldBlock label="الملاحظات">
            <SelectInput
              value={notesMode}
              onChange={(event) =>
                setNotesMode(event.target.value as NotesMode)
              }
            >
              <option value="keep">بدون تغيير</option>
              <option value="replace">استبدال الملاحظات</option>
              <option value="append">إضافة إلى الملاحظات</option>
              <option value="clear">مسح الملاحظات</option>
            </SelectInput>
            {(notesMode === 'replace' || notesMode === 'append') && (
              <textarea
                className="input textarea"
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={
                  notesMode === 'append'
                    ? 'الملاحظة التي ستُضاف بعد الموجودة…'
                    : 'الملاحظات الجديدة…'
                }
              />
            )}
          </FieldBlock>
        </div>

        <div className="bulk-dialog__summary">
          <strong>ملخص التعديل</strong>
          <p>{changes.length ? changes.join(' · ') : 'لم تحدد أي تغيير بعد.'}</p>
          <span>
            سيُسجّل إجراء واحد في سجل التعديلات، ويمكن التراجع عنه بالكامل.
          </span>
        </div>
      </div>
    </Modal>
  )
}
