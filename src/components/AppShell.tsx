import type { ReactNode } from 'react'
import { useAppData } from '../lib/store'
import type { SyncStatus } from '../lib/store'
import { useTheme } from '../lib/theme'
import { GlobalSearch } from './GlobalSearch'
import { Icon } from './Icon'
import type { IconName } from './Icon'

interface NavItem {
  path: string
  label: string
  shortLabel: string
  icon: IconName
}

const NAV: NavItem[] = [
  { path: '/', label: 'لوحة المتابعة', shortLabel: 'الرئيسية', icon: 'home' },
  { path: '/daily', label: 'الحضور اليومي', shortLabel: 'الحضور', icon: 'calendar' },
  { path: '/employees', label: 'الأفراد', shortLabel: 'الأفراد', icon: 'users' },
  { path: '/permits', label: 'الأذونات', shortLabel: 'الأذونات', icon: 'permit' },
  { path: '/settings', label: 'الإعدادات', shortLabel: 'الإعدادات', icon: 'settings' },
]

const SYNC_META: Record<
  SyncStatus,
  { label: string; icon: IconName; tone: string }
> = {
  local: { label: 'وضع محلي', icon: 'cloud-off', tone: 'local' },
  loading: { label: 'جارٍ الاتصال', icon: 'cloud', tone: 'loading' },
  saving: { label: 'جارٍ الحفظ', icon: 'cloud', tone: 'saving' },
  saved: { label: 'محفوظ سحابيًا', icon: 'cloud', tone: 'saved' },
  error: { label: 'تعذر الحفظ', icon: 'alert', tone: 'error' },
  offline: { label: 'بدون اتصال', icon: 'cloud-off', tone: 'offline' },
}

export function SyncPill({ onClick }: { onClick?: () => void }) {
  const { syncStatus, syncError, user } = useAppData()
  const meta = SYNC_META[syncStatus]
  return (
    <button
      type="button"
      className={`sync-pill sync-pill--${meta.tone}`}
      onClick={onClick}
      title={syncError ?? meta.label}
    >
      <Icon name={meta.icon} size={15} />
      <span>{user ? meta.label : 'وضع محلي'}</span>
      {(syncStatus === 'saving' || syncStatus === 'loading') && (
        <span className="sync-pill__pulse" aria-hidden="true" />
      )}
    </button>
  )
}

export function AppShell({
  children,
  pathname,
  navigate,
}: {
  children: ReactNode
  pathname: string
  navigate: (to: string) => void
}) {
  const { data, syncStatus } = useAppData()
  const { resolved, toggle } = useTheme()

  const activeFor = (path: string) => {
    if (path === '/') return pathname === '/'
    return pathname === path || pathname.startsWith(`${path}/`)
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header__inner">
          <button
            type="button"
            className="brand"
            onClick={() => navigate('/')}
            aria-label="الانتقال إلى لوحة المتابعة"
          >
            <span className="brand__mark">
              <Icon name="calendar" size={22} />
            </span>
            <span className="brand__text">
              <span className="brand__title">متابعة الإجازات</span>
              <span className="brand__subtitle">{data.settings.orgName}</span>
            </span>
          </button>

          <nav className="top-nav" aria-label="التنقل الرئيسي">
            {NAV.map((item) => (
              <button
                key={item.path}
                type="button"
                className={`top-nav__item ${activeFor(item.path) ? 'is-active' : ''}`}
                onClick={() => navigate(item.path)}
                aria-current={activeFor(item.path) ? 'page' : undefined}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="app-header__actions">
            <GlobalSearch navigate={navigate} />
            <button
              type="button"
              className="icon-btn icon-btn--ghost theme-toggle"
              onClick={toggle}
              aria-label={resolved === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
              title={resolved === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
            >
              <Icon name={resolved === 'dark' ? 'sun' : 'moon'} size={18} />
            </button>
            <SyncPill onClick={() => navigate('/settings')} />
            {syncStatus === 'error' && (
              <span className="header-alert" aria-label="تنبيه المزامنة">
                <Icon name="alert" size={17} />
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="app-main" id="main-content">
        {children}
      </main>

      <nav className="bottom-nav" aria-label="التنقل السفلي">
        {NAV.map((item) => {
          const active = activeFor(item.path)
          return (
            <button
              key={item.path}
              type="button"
              className={`bottom-nav__item ${active ? 'is-active' : ''}`}
              onClick={() => navigate(item.path)}
              aria-current={active ? 'page' : undefined}
            >
              <span className="bottom-nav__icon">
                <Icon name={item.icon} size={21} />
              </span>
              <span className="bottom-nav__label">{item.shortLabel}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}

export function Splash({ label = 'جارٍ تجهيز بياناتك…' }: { label?: string }) {
  return (
    <div className="splash">
      <div className="splash__mark">
        <Icon name="calendar" size={34} />
      </div>
      <h1 className="splash__title">متابعة الإجازات والتشغيل</h1>
      <p className="splash__text">{label}</p>
      <span className="splash__bar" aria-hidden="true">
        <span />
      </span>
    </div>
  )
}
