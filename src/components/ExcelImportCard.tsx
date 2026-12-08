import { useMemo, useRef, useState } from 'react'
import { Icon } from './Icon'
import { Pill, SectionCard } from './ui'
import {
  fileToArrayBuffer,
  downloadImportTemplate,
  parseEmployeesWorkbook,
  previewImport,
} from '../lib/excelImport'
import type { ParsedWorkbook, WorkbookPreview } from '../lib/excelImport'
import { useAppData } from '../lib/store'
import type { EmployeeImportOptions } from '../lib/types'

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

export function ExcelImportCard() {
  const { data, applyEmployeeImport } = useAppData()
  const inputRef = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState<ParsedWorkbook | null>(null)
  const [preview, setPreview] = useState<WorkbookPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [options, setOptions] = useState<EmployeeImportOptions>({
    updateExisting: true,
    addNew: true,
    deleteMissing: false,
  })

  const existingNames = useMemo(
    () =>
      new Set(data.employees.map((employee) => normalizeName(employee.name))),
    [data.employees],
  )
  const existingIds = useMemo(
    () => new Set(data.employees.map((employee) => employee.id)),
    [data.employees],
  )

  const rebuildPreview = (
    nextParsed: ParsedWorkbook,
    nextOptions: EmployeeImportOptions,
  ) => {
    setParsed(nextParsed)
    setPreview(
      previewImport(data, nextParsed, nextOptions),
    )
  }

  const changeOptions = (patch: Partial<EmployeeImportOptions>) => {
    const next = { ...options, ...patch }
    setOptions(next)
    setNotice(null)
    if (parsed) rebuildPreview(parsed, next)
  }

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setFileName(file.name)
    setError(null)
    setNotice(null)
    setBusy(true)
    setParsed(null)
    setPreview(null)
    try {
      if (file.size > 15 * 1024 * 1024) {
        throw new Error('حجم الملف أكبر من 15 ميجابايت.')
      }
      const buffer = await fileToArrayBuffer(file)
      const result = parseEmployeesWorkbook(buffer)
      if (!result.rows.length) {
        setParsed(result)
        setError(result.warnings[0] ?? 'لم يتم العثور على بيانات صالحة في الملف.')
        return
      }
      rebuildPreview(result, options)
    } catch (caught) {
      setError(
        caught instanceof Error
          ? `تعذر قراءة الملف: ${caught.message}`
          : 'تعذر قراءة الملف. تأكد أنه ملف Excel بصيغة xlsx أو xls.',
      )
    } finally {
      setBusy(false)
    }
  }

  const apply = () => {
    if (!parsed || !preview) return
    const summary = applyEmployeeImport(parsed.rows, options)
    setNotice(
      `تم الاستيراد: ${summary.added} جديد · ${summary.updated} محدّث · ${summary.deleted} محذوف · ${summary.skipped} متجاوز.`,
    )
    setParsed(null)
    setPreview(null)
    setFileName('')
    if (inputRef.current) inputRef.current.value = ''
  }

  const summary = preview?.summary
  const changeCount = summary
    ? summary.added + summary.updated + summary.deleted
    : 0
  const previewRows = parsed?.rows.slice(0, 60) ?? []

  return (
    <SectionCard
      title="استيراد الأفراد من Excel"
      subtitle="ارفع ملف xlsx لتحديث الأسماء والخدمات والدورات بعد معاينة التغييرات"
      action={
        <Pill tone={parsed ? 'amber' : 'neutral'}>
          {parsed ? `${parsed.rows.length} صفًا جاهزًا` : 'xlsx / xls'}
        </Pill>
      }
    >
      <p className="settings-help">
        يبحث النظام عن صف عناوين يحتوي على «الاسم» خلال أول 12 صفًا، ثم يطابق
        الأفراد بالاسم أو بالمعرّف. الملف لا يمسّ الأذونات المسجلة أو أرشيف
        الكشوف؛ حذف الأفراد متاح فقط عند تفعيله صراحةً.
      </p>

      <div className="excel-import__actions">
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          hidden
          onChange={(event) => void handleFile(event.target.files?.[0])}
        />
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
        >
          <Icon name="upload" size={17} />
          {busy ? 'جارٍ قراءة الملف…' : 'اختيار ملف Excel'}
        </button>
        <button
          type="button"
          className="btn btn--outline"
          onClick={() => downloadImportTemplate(data)}
        >
          <Icon name="download" size={17} />
          تنزيل قالب Excel
        </button>
        {fileName && <span className="excel-import__file">{fileName}</span>}
      </div>

      {error && (
        <div className="inline-alert inline-alert--error">
          <Icon name="alert" size={17} />
          <span>{error}</span>
        </div>
      )}

      {parsed && (
        <div className="excel-import__options">
          <label className="check-row">
            <input
              type="checkbox"
              checked={options.addNew}
              onChange={(event) => changeOptions({ addNew: event.target.checked })}
            />
            <span>إضافة الأسماء الجديدة</span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={options.updateExisting}
              onChange={(event) =>
                changeOptions({ updateExisting: event.target.checked })
              }
            />
            <span>تحديث الموجودين</span>
          </label>
          <label className="check-row check-row--danger">
            <input
              type="checkbox"
              checked={options.deleteMissing}
              onChange={(event) =>
                changeOptions({ deleteMissing: event.target.checked })
              }
            />
            <span>حذف من ليس موجودًا في الملف</span>
          </label>
        </div>
      )}

      {summary && parsed && (
        <>
          <div className="excel-import__summary">
            <span>
              <strong>{parsed.rows.length}</strong> صفًا
            </span>
            <span className="tone-green">
              <strong>{summary.added}</strong> جديد
            </span>
            <span className="tone-blue">
              <strong>{summary.updated}</strong> محدّث
            </span>
            <span className="tone-rose">
              <strong>{summary.deleted}</strong> محذوف
            </span>
            <span>
              <strong>{summary.skipped}</strong> متجاوز
            </span>
          </div>

          {(parsed.warnings.length > 0 || summary.warnings.length > 0) && (
            <div className="inline-alert inline-alert--warning">
              <Icon name="alert" size={17} />
              <span>
                {[...parsed.warnings, ...summary.warnings].slice(0, 5).join(' · ')}
              </span>
            </div>
          )}

          <div className="table-wrap excel-import__preview">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>الاسم</th>
                  <th>الخدمة</th>
                  <th>الدفعة</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, index) => {
                  const isExisting =
                    (row.id && existingIds.has(row.id)) ||
                    existingNames.has(normalizeName(row.name))
                  return (
                    <tr key={`${row.name}-${index}`}>
                      <td>{index + 1}</td>
                      <td className="cell-name">{row.name}</td>
                      <td>{row.service || '—'}</td>
                      <td>
                        {row.batch === '1'
                          ? 'الأولى'
                          : row.batch === '2'
                            ? 'الثانية'
                            : row.batch === '3'
                              ? 'الثالثة'
                              : row.batch === ''
                                ? 'مساندة'
                                : '—'}
                      </td>
                      <td>
                        <Pill tone={isExisting ? 'blue' : 'green'}>
                          {isExisting ? 'موجود' : 'جديد'}
                        </Pill>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {parsed.rows.length > previewRows.length && (
            <p className="settings-note">
              تُعرض أول {previewRows.length} صفًا من أصل {parsed.rows.length}؛
              سيتم استيراد الملف كاملًا.
            </p>
          )}

          <div className="button-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={apply}
              disabled={!changeCount}
            >
              <Icon name="check" size={17} />
              تطبيق التغييرات ({changeCount})
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setParsed(null)
                setPreview(null)
                setError(null)
                setFileName('')
                if (inputRef.current) inputRef.current.value = ''
              }}
            >
              إلغاء
            </button>
          </div>
        </>
      )}

      {notice && (
        <div className="inline-alert inline-alert--success">
          <Icon name="check" size={17} />
          <span>{notice}</span>
        </div>
      )}
    </SectionCard>
  )
}
