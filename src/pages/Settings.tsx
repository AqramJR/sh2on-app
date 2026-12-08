import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { ExcelImportCard } from '../components/ExcelImportCard'
import { SheetWritebackCard } from '../components/SheetWritebackCard'
import {
  FormField,
  Pill,
  SectionCard,
  Segmented,
  TextInput,
} from '../components/ui'
import { formatTimestamp, todayISO } from '../lib/dates'
import {
  exportBackup,
  exportEmployeesCSV,
  exportPermitsCSV,
} from '../lib/export'
import {
  GOOGLE_SHEET_CONFIGURED,
  GOOGLE_SHEET_URL,
  SHEET_LAST_SYNC_KEY,
} from '../lib/sheet'
import { useInstallPrompt } from '../lib/install'
import { useAppData } from '../lib/store'
import { useTheme } from '../lib/theme'
import type { AppSettings, NumeralsStyle } from '../lib/types'
import { UNASSIGNED_SERVICE } from '../lib/types'

interface SettingsDraft {
  orgName: string
  batchStart: string
  batchWork: string
  batchLeave: string
  batchOffset: string
  batchCount: string
  defaultWork: string
  defaultLeave: string
  lookahead: string
}

function draftFromSettings(settings: AppSettings): SettingsDraft {
  return {
    orgName: settings.orgName,
    batchStart: settings.batches.start,
    batchWork: String(settings.batches.workDays),
    batchLeave: String(settings.batches.leaveDays),
    batchOffset: String(settings.batches.offset),
    batchCount: String(settings.batches.count),
    defaultWork: String(settings.defaults.workDays),
    defaultLeave: String(settings.defaults.leaveDays),
    lookahead: String(settings.defaults.lookaheadDays),
  }
}

function numberOf(value: string, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.round(parsed) : fallback
}

function coverageDraft(
  settings: AppSettings,
): Record<string, string> {
  const draft: Record<string, string> = {}
  settings.services.forEach((service) => {
    draft[service] = String(settings.coverage.minimums[service] ?? 1)
  })
  return draft
}

export function SettingsPage({
  navigate,
}: {
  navigate: (to: string) => void
}) {
  const {
    data,
    user,
    firebaseConfig,
    firebaseError,
    syncStatus,
    syncError,
    lastSavedAt,
    cloudReady,
    updateSettings,
    syncFromSheet,
    replaceData,
    resetToSeed,
    signOutUser,
    connectFirebase,
    disconnectFirebase,
    retryCloud,
  } = useAppData()
  const { mode: themeMode, resolved: resolvedTheme, setMode: setThemeMode } =
    useTheme()
  const { canInstall, installed, platform, busy, install } = useInstallPrompt()

  const [draft, setDraft] = useState<SettingsDraft>(() =>
    draftFromSettings(data.settings),
  )
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null)
  const [settingsError, setSettingsError] = useState<string | null>(null)

  const [newService, setNewService] = useState('')
  const [serviceMessage, setServiceMessage] = useState<string | null>(null)
  const [serviceError, setServiceError] = useState<string | null>(null)

  const [newTypeName, setNewTypeName] = useState('')
  const [newTypeDays, setNewTypeDays] = useState('14')
  const [typeDaysDraft, setTypeDaysDraft] = useState<Record<string, string>>(
    () =>
      Object.fromEntries(
        data.settings.permitTypes.map((type) => [type.name, String(type.days)]),
      ),
  )
  const [typeMessage, setTypeMessage] = useState<string | null>(null)
  const [typeError, setTypeError] = useState<string | null>(null)
  const skipTypeSaveRef = useRef<string | null>(null)

  const [coverageEnabled, setCoverageEnabled] = useState(
    data.settings.coverage.enabled,
  )
  const [coverageMinimums, setCoverageMinimums] = useState<Record<string, string>>(
    () => coverageDraft(data.settings),
  )
  const [coverageMessage, setCoverageMessage] = useState<string | null>(null)

  const [configText, setConfigText] = useState('')
  const [configError, setConfigError] = useState<string | null>(null)
  const [showConfigForm, setShowConfigForm] = useState(!firebaseConfig)

  const [dataMessage, setDataMessage] = useState<string | null>(null)
  const [dataError, setDataError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [sheetCopied, setSheetCopied] = useState(false)
  const [sheetSyncing, setSheetSyncing] = useState(false)
  const [sheetSyncMessage, setSheetSyncMessage] = useState<string | null>(null)
  const [sheetSyncError, setSheetSyncError] = useState<string | null>(null)
  const [lastSheetSync, setLastSheetSync] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SHEET_LAST_SYNC_KEY)
    } catch {
      return null
    }
  })

  useEffect(() => {
    setDraft(draftFromSettings(data.settings))
  }, [data.settings])

  useEffect(() => {
    setCoverageEnabled(data.settings.coverage.enabled)
    setCoverageMinimums(coverageDraft(data.settings))
  }, [data.settings])

  useEffect(() => {
    setTypeDaysDraft(
      Object.fromEntries(
        data.settings.permitTypes.map((type) => [type.name, String(type.days)]),
      ),
    )
  }, [data.settings.permitTypes])

  const saveCoverage = () => {
    const minimums: Record<string, number> = {}
    data.settings.services.forEach((service) => {
      const parsed = Number(coverageMinimums[service])
      minimums[service] = Number.isFinite(parsed)
        ? Math.max(0, Math.min(999, Math.round(parsed)))
        : 1
    })
    updateSettings({
      ...data.settings,
      coverage: { enabled: coverageEnabled, minimums },
    })
    setCoverageMessage(
      coverageEnabled
        ? 'تم حفظ حدود التغطية — ستظهر التنبيهات في اللوحة والكشف والتقويم.'
        : 'تم حفظ الإعدادات — تنبيهات التغطية متوقفة حاليًا.',
    )
  }

  const serviceUsage = useMemo(() => {
    const map = new Map<string, number>()
    data.employees.forEach((employee) => {
      map.set(employee.service, (map.get(employee.service) ?? 0) + 1)
    })
    return map
  }, [data.employees])

  const typeUsage = useMemo(() => {
    const map = new Map<string, number>()
    data.employees.forEach((employee) => {
      if (employee.type) map.set(employee.type, (map.get(employee.type) ?? 0) + 1)
    })
    data.permits.forEach((permit) => {
      if (permit.type) map.set(permit.type, (map.get(permit.type) ?? 0) + 1)
    })
    return map
  }, [data.employees, data.permits])

  const updateDraft = (key: keyof SettingsDraft, value: string) => {
    setDraft((previous) => ({ ...previous, [key]: value }))
    setSettingsMessage(null)
    setSettingsError(null)
  }

  const saveSettings = () => {
    setSettingsError(null)
    setSettingsMessage(null)
    const batchWork = numberOf(draft.batchWork, 0)
    const batchLeave = numberOf(draft.batchLeave, 0)
    const offset = numberOf(draft.batchOffset, 0)
    const count = numberOf(draft.batchCount, 0)
    const defaultWork = numberOf(draft.defaultWork, 0)
    const defaultLeave = numberOf(draft.defaultLeave, 0)
    const lookahead = numberOf(draft.lookahead, 0)

    if (!draft.orgName.trim()) {
      setSettingsError('اسم الجهة مطلوب.')
      return
    }
    if (!draft.batchStart) {
      setSettingsError('تاريخ بداية دورة الدفعات مطلوب.')
      return
    }
    if (batchWork <= 0 || batchLeave <= 0) {
      setSettingsError('مدة العمل والإجازة في دورة الدفعة يجب أن تكون أكبر من صفر.')
      return
    }
    if (offset <= 0) {
      setSettingsError('الفارق بين بدايات الدفعات يجب أن يكون أكبر من صفر.')
      return
    }
    if (count < 1 || count > 10) {
      setSettingsError('عدد الدفعات يجب أن يكون بين 1 و10.')
      return
    }
    if (defaultWork <= 0 || defaultLeave <= 0) {
      setSettingsError('مدة العمل والإجازة الافتراضية يجب أن تكون أكبر من صفر.')
      return
    }
    if (lookahead < 1 || lookahead > 30) {
      setSettingsError('عدد أيام النظرة القادمة يجب أن يكون بين 1 و30.')
      return
    }

    updateSettings({
      ...data.settings,
      orgName: draft.orgName.trim(),
      batches: {
        start: draft.batchStart,
        workDays: batchWork,
        leaveDays: batchLeave,
        offset,
        count,
      },
      defaults: {
        workDays: defaultWork,
        leaveDays: defaultLeave,
        lookaheadDays: lookahead,
      },
    })
    setSettingsMessage('تم حفظ الإعدادات وتحديث الحسابات.')
  }

  const addService = () => {
    setServiceMessage(null)
    setServiceError(null)
    const name = newService.trim()
    if (!name) {
      setServiceError('اكتب اسم الخدمة أولًا.')
      return
    }
    if (name === UNASSIGNED_SERVICE) {
      setServiceError('«تحت التوزيع» ليست خدمة — استخدم خيار تحت التوزيع في بيانات الفرد.')
      return
    }
    if (data.settings.services.includes(name)) {
      setServiceError('هذه الخدمة موجودة بالفعل.')
      return
    }
    updateSettings({
      ...data.settings,
      services: [...data.settings.services, name],
    })
    setNewService('')
    setServiceMessage('تمت إضافة الخدمة.')
  }

  const removeService = (name: string) => {
    setServiceMessage(null)
    setServiceError(null)
    const usage = serviceUsage.get(name) ?? 0
    if (usage > 0) {
      setServiceError(
        `لا يمكن حذف «${name}» لأنها مستخدمة مع ${usage} فردًا. غيّر خدمتهم أولًا.`,
      )
      return
    }
    const confirmed = window.confirm(`هل تريد حذف خدمة «${name}» من القوائم؟`)
    if (!confirmed) return
    updateSettings({
      ...data.settings,
      services: data.settings.services.filter((service) => service !== name),
    })
    setServiceMessage('تم حذف الخدمة من القوائم.')
  }

  const addPermitType = () => {
    setTypeMessage(null)
    setTypeError(null)
    const name = newTypeName.trim()
    const days = numberOf(newTypeDays, 0)
    if (!name) {
      setTypeError('اكتب اسم نوع الإذن.')
      return
    }
    if (data.settings.permitTypes.some((type) => type.name === name)) {
      setTypeError('نوع الإذن موجود بالفعل.')
      return
    }
    if (days < 0 || days > 120) {
      setTypeError('المدة يجب أن تكون بين 0 و120 يومًا.')
      return
    }
    updateSettings({
      ...data.settings,
      permitTypes: [
        ...data.settings.permitTypes,
        { name, days, deductsLeave: days > 0 && !/مأمورية|يومي/.test(name) },
      ],
    })
    setNewTypeName('')
    setNewTypeDays('14')
    setTypeMessage('تمت إضافة نوع الإذن.')
  }

  const savePermitTypeDays = (name: string) => {
    if (skipTypeSaveRef.current === name) {
      skipTypeSaveRef.current = null
      return
    }
    setTypeMessage(null)
    setTypeError(null)
    const current = data.settings.permitTypes.find((type) => type.name === name)
    if (!current) return
    const raw = (typeDaysDraft[name] ?? '').trim()
    const days = numberOf(raw, -1)
    if (!raw || days < 0 || days > 120) {
      setTypeError(`مدة «${name}» يجب أن تكون بين 0 و120 يومًا.`)
      setTypeDaysDraft((previous) => ({
        ...previous,
        [name]: String(current.days),
      }))
      return
    }
    if (days === current.days) return
    updateSettings({
      ...data.settings,
      permitTypes: data.settings.permitTypes.map((type) =>
        type.name === name ? { ...type, days } : type,
      ),
    })
    setTypeMessage(`تم تحديث المدة الافتراضية لـ «${name}» إلى ${days} يومًا.`)
  }

  const removePermitType = (name: string) => {
    setTypeMessage(null)
    setTypeError(null)
    const usage = typeUsage.get(name) ?? 0
    if (usage > 0) {
      setTypeError(
        `لا يمكن حذف «${name}» لأنه مستخدم في ${usage} سجلًا. غيّر السجلات أولًا.`,
      )
      return
    }
    if (!window.confirm(`هل تريد حذف نوع الإذن «${name}»؟`)) return
    updateSettings({
      ...data.settings,
      permitTypes: data.settings.permitTypes.filter((type) => type.name !== name),
    })
    setTypeMessage('تم حذف نوع الإذن.')
  }

  const saveFirebase = () => {
    setConfigError(null)
    try {
      connectFirebase(configText)
    } catch (error) {
      setConfigError(
        error instanceof Error ? error.message : 'تعذر حفظ إعدادات Firebase.',
      )
    }
  }

  const importBackup = async (file: File | null) => {
    setDataMessage(null)
    setDataError(null)
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as unknown
      const confirmed = window.confirm(
        'سيتم استبدال البيانات الحالية بمحتوى النسخة الاحتياطية. هل تريد المتابعة؟',
      )
      if (!confirmed) return
      replaceData(parsed)
      setDataMessage('تم استيراد النسخة الاحتياطية بنجاح.')
    } catch {
      setDataError('الملف غير صالح. تأكد من اختيار نسخة احتياطية بصيغة JSON.')
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const setNumerals = (numerals: NumeralsStyle) => {
    updateSettings({ ...data.settings, numerals })
  }

  const copySheetLink = async () => {
    try {
      await navigator.clipboard.writeText(GOOGLE_SHEET_URL)
      setSheetCopied(true)
      window.setTimeout(() => setSheetCopied(false), 2200)
    } catch {
      window.prompt('انسخ رابط الجدول:', GOOGLE_SHEET_URL)
    }
  }

  const runSheetSync = async () => {
    if (sheetSyncing) return
    setSheetSyncing(true)
    setSheetSyncMessage(null)
    setSheetSyncError(null)
    try {
      const summary = await syncFromSheet()
      const now = new Date().toISOString()
      setLastSheetSync(now)
      try {
        localStorage.setItem(SHEET_LAST_SYNC_KEY, now)
      } catch {
        // The sync still succeeded; only the local timestamp could not be kept.
      }
      let message =
        `تمت قراءة ${summary.sheetRows} صفًا من شيت الأفراد: ` +
        `${summary.added} جديد، ${summary.updated} محدّث، ` +
        `${summary.unchanged} بدون تغيير.`
      if (summary.servicesAdded) {
        message += ` أُضيفت ${summary.servicesAdded} خدمة إلى قائمة الخدمات.`
      }
      if (summary.permitTypesAdded) {
        message += ` أُضيف ${summary.permitTypesAdded} نوع إذن إلى القائمة.`
      }
      if (summary.skipped) {
        message += ` تم تجاهل ${summary.skipped} اسمًا مكررًا في الشيت.`
      }
      setSheetSyncMessage(message)
    } catch (error) {
      setSheetSyncError(
        error instanceof Error
          ? error.message
          : 'تعذرت مزامنة شيت الأفراد. أعد المحاولة.',
      )
    } finally {
      setSheetSyncing(false)
    }
  }

  const resetData = () => {
    const confirmed = window.confirm(
      'سيتم استبدال كل البيانات الحالية بالبيانات الافتراضية الفارغة. هل أنت متأكد؟',
    )
    if (!confirmed) return
    resetToSeed()
    setDataMessage('تمت استعادة البيانات الأصلية.')
    setDataError(null)
  }

  const syncLabel =
    syncStatus === 'saved'
      ? 'متصل ومحفوظ'
      : syncStatus === 'saving'
        ? 'جارٍ الحفظ…'
        : syncStatus === 'loading'
          ? 'جارٍ مزامنة البيانات…'
          : syncStatus === 'offline'
            ? 'بدون اتصال — سيتم الحفظ عند العودة'
            : syncStatus === 'error'
              ? 'تعذر الحفظ السحابي'
              : 'وضع محلي'

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">التهيئة والنسخ الاحتياطي</p>
          <h1 className="page-title">الإعدادات</h1>
          <p className="page-subtitle">
            بياناتك: {data.employees.length} فردًا و{data.permits.length} أذونات.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn--outline"
            onClick={() => navigate('/employees')}
          >
            <Icon name="users" size={18} />
            إدارة الأفراد
          </button>
        </div>
      </div>

      <SectionCard
        title="المزامنة والحساب"
        subtitle="حالة الحفظ بين هذا الجهاز وFirebase"
        action={<Pill tone={user ? 'green' : 'neutral'}>{user ? 'سحابي' : 'محلي'}</Pill>}
      >
        <div className="sync-panel">
          <div className={`sync-panel__visual sync-panel__visual--${syncStatus}`}>
            <Icon
              name={
                syncStatus === 'error'
                  ? 'alert'
                  : syncStatus === 'offline' || syncStatus === 'local'
                    ? 'cloud-off'
                    : 'cloud'
              }
              size={30}
            />
            <span className="sync-panel__state">{syncLabel}</span>
            {syncStatus === 'saving' && <span className="sync-panel__ring" aria-hidden="true" />}
          </div>
          <div className="sync-panel__body">
            <dl className="sync-facts">
              <div>
                <dt>المشروع</dt>
                <dd>{firebaseConfig?.projectId ?? 'غير مرتبط'}</dd>
              </div>
              <div>
                <dt>المستخدم</dt>
                <dd>{user?.email ?? 'وضع محلي'}</dd>
              </div>
              <div>
                <dt>آخر حفظ محلي</dt>
                <dd>{formatTimestamp(lastSavedAt)}</dd>
              </div>
              <div>
                <dt>اكتمال المزامنة</dt>
                <dd>{cloudReady ? 'جاهزة' : user ? 'قيد الاتصال' : '—'}</dd>
              </div>
            </dl>
            {syncError && (
              <div className="inline-alert inline-alert--error">
                <Icon name="alert" size={17} />
                <span>{syncError}</span>
              </div>
            )}
            {firebaseError && (
              <div className="inline-alert inline-alert--error">
                <Icon name="alert" size={17} />
                <span>{firebaseError}</span>
              </div>
            )}
            <div className="button-row">
              {user ? (
                <>
                  <button type="button" className="btn btn--outline" onClick={() => void signOutUser()}>
                    <Icon name="exit" size={17} />
                    تسجيل الخروج
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={retryCloud}>
                    <Icon name="refresh" size={17} />
                    إعادة المزامنة
                  </button>
                </>
              ) : (
                <p className="muted-text">
                  يعمل التطبيق الآن على هذا الجهاز فقط. اربط Firebase لمزامنة
                  البيانات بين الموبايل والكمبيوتر، مع إمكانية إضافة مستخدم ثانٍ.
                </p>
              )}
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="تطبيق الموبايل"
        subtitle="ثبّت النظام على الشاشة الرئيسية — بدون متجر تطبيقات"
        action={
          <Pill tone={installed ? 'green' : canInstall ? 'amber' : 'neutral'}>
            {installed ? 'مثبّت' : canInstall ? 'جاهز للتثبيت' : 'تثبيت يدوي'}
          </Pill>
        }
      >
        {installed ? (
          <div className="inline-alert inline-alert--success">
            <Icon name="check" size={17} />
            <span>
              التطبيق مثبّت ويعمل ملء الشاشة. التحديثات تصل تلقائيًا عند فتحه مع
              اتصال بالإنترنت.
            </span>
          </div>
        ) : (
          <>
            <p className="settings-help">
              التطبيق يعمل كـ PWA: نفس الرابط، لكن بأيقونة على الشاشة الرئيسية
              وبدون شريط المتصفح. لا يحتاج متجر تطبيقات، والبيانات تُزامن عبر
              Firebase عند توفر الاتصال.
            </p>
            <div className="install-steps">
              <div className="install-step">
                <span className="install-step__badge">
                  <Icon name="install" size={17} />
                </span>
                <div className="install-step__body">
                  <strong>أندرويد — Chrome</strong>
                  <p>
                    قائمة ⋮ ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».
                  </p>
                </div>
              </div>
              <div className="install-step">
                <span className="install-step__badge">
                  <Icon name="sparkles" size={17} />
                </span>
                <div className="install-step__body">
                  <strong>آيفون — Safari</strong>
                  <p>زر المشاركة ← «إضافة إلى الشاشة الرئيسية».</p>
                </div>
              </div>
              <div className="install-step">
                <span className="install-step__badge">
                  <Icon name="cloud" size={17} />
                </span>
                <div className="install-step__body">
                  <strong>كمبيوتر — Chrome / Edge</strong>
                  <p>أيقونة التثبيت ⊕ في شريط العنوان.</p>
                </div>
              </div>
            </div>
            {canInstall && (
              <div className="button-row">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => void install()}
                  disabled={busy}
                >
                  <Icon name="install" size={17} />
                  {busy ? 'جارٍ التثبيت…' : 'تثبيت التطبيق الآن'}
                </button>
              </div>
            )}
            {platform === 'ios' && (
              <div className="settings-note">
                آيفون لا يسمح بفتح نافذة تثبيت من داخل الصفحة، لذلك استخدم زر
                المشاركة في Safari كما هو موضح أعلاه. بعد الإضافة سيفتح التطبيق
                ملء الشاشة مثل أي تطبيق عادي.
              </div>
            )}
          </>
        )}
      </SectionCard>

      <div className="settings-columns">
        <SectionCard
          title="المظهر"
          subtitle="الوضع الليلي مريح للعين ويُحفظ على هذا الجهاز"
          action={
            <Pill tone="neutral">
              {resolvedTheme === 'dark' ? 'ليلي' : 'نهاري'}
            </Pill>
          }
        >
          <div className="theme-select">
            <Segmented
              ariaLabel="اختيار المظهر"
              value={themeMode}
              onChange={setThemeMode}
              options={[
                { value: 'light', label: 'نهاري' },
                { value: 'dark', label: 'ليلي' },
                { value: 'system', label: 'تلقائي' },
              ]}
            />
          </div>
          <p className="settings-note">
            «تلقائي» يتبع إعداد الجهاز. الطباعة والمعاينة تظل دائمًا بخلفية بيضاء
            مهما كان المظهر.
          </p>

          <div className="settings-subhead">
            <span>شكل الأرقام</span>
            <small>يُطبق على الواجهة والطباعة</small>
          </div>
          <div className="theme-select">
            <Segmented<NumeralsStyle>
              ariaLabel="اختيار شكل الأرقام"
              value={data.settings.numerals}
              onChange={setNumerals}
              options={[
                { value: 'latin', label: 'لاتينية' },
                { value: 'arabic', label: 'عربية' },
              ]}
            />
          </div>
        </SectionCard>

        <SectionCard
          title="جدول Google Sheets"
          subtitle="قراءة مباشرة من شيت الأفراد إلى التطبيق"
          action={
            <Pill tone={GOOGLE_SHEET_CONFIGURED ? 'green' : 'neutral'}>
              {GOOGLE_SHEET_CONFIGURED ? 'قراءة مباشرة' : 'غير مربوط'}
            </Pill>
          }
        >
          <p className="settings-help">
            يقرأ التطبيق شيت «الأفراد» من جدول Google Sheets الذي يضبطه مالك
            النشر ويحدّث البيانات بالاسم. يظل تصدير CSV متاحًا لأخذ نسخة من
            التطبيق.
          </p>
          <div className="sheet-sync-status">
            <div className="sheet-sync-status__text">
              <span className="sheet-sync-status__label">آخر مزامنة ناجحة</span>
              <strong className="sheet-sync-status__value">
                {lastSheetSync ? formatTimestamp(lastSheetSync) : 'لم تتم بعد'}
              </strong>
            </div>
            <Pill
              tone={
                sheetSyncing ? 'amber' : lastSheetSync ? 'green' : 'neutral'
              }
            >
              {sheetSyncing
                ? 'جارٍ القراءة…'
                : lastSheetSync
                  ? 'تمت'
                  : 'بانتظار المزامنة'}
            </Pill>
          </div>
          {GOOGLE_SHEET_CONFIGURED ? (
            <>
              <div className="sheet-link">
                <span className="sheet-link__label">رابط الجدول</span>
                <code className="sheet-link__url" dir="ltr">
                  {GOOGLE_SHEET_URL}
                </code>
              </div>
              <div className="button-row">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => void runSheetSync()}
                  disabled={sheetSyncing}
                >
                  <Icon
                    name="refresh"
                    size={17}
                    className={sheetSyncing ? 'icon-spin' : undefined}
                  />
                  {sheetSyncing ? 'جارٍ القراءة من الشيت…' : 'مزامنة من الشيت'}
                </button>
                <a
                  className="btn btn--outline"
                  href={GOOGLE_SHEET_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon name="table" size={17} />
                  فتح الجدول
                </a>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => void copySheetLink()}
                >
                  <Icon name={sheetCopied ? 'check' : 'link'} size={17} />
                  {sheetCopied ? 'تم نسخ الرابط' : 'نسخ الرابط'}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => exportEmployeesCSV(data, todayISO())}
                >
                  <Icon name="download" size={17} />
                  تصدير الأفراد CSV
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="button-row">
                <button
                  type="button"
                  className="btn btn--outline"
                  onClick={() => exportEmployeesCSV(data, todayISO())}
                >
                  <Icon name="download" size={17} />
                  تصدير الأفراد CSV
                </button>
              </div>
              <div className="settings-note">
                <p>
                  <strong>لم يتم ربط جدول Google Sheets بهذه النسخة.</strong>{' '}
                  أضف <code dir="ltr">VITE_GOOGLE_SHEET_ID</code> و{' '}
                  <code dir="ltr">VITE_GOOGLE_SHEET_EMPLOYEES_GID</code> في{' '}
                  <code dir="ltr">.env.local</code> ثم أعد البناء لتفعيل
                  المزامنة.
                </p>
              </div>
            </>
          )}
          {sheetSyncError && (
            <div className="inline-alert inline-alert--error">
              <Icon name="alert" size={17} />
              <span>{sheetSyncError}</span>
            </div>
          )}
          {sheetSyncMessage && (
            <div className="inline-alert inline-alert--success">
              <Icon name="check" size={17} />
              <span>{sheetSyncMessage}</span>
            </div>
          )}
          <div className="settings-note">
            <p>
              <strong>الاتجاه: الشيت ← التطبيق فقط.</strong> تتم المطابقة
              بالاسم بعد حذف المسافات الطرفية: يُحدَّث الفرد الموجود، ويُضاف
              الجديد، ويُحتفظ بمعرّف كل فرد وأذونه اليدوية. الأفراد الموجودون
              في التطبيق فقط لا يُحذفون.
            </p>
            <p>
              <strong>الأذونات اليدوية:</strong> تبقى كما هي إلا إذا وُجد في
              الشيت نوع الإذن وتاريخ بدايته وتاريخ عودته معًا.
            </p>
            <p>
              <strong>للكتابة من التطبيق إلى الشيت:</strong> فعّلها من بطاقة
              «الكتابة إلى Google Sheets» أدناه. تُكتب البيانات في تبويبين
              جديدين فقط، ولا تُعدَّل أعمدة أو صيغ تبويب «الأفراد».
            </p>
          </div>
        </SectionCard>
      </div>

      <SheetWritebackCard />

      <SectionCard
        title="ربط Firebase"
        subtitle="خطوة واحدة لتفعيل المزامنة السحابية"
        action={
          firebaseConfig ? (
            <button
              type="button"
              className="link-btn"
              onClick={() => setShowConfigForm((value) => !value)}
            >
              {showConfigForm ? 'إخفاء' : 'تغيير المشروع'}
            </button>
          ) : undefined
        }
      >
        {!showConfigForm && firebaseConfig ? (
          <div className="firebase-summary">
            <div className="firebase-summary__row">
              <span>Project ID</span>
              <code>{firebaseConfig.projectId}</code>
            </div>
            <div className="firebase-summary__row">
              <span>Auth domain</span>
              <code>{firebaseConfig.authDomain}</code>
            </div>
            <div className="button-row">
              <button
                type="button"
                className="btn btn--danger-ghost"
                onClick={() => {
                  if (
                    window.confirm(
                      'سيتم فصل Firebase والعودة للوضع المحلي. البيانات المحلية لن تُحذف. متابعة؟',
                    )
                  ) {
                    disconnectFirebase()
                  }
                }}
              >
                فصل الربط
              </button>
            </div>
          </div>
        ) : (
          <div className="firebase-form">
            <p className="settings-help">
              من Firebase Console افتح <strong>Project settings</strong> ثم{' '}
              <strong>Your apps</strong>، اختر تطبيق الويب (أو أنشئ واحدًا)،
              وانسخ كائن <code>firebaseConfig</code> هنا. المشروع الحالي:{' '}
              <code>sh2on-66204</code>.
            </p>
            <FormField label="إعدادات Firebase" hint="الصق الكائن كما هو، وليس صورة.">
              <textarea
                className="input textarea textarea--code"
                rows={7}
                dir="ltr"
                value={configText}
                onChange={(event) => setConfigText(event.target.value)}
                placeholder={`{\n  "apiKey": "AIza…",\n  "authDomain": "sh2on-66204.firebaseapp.com",\n  "projectId": "sh2on-66204",\n  "storageBucket": "sh2on-66204.firebasestorage.app",\n  "messagingSenderId": "…",\n  "appId": "…"\n}`}
              />
            </FormField>
            {configError && (
              <div className="inline-alert inline-alert--error">
                <Icon name="alert" size={17} />
                <span>{configError}</span>
              </div>
            )}
            <div className="button-row">
              <button type="button" className="btn btn--primary" onClick={saveFirebase}>
                <Icon name="cloud" size={17} />
                حفظ وربط Firebase
              </button>
              {firebaseConfig && (
                <button
                  type="button"
                  className="btn btn--danger-ghost"
                  onClick={() => {
                    if (
                      window.confirm(
                        'سيتم فصل Firebase والعودة للوضع المحلي. البيانات المحلية لن تُحذف. متابعة؟',
                      )
                    ) {
                      disconnectFirebase()
                    }
                  }}
                >
                  فصل الربط
                </button>
              )}
            </div>
            <div className="settings-note">
              <strong>مطلوب في Firebase:</strong> تفعيل Email/Password في
              Authentication، وإنشاء Firestore، ثم نشر قواعد الأمان المرفقة مع
              المشروع. لإضافة مستخدم آخر: أنشئ الحساب من Firebase Console أو من
              «إنشاء حساب جديد»، ثم أضف UID الخاص به إلى مجموعة <code>admins</code>{' '}
              في Firestore. الحساب غير المدرج في <code>admins</code> لا يصل إلى
              البيانات.
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="النسخ الاحتياطي والتصدير"
        subtitle="احتفظ بنسخة من البيانات قبل أي تغيير كبير"
      >
        <div className="backup-grid">
          <button type="button" className="backup-action" onClick={() => exportBackup(data)}>
            <span className="backup-action__icon backup-action__icon--green">
              <Icon name="download" size={21} />
            </span>
            <span>
              <strong>نسخة JSON كاملة</strong>
              <small>كل الأفراد والأذونات والإعدادات</small>
            </span>
          </button>
          <button
            type="button"
            className="backup-action"
            onClick={() => exportEmployeesCSV(data, todayISO())}
          >
            <span className="backup-action__icon backup-action__icon--blue">
              <Icon name="table" size={21} />
            </span>
            <span>
              <strong>الأفراد CSV</strong>
              <small>يفتح في Excel مع العربية</small>
            </span>
          </button>
          <button
            type="button"
            className="backup-action"
            onClick={() => exportPermitsCSV(data)}
          >
            <span className="backup-action__icon backup-action__icon--amber">
              <Icon name="permit" size={21} />
            </span>
            <span>
              <strong>الأذونات CSV</strong>
              <small>سجل الأذونات الحالي</small>
            </span>
          </button>
          <button
            type="button"
            className="backup-action"
            onClick={() => fileInputRef.current?.click()}
          >
            <span className="backup-action__icon backup-action__icon--slate">
              <Icon name="upload" size={21} />
            </span>
            <span>
              <strong>استيراد نسخة JSON</strong>
              <small>استبدال البيانات الحالية</small>
            </span>
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(event) => void importBackup(event.target.files?.[0] ?? null)}
        />
        {dataMessage && (
          <div className="inline-alert inline-alert--success">
            <Icon name="check" size={17} />
            <span>{dataMessage}</span>
          </div>
        )}
        {dataError && (
          <div className="inline-alert inline-alert--error">
            <Icon name="alert" size={17} />
            <span>{dataError}</span>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="نسخة Excel كاملة"
        subtitle="ملف واحد يعمل دون إنترنت ويجمع كل أوراق النظام"
        action={<Pill tone="green">جاهزة للتنزيل</Pill>}
      >
        <div className="backup-grid">
          <a
            className="backup-action"
            style={{ gridColumn: '1 / -1' }}
            href={`${import.meta.env.BASE_URL}excel/leave-system-full.xlsx`}
            download="leave-system-full.xlsx"
          >
            <span className="backup-action__icon backup-action__icon--green">
              <Icon name="download" size={21} />
            </span>
            <span>
              <strong>تنزيل ملف Excel الكامل</strong>
              <small>لقطة 1/12/2026 — 9 أوراق وكل كشوف الطباعة</small>
            </span>
          </a>
        </div>
        <p className="settings-help">
          تشمل لوحة التحكم، سجل الأفراد، الأذونات، اليومية، الإعدادات، دليل
          الاستخدام، وكشوف طباعة المجندين والأذونات والتشغيل. الجداول قابلة
          للفرز والتصفية.
        </p>
      </SectionCard>

      <ExcelImportCard />

      <SectionCard
        title="إعدادات التشغيل"
        subtitle="اسم الجهة، دورة الدفعات، والمدد الافتراضية"
      >
        <div className="form-grid">
          <FormField label="اسم الجهة / السرية" className="form-grid__full">
            <TextInput
              value={draft.orgName}
              onChange={(event) => updateDraft('orgName', event.target.value)}
              placeholder="مثال: سرية أمن المجندين"
            />
          </FormField>

          <FormField label="بداية دورة الدفعات" hint="بداية عمل الدفعة الأولى">
            <TextInput
              type="date"
              value={draft.batchStart}
              onChange={(event) => updateDraft('batchStart', event.target.value)}
            />
          </FormField>
          <FormField label="مدة عمل الدفعة (يوم)">
            <TextInput
              type="number"
              min={1}
              max={90}
              value={draft.batchWork}
              onChange={(event) => updateDraft('batchWork', event.target.value)}
            />
          </FormField>
          <FormField label="مدة إجازة الدفعة (يوم)">
            <TextInput
              type="number"
              min={1}
              max={90}
              value={draft.batchLeave}
              onChange={(event) => updateDraft('batchLeave', event.target.value)}
            />
          </FormField>
          <FormField label="الفارق بين بدايات الدفعات (يوم)">
            <TextInput
              type="number"
              min={1}
              max={60}
              value={draft.batchOffset}
              onChange={(event) => updateDraft('batchOffset', event.target.value)}
            />
          </FormField>
          <FormField label="عدد الدفعات">
            <TextInput
              type="number"
              min={1}
              max={10}
              value={draft.batchCount}
              onChange={(event) => updateDraft('batchCount', event.target.value)}
            />
          </FormField>
          <FormField label="مدة العمل الافتراضية (يوم)" hint="للفرد الجديد خارج الدفعات">
            <TextInput
              type="number"
              min={1}
              max={90}
              value={draft.defaultWork}
              onChange={(event) => updateDraft('defaultWork', event.target.value)}
            />
          </FormField>
          <FormField label="مدة الإجازة الافتراضية (يوم)">
            <TextInput
              type="number"
              min={1}
              max={90}
              value={draft.defaultLeave}
              onChange={(event) => updateDraft('defaultLeave', event.target.value)}
            />
          </FormField>
          <FormField label="أيام النظرة القادمة" hint="عدد الأيام في لوحة الحركة القادمة">
            <TextInput
              type="number"
              min={1}
              max={30}
              value={draft.lookahead}
              onChange={(event) => updateDraft('lookahead', event.target.value)}
            />
          </FormField>
        </div>
        {settingsError && (
          <div className="inline-alert inline-alert--error">
            <Icon name="alert" size={17} />
            <span>{settingsError}</span>
          </div>
        )}
        {settingsMessage && (
          <div className="inline-alert inline-alert--success">
            <Icon name="check" size={17} />
            <span>{settingsMessage}</span>
          </div>
        )}
        <div className="button-row">
          <button type="button" className="btn btn--primary" onClick={saveSettings}>
            حفظ إعدادات التشغيل
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setDraft(draftFromSettings(data.settings))
              setSettingsError(null)
              setSettingsMessage(null)
            }}
          >
            استعادة القيم المحفوظة
          </button>
        </div>
      </SectionCard>

      <div className="settings-columns">
        <SectionCard
          title="الخدمات والمواقع"
          subtitle={`${data.settings.services.length} خدمة في القائمة`}
        >
          <div className="chip-editor">
            {data.settings.services
              .filter((service) => service !== UNASSIGNED_SERVICE)
              .map((service) => {
              const usage = serviceUsage.get(service) ?? 0
              return (
                <span key={service} className="chip-editor__chip">
                  <span>{service}</span>
                  <span className="chip-editor__count">{usage}</span>
                  <button
                    type="button"
                    className="chip-editor__remove"
                    onClick={() => removeService(service)}
                    aria-label={`حذف خدمة ${service}`}
                    title={usage ? 'مستخدمة — لا يمكن حذفها' : 'حذف'}
                  >
                    <Icon name="close" size={13} />
                  </button>
                </span>
              )
            })}
          </div>
          <div className="inline-form">
            <TextInput
              value={newService}
              onChange={(event) => setNewService(event.target.value)}
              placeholder="اسم خدمة جديدة"
              onKeyDown={(event) => {
                if (event.key === 'Enter') addService()
              }}
            />
            <button type="button" className="btn btn--outline" onClick={addService}>
              <Icon name="plus" size={16} />
              إضافة
            </button>
          </div>
          {serviceError && <p className="inline-message inline-message--error">{serviceError}</p>}
          {serviceMessage && <p className="inline-message inline-message--success">{serviceMessage}</p>}
          <p className="settings-note">الرقم بجانب الخدمة = عدد الأفراد المرتبطين بها.</p>
        </SectionCard>

        <SectionCard
          title="أنواع الأذونات"
          subtitle={`${data.settings.permitTypes.length} نوعًا`}
        >
          <div className="type-list">
            {data.settings.permitTypes.map((type) => {
              const usage = typeUsage.get(type.name) ?? 0
              return (
                <div key={type.name} className="type-row">
                  <span className="type-row__name">{type.name}</span>
                  <label className="type-row__days">
                    <input
                      type="number"
                      className="type-row__days-input"
                      inputMode="numeric"
                      min={0}
                      max={120}
                      value={typeDaysDraft[type.name] ?? String(type.days)}
                      onChange={(event) =>
                        setTypeDaysDraft((previous) => ({
                          ...previous,
                          [type.name]: event.target.value,
                        }))
                      }
                      onBlur={() => savePermitTypeDays(type.name)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          event.currentTarget.blur()
                        }
                        if (event.key === 'Escape') {
                          skipTypeSaveRef.current = type.name
                          setTypeDaysDraft((previous) => ({
                            ...previous,
                            [type.name]: String(type.days),
                          }))
                          event.currentTarget.blur()
                        }
                      }}
                      aria-label={`المدة الافتراضية لـ ${type.name} بالأيام`}
                      title="المدة الافتراضية بالأيام — تُملأ تلقائيًا عند اختيار هذا النوع"
                    />
                    <span aria-hidden="true">يومًا</span>
                  </label>
                  <span className="type-row__usage">{usage} سجل</span>
                  <button
                    type="button"
                    className="icon-btn icon-btn--ghost icon-btn--tiny"
                    onClick={() => removePermitType(type.name)}
                    aria-label={`حذف ${type.name}`}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              )
            })}
          </div>
          <p className="settings-note">
            عدد الأيام هو <strong>المدة الافتراضية</strong> التي تُملأ تلقائيًا
            في نموذج الإذن عند اختيار النوع، ويمكن تغييرها لأي إذن على حدة.
            القيمة 0 تعني إدخال المدة يدويًا.
          </p>
          <div className="inline-form inline-form--three">
            <TextInput
              value={newTypeName}
              onChange={(event) => setNewTypeName(event.target.value)}
              placeholder="نوع إذن جديد"
              onKeyDown={(event) => {
                if (event.key === 'Enter') addPermitType()
              }}
            />
            <TextInput
              type="number"
              min={0}
              max={120}
              value={newTypeDays}
              onChange={(event) => setNewTypeDays(event.target.value)}
              aria-label="المدة الافتراضية بالأيام"
            />
            <button type="button" className="btn btn--outline" onClick={addPermitType}>
              <Icon name="plus" size={16} />
              إضافة
            </button>
          </div>
          {typeError && <p className="inline-message inline-message--error">{typeError}</p>}
          {typeMessage && <p className="inline-message inline-message--success">{typeMessage}</p>}
        </SectionCard>
      </div>

      <SectionCard
        title="الأرشيف والسجل"
        subtitle="الكشوف المعتمدة، الاستثناءات، وسجل التعديلات"
        action={
          <Pill tone="blue">
            {data.snapshots.length} كشفًا · {data.audit.length} إجراء
          </Pill>
        }
      >
        <div className="backup-grid">
          <button
            type="button"
            className="backup-action"
            onClick={() => navigate('/calendar')}
          >
            <span className="backup-action__icon backup-action__icon--green">
              <Icon name="archive" size={21} />
            </span>
            <span>
              <strong>أرشيف الكشوف</strong>
              <small>{data.snapshots.length} كشفًا معتمدًا في التقويم</small>
            </span>
          </button>
          <button
            type="button"
            className="backup-action"
            onClick={() => navigate('/audit')}
          >
            <span className="backup-action__icon backup-action__icon--blue">
              <Icon name="history" size={21} />
            </span>
            <span>
              <strong>سجل التعديلات</strong>
              <small>{data.audit.length} إجراء محفوظ مع إمكانية التراجع</small>
            </span>
          </button>
          <button
            type="button"
            className="backup-action"
            onClick={() => navigate(`/daily?date=${todayISO()}`)}
          >
            <span className="backup-action__icon backup-action__icon--amber">
              <Icon name="bolt" size={21} />
            </span>
            <span>
              <strong>الاستثناءات اليومية</strong>
              <small>{data.exceptions.length} استثناء محفوظ</small>
            </span>
          </button>
        </div>
      </SectionCard>

      <SectionCard
        title="تنبيه تغطية الخدمات"
        subtitle="الحد الأدنى لعدد الحاضرين في كل خدمة قبل إظهار التنبيه"
        action={
          <Pill tone={coverageEnabled ? 'green' : 'neutral'}>
            {coverageEnabled ? 'التنبيهات مفعّلة' : 'التنبيهات متوقفة'}
          </Pill>
        }
      >
        <Segmented<'on' | 'off'>
          ariaLabel="تفعيل تنبيهات التغطية"
          value={coverageEnabled ? 'on' : 'off'}
          onChange={(value) => {
            setCoverageEnabled(value === 'on')
            setCoverageMessage(null)
          }}
          options={[
            { value: 'on', label: 'مفعّلة' },
            { value: 'off', label: 'متوقفة' },
          ]}
        />
        <div className="coverage-editor">
          {data.settings.services.map((service) => (
            <label key={service} className="coverage-editor__row">
              <span className="coverage-editor__name">{service}</span>
              <TextInput
                type="number"
                min={0}
                max={999}
                inputMode="numeric"
                value={coverageMinimums[service] ?? '1'}
                onChange={(event) => {
                  const value = event.target.value
                  setCoverageMinimums((previous) => ({
                    ...previous,
                    [service]: value,
                  }))
                  setCoverageMessage(null)
                }}
                aria-label={`الحد الأدنى للحاضرين في ${service}`}
                disabled={!coverageEnabled}
              />
            </label>
          ))}
        </div>
        <p className="settings-help">
          القيمة <strong>0</strong> تعطّل التنبيه لهذه الخدمة. التنبيه لا يمنع
          الاعتماد؛ يظهر في اللوحة والكشف والتقويم وملخص واتساب فقط.
        </p>
        {coverageMessage && (
          <div className="inline-alert inline-alert--success">
            <Icon name="check" size={17} />
            <span>{coverageMessage}</span>
          </div>
        )}
        <div className="button-row">
          <button type="button" className="btn btn--primary" onClick={saveCoverage}>
            حفظ حدود التغطية
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setCoverageEnabled(data.settings.coverage.enabled)
              setCoverageMinimums(coverageDraft(data.settings))
              setCoverageMessage(null)
            }}
          >
            استعادة القيم المحفوظة
          </button>
        </div>
      </SectionCard>

      <SectionCard title="دليل سريع" subtitle="أقل من دقيقة للبدء">
        <ol className="guide-list">
          <li>
            <span>1</span>
            اربط Firebase (اختياري): الصق إعدادات تطبيق الويب ثم سجّل الدخول.
          </li>
          <li>
            <span>2</span>
            راجع الأفراد والخدمات من صفحة «الأفراد»؛ أي تعديل يُحسب فورًا.
          </li>
          <li>
            <span>3</span>
            استخدم تاريخ المتابعة في اللوحة والحضور لعرض أي يوم.
          </li>
          <li>
            <span>4</span>
            اطبع «الحضور اليومي» أو لوحة المتابعة من زر الطباعة؛ تتوزع الصفحات
            على A4 حسب الدفعات والخدمات.
          </li>
          <li>
            <span>5</span>
            زامن الأفراد من Google Sheets، ثم نزّل نسخة JSON احتياطية قبل أي
            تغيير كبير.
          </li>
          <li>
            <span>6</span>
            لتفعيل الكتابة إلى Google Sheets، أضف رابط Apps Script والرمز من
            بطاقة «الكتابة إلى Google Sheets».
          </li>
        </ol>
      </SectionCard>

      <section className="danger-zone">
        <div>
          <h2>منطقة الخطر</h2>
          <p>استعادة البيانات الأصلية تحذف التعديلات الحالية من هذا الجهاز.</p>
        </div>
        <button type="button" className="btn btn--danger-ghost" onClick={resetData}>
          <Icon name="refresh" size={17} />
          استعادة البيانات الأصلية
        </button>
      </section>
    </div>
  )
}
