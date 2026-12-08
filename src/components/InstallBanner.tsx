import { Icon } from './Icon'
import { installHint, useInstallPrompt } from '../lib/install'

/**
 * One-time invitation to install the PWA. Shows only when the browser offers a
 * native prompt (Android/desktop) or on iOS, where the steps are manual.
 */
export function InstallBanner({ onOpenGuide }: { onOpenGuide: () => void }) {
  const {
    canInstall,
    installed,
    platform,
    busy,
    dismissed,
    promptUsed,
    install,
    dismiss,
  } = useInstallPrompt()

  if (installed || dismissed) return null
  if (!canInstall && !promptUsed && platform !== 'ios') return null

  return (
    <section className="install-banner" aria-label="تثبيت التطبيق">
      <span className="install-banner__icon">
        <Icon name="install" size={20} />
      </span>
      <div className="install-banner__body">
        <strong className="install-banner__title">ثبّت التطبيق على جهازك</strong>
        <span className="install-banner__text">
          {canInstall
            ? 'يفتح ملء الشاشة بدون شريط المتصفح، ويشتغل أسرع بعد أول فتح.'
            : installHint(platform)}
        </span>
        <div className="install-banner__actions">
          {canInstall ? (
            <button
              type="button"
              className="btn btn--primary btn--tiny"
              onClick={() => void install()}
              disabled={busy}
            >
              <Icon name="install" size={15} />
              {busy ? 'جارٍ التثبيت…' : 'تثبيت التطبيق'}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--outline btn--tiny"
              onClick={onOpenGuide}
            >
              طريقة التثبيت
            </button>
          )}
        </div>
      </div>
      <button
        type="button"
        className="install-banner__close"
        onClick={dismiss}
        aria-label="إغلاق دعوة التثبيت"
      >
        <Icon name="close" size={14} />
      </button>
    </section>
  )
}
