import { useState } from 'react'
import { Icon } from './Icon'
import { FormField, Pill, SectionCard, TextInput } from './ui'
import { formatTimestamp } from '../lib/dates'
import {
  createBlankSheetWriteConfig,
  isSheetWriteConfigured,
  SHEET_WRITE_DAILY_TAB,
  SHEET_WRITE_SNAPSHOTS_TAB,
  validateSheetWriteConfig,
} from '../lib/sheetWrite'
import type {
  SheetWriteConfig,
  SheetWriteResult,
} from '../lib/sheetWrite'
import { useAppData } from '../lib/store'

interface WriteDraft {
  url: string
  token: string
  autoDaily: boolean
  autoSnapshot: boolean
}

function draftFromConfig(config: SheetWriteConfig): WriteDraft {
  return {
    url: config.url,
    token: config.token,
    autoDaily: config.autoDaily,
    autoSnapshot: config.autoSnapshot,
  }
}

function statusModeLabel(result: SheetWriteResult): string {
  if (result.mode === 'test') return 'اختبار الاتصال'
  if (result.mode === 'daily') return 'سجل الحضور اليومي'
  if (result.mode === 'snapshot') return 'الكشوف المعتمدة'
  return 'سجل الحضور والكشوف'
}

export function SheetWritebackCard() {
  const {
    sheetWriteConfig,
    sheetWriteStatus,
    saveSheetWriteConfig,
    clearSheetWriteConfig,
    testSheetWriteConnection,
  } = useAppData()
  const [draft, setDraft] = useState<WriteDraft>(() =>
    draftFromConfig(sheetWriteConfig),
  )
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)

  const configured = isSheetWriteConfigured(sheetWriteConfig)
  const autoEnabled =
    configured && (sheetWriteConfig.autoDaily || sheetWriteConfig.autoSnapshot)
  const draftError = validateSheetWriteConfig(draft)

  const updateDraft = (key: keyof WriteDraft, value: string | boolean) => {
    setDraft((previous) => ({ ...previous, [key]: value }))
    setMessage(null)
    setError(null)
  }

  const handleSave = () => {
    setMessage(null)
    setError(null)
    try {
      const next = saveSheetWriteConfig({
        url: draft.url,
        token: draft.token,
        autoDaily: draft.autoDaily,
        autoSnapshot: draft.autoSnapshot,
      })
      setDraft(draftFromConfig(next))
      setMessage(
        next.autoDaily || next.autoSnapshot
          ? 'تم حفظ إعدادات الكتابة على هذا الجهاز. ستتم الكتابة تلقائيًا بعد الاعتماد.'
          : 'تم حفظ إعدادات الكتابة. الكتابة التلقائية متوقفة — استخدم زر الإرسال اليدوي في حوار الاعتماد.',
      )
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'تعذر حفظ إعدادات الكتابة.',
      )
    }
  }

  const handleTest = async () => {
    setMessage(null)
    setError(null)
    if (draftError) {
      setError(draftError)
      return
    }
    setTesting(true)
    try {
      const result = await testSheetWriteConnection(draft)
      if (result.ok) {
        setMessage(
          'نجح الاختبار. اضغط «حفظ الإعدادات» لتثبيت الرابط والرمز على هذا الجهاز.',
        )
      }
    } finally {
      setTesting(false)
    }
  }
  const handleClear = () => {
    if (
      !window.confirm(
        'سيتم حذف رابط Web App والرمز من هذا الجهاز فقط. التبويبان والبيانات في Google Sheets لن يُحذفا. متابعة؟',
      )
    ) {
      return
    }
    clearSheetWriteConfig()
    setDraft(draftFromConfig(createBlankSheetWriteConfig()))
    setMessage('تم حذف إعدادات الكتابة من هذا الجهاز. لم تُحذف أي بيانات من الشيت.')
    setError(null)
  }

  return (
    <SectionCard
      title="الكتابة إلى Google Sheets"
      subtitle="إرسال الكشف المعتمد إلى تبويبين جديدين — دون المساس بشيت الأفراد"
      action={
        <Pill tone={autoEnabled ? 'green' : configured ? 'amber' : 'neutral'}>
          {autoEnabled ? 'تلقائي' : configured ? 'يدوي' : 'غير مفعّل'}
        </Pill>
      }
    >
      <p className="settings-help">
        الكتابة اختيارية وآمنة للتكرار: تُستبدل صفوف اليوم المعاد إرسالها بدل
        تكرارها. يفشل الإرسال بهدوء إن تعذر الوصول إلى Apps Script، ويبقى
        الاعتماد محفوظًا في التطبيق.
      </p>

      {configured ? (
        <div className="sheet-write-targets">
          <span>
            <Icon name="table" size={16} />
            {SHEET_WRITE_DAILY_TAB}
          </span>
          <span>
            <Icon name="archive" size={16} />
            {SHEET_WRITE_SNAPSHOTS_TAB}
          </span>
        </div>
      ) : null}

      <div className="form-grid form-grid--tight sheet-write-form">
        <FormField
          label="رابط Web App"
          hint="من Apps Script: النشر ← تطبيق ويب ← انسخ الرابط المنتهي بـ /exec. لا تستخدم رابط الجدول."
          className="form-grid__full"
        >
          <TextInput
            type="url"
            dir="ltr"
            value={draft.url}
            onChange={(event) => updateDraft('url', event.target.value)}
            placeholder="https://script.google.com/macros/s/…/exec"
            autoComplete="off"
            spellCheck={false}
            inputMode="url"
          />
        </FormField>

        <FormField
          label="رمز الكتابة (Token)"
          hint="يُحفظ على هذا الجهاز فقط، ولا يُرسل إلى Firestore ولا يدخل النسخة الاحتياطية JSON."
          className="form-grid__full"
        >
          <TextInput
            type="password"
            dir="ltr"
            value={draft.token}
            onChange={(event) => updateDraft('token', event.target.value)}
            placeholder="الصق WRITE_TOKEN من Script Properties"
            autoComplete="new-password"
            spellCheck={false}
          />
        </FormField>
      </div>

      <div className="sheet-write-switches">
        <label className="switch-row sheet-write-switch">
          <span>
            <span className="switch-row__title">سجل الحضور اليومي تلقائيًا</span>
            <span className="switch-row__hint">
              صف لكل فرد بعد اعتماد اليوم، مع الحالة والإجازة والاستثناء.
            </span>
          </span>
          <input
            type="checkbox"
            className="switch"
            checked={draft.autoDaily}
            onChange={(event) =>
              updateDraft('autoDaily', event.target.checked)
            }
          />
        </label>
        <label className="switch-row sheet-write-switch">
          <span>
            <span className="switch-row__title">الكشوف المعتمدة تلقائيًا</span>
            <span className="switch-row__hint">
              صف واحد لكل يوم مع الإجماليات والتغطية وملخص الخدمات والإجازات.
            </span>
          </span>
          <input
            type="checkbox"
            className="switch"
            checked={draft.autoSnapshot}
            onChange={(event) =>
              updateDraft('autoSnapshot', event.target.checked)
            }
          />
        </label>
      </div>

      {sheetWriteStatus ? (
        <div
          className={`inline-alert inline-alert--${
            sheetWriteStatus.ok
              ? 'success'
              : sheetWriteStatus.skipped
                ? 'info'
                : 'error'
          }`}
        >
          <Icon
            name={
              sheetWriteStatus.ok
                ? 'check'
                : sheetWriteStatus.skipped
                  ? 'clock'
                  : 'alert'
            }
            size={17}
          />
          <span>
            <strong>آخر نتيجة — {statusModeLabel(sheetWriteStatus)}:</strong>{' '}
            {sheetWriteStatus.message}{' '}
            <small className="sheet-write-status-time">
              {formatTimestamp(sheetWriteStatus.at)}
            </small>
          </span>
        </div>
      ) : null}

      {error ? (
        <div className="inline-alert inline-alert--error">
          <Icon name="alert" size={17} />
          <span>{error}</span>
        </div>
      ) : null}
      {message ? (
        <div className="inline-alert inline-alert--success">
          <Icon name="check" size={17} />
          <span>{message}</span>
        </div>
      ) : null}

      <div className="button-row">
        <button
          type="button"
          className="btn btn--primary"
          onClick={handleSave}
          disabled={Boolean(draftError) || testing}
        >
          <Icon name="check" size={17} />
          حفظ الإعدادات
        </button>
        <button
          type="button"
          className="btn btn--outline"
          onClick={() => void handleTest()}
          disabled={Boolean(draftError) || testing}
        >
          <Icon
            name="refresh"
            size={17}
            className={testing ? 'icon-spin' : undefined}
          />
          {testing ? 'جارٍ اختبار الاتصال…' : 'اختبار الاتصال'}
        </button>
        {configured ? (
          <button
            type="button"
            className="btn btn--danger-ghost"
            onClick={handleClear}
            disabled={testing}
          >
            <Icon name="trash" size={17} />
            حذف من هذا الجهاز
          </button>
        ) : null}
      </div>

      {draftError && (draft.url || draft.token) ? (
        <p className="inline-message inline-message--error">{draftError}</p>
      ) : null}

      <details className="sheet-write-setup">
        <summary>
          <Icon name="lock" size={16} />
          تجهيز Apps Script ونشره — مرة واحدة
        </summary>
        <ol>
          <li>
            افتح الجدول المشترك ← <strong>الإضافات</strong> ←{' '}
            <strong>Apps Script</strong>، ثم الصق محتوى{' '}
            <code>apps-script/Code.gs</code> من المشروع واحفظ.
          </li>
          <li>
            من محرر Apps Script شغّل <code>setupWriteback</code> مرة واحدة،
            وانسخ <code>WRITE_TOKEN</code> الظاهر في سجل التنفيذ.
          </li>
          <li>
            انشر: <strong>Deploy</strong> ← <strong>New deployment</strong> ←
            <strong>Web app</strong>. اختر «Execute as: Me» و«Who has access:
            Anyone»، ثم انسخ رابط <code>/exec</code>.
          </li>
          <li>
            الصق الرابط والرمز هنا، اضغط <strong>اختبار الاتصال</strong>، ثم
            احفظ. سيُنشئ الاختبار التبويبين تلقائيًا إن لم يكونا موجودين.
          </li>
        </ol>
        <p>
          بعد أي تعديل على كود Apps Script أنشئ إصدار نشر جديدًا. الرمز
          والرابط يخصان هذا الجهاز فقط؛ لتفعيله على جهاز آخر أدخلهما مرة أخرى.
        </p>
      </details>

      <p className="settings-note">
        <strong>ما لن يتغيّر:</strong> تبويب «الأفراد» والنسخة السحابية
        والنسخة الاحتياطية JSON. الكتابة تذهب فقط إلى «
        {SHEET_WRITE_DAILY_TAB}» و«{SHEET_WRITE_SNAPSHOTS_TAB}». رمز الكتابة
        هو السر الوحيد؛ لا تشاركه، ويمكن تدويره من{' '}
        <code>rotateWritebackToken</code> في Apps Script.
      </p>
    </SectionCard>
  )
}
