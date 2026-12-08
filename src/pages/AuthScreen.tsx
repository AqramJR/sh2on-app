import { useState } from 'react'
import type { FormEvent } from 'react'
import { Icon } from '../components/Icon'
import { errorMessage } from '../lib/errors'
import { useAppData } from '../lib/store'

type Mode = 'signin' | 'signup'

export function AuthScreen() {
  const {
    signIn,
    signUp,
    resetPassword,
    continueLocally,
    firebaseError,
    firebaseConfig,
  } = useAppData()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setNotice(null)
    if (!email.trim() || !password) {
      setError('أدخل البريد الإلكتروني وكلمة المرور.')
      return
    }
    if (mode === 'signup' && password.length < 6) {
      setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'signin') await signIn(email, password)
      else await signUp(email, password)
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  const forgot = async () => {
    setError(null)
    setNotice(null)
    if (!email.trim()) {
      setError('اكتب البريد الإلكتروني أولًا لإرسال رابط إعادة التعيين.')
      return
    }
    setBusy(true)
    try {
      await resetPassword(email)
      setNotice('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك.')
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <div className="auth__glow auth__glow--one" aria-hidden="true" />
      <div className="auth__glow auth__glow--two" aria-hidden="true" />

      <div className="auth__layout">
        <aside className="auth__intro">
          <div className="auth__brand">
            <span className="auth__logo">
              <Icon name="calendar" size={30} />
            </span>
            <div>
              <p className="auth__eyebrow">نظام إدارة الإجازات</p>
              <h1 className="auth__app-name">متابعة الإجازات والتشغيل</h1>
            </div>
          </div>
          <p className="auth__lead">
            لوحة واحدة لمتابعة الأفراد والدورات والأذونات، مع حضور يومي جاهز
            للطباعة على الموبايل والكمبيوتر.
          </p>
          <ul className="auth__features">
            <li>
              <Icon name="check" size={17} />
              حساب تلقائي للحالات ومواعيد العودة
            </li>
            <li>
              <Icon name="check" size={17} />
              دفعات الأمن والخدمات المساندة في شاشة واحدة
            </li>
            <li>
              <Icon name="check" size={17} />
              طباعة A4 وتقارير قابلة للمشاركة
            </li>
            <li>
              <Icon name="check" size={17} />
              نسخة تعمل محليًا وتتزامن عند توفر الإنترنت
            </li>
          </ul>
          <p className="auth__project">
            Firebase: <strong>{firebaseConfig?.projectId ?? 'غير مهيأ'}</strong>
          </p>
        </aside>

        <section className="auth__card">
          <div className="auth__card-head">
            <span className="auth__card-icon">
              <Icon name={mode === 'signin' ? 'lock' : 'user'} size={21} />
            </span>
            <div>
              <h2 className="auth__title">
                {mode === 'signin' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}
              </h2>
              <p className="auth__subtitle">
                {mode === 'signin'
                  ? 'ادخل بحسابك لمزامنة البيانات على كل أجهزتك.'
                  : 'أنشئ الحساب، ثم أضف UID الخاص به إلى مجموعة admins من Firebase Console قبل الاستخدام.'}
              </p>
            </div>
          </div>

          {firebaseError && (
            <div className="auth__alert">
              <Icon name="alert" size={18} />
              <span>{firebaseError}</span>
            </div>
          )}

          <form className="auth__form" onSubmit={submit}>
            <label className="auth__field">
              <span>البريد الإلكتروني</span>
              <div className="auth__input-wrap">
                <Icon name="mail" size={18} />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  dir="ltr"
                  required
                />
              </div>
            </label>

            <label className="auth__field">
              <span>كلمة المرور</span>
              <div className="auth__input-wrap">
                <Icon name="lock" size={18} />
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  dir="ltr"
                  required
                />
              </div>
            </label>

            {error && (
              <div className="auth__alert auth__alert--error" role="alert">
                <Icon name="alert" size={18} />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div className="auth__alert auth__alert--success" role="status">
                <Icon name="check" size={18} />
                <span>{notice}</span>
              </div>
            )}

            <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
              {busy ? 'جارٍ الاتصال…' : mode === 'signin' ? 'دخول' : 'إنشاء الحساب'}
            </button>

            <div className="auth__row">
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setMode(mode === 'signin' ? 'signup' : 'signin')
                  setError(null)
                  setNotice(null)
                }}
              >
                {mode === 'signin' ? 'إنشاء حساب مستخدم جديد' : 'لدي حساب بالفعل'}
              </button>
              {mode === 'signin' && (
                <button type="button" className="link-btn link-btn--muted" onClick={forgot}>
                  نسيت كلمة المرور؟
                </button>
              )}
            </div>
          </form>

          <div className="auth__divider">
            <span>أو</span>
          </div>

          <button
            type="button"
            className="btn btn--outline btn--block"
            onClick={continueLocally}
          >
            <Icon name="cloud-off" size={18} />
            المتابعة محليًا على هذا الجهاز
          </button>
          <p className="auth__local-note">
            الوضع المحلي يحفظ البيانات داخل المتصفح فقط. يمكنك ربط Firebase لاحقًا من
            الإعدادات دون فقدان البيانات.
          </p>
        </section>
      </div>
    </div>
  )
}
