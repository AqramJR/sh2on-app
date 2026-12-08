import { useEffect, type ReactNode } from 'react'
import { useAppData } from './lib/store'
import { AppDataProvider } from './lib/store'
import { ThemeProvider } from './lib/theme'
import { NumeralsProvider } from './lib/numerals'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AuthScreen } from './pages/AuthScreen'
import { AppShell, Splash } from './components/AppShell'
import { useRoute } from './lib/router'
import { DashboardPage } from './pages/Dashboard'
import { DailyPage } from './pages/Daily'
import { CalendarPage } from './pages/Calendar'
import { AuditPage } from './pages/Audit'
import { EmployeesPage } from './pages/Employees'
import { PermitsPage } from './pages/Permits'
import { SettingsPage } from './pages/Settings'
import {
  PrintDashboardPage,
  PrintEmployeesPage,
  PrintPermitsPage,
} from './pages/Print'
import { PrintDocumentsPage } from './pages/PrintDocuments'

function RoutedApp() {
  const { configChecked, firebaseConfig, authReady, user, localChoice } =
    useAppData()
  const { pathname, params, navigate } = useRoute()

  useEffect(() => {
    if (pathname === '/leave') navigate('/', { replace: true })
  }, [navigate, pathname])

  if (!configChecked) {
    return <Splash label="جارٍ تجهيز بياناتك…" />
  }

  if (firebaseConfig && !authReady) {
    return <Splash label="جارٍ التحقق من حسابك…" />
  }

  if (firebaseConfig && authReady && !user && !localChoice) {
    return <AuthScreen />
  }

  if (pathname === '/print/dashboard') {
    return <PrintDashboardPage params={params} navigate={navigate} />
  }
  if (pathname === '/print/daily' || pathname === '/print/documents') {
    return <PrintDocumentsPage params={params} navigate={navigate} />
  }
  if (pathname === '/print/employees') {
    return <PrintEmployeesPage params={params} navigate={navigate} />
  }
  if (pathname === '/print/permits') {
    return <PrintPermitsPage navigate={navigate} />
  }

  let page: ReactNode
  if (pathname === '/daily') {
    page = <DailyPage navigate={navigate} params={params} />
  } else if (pathname === '/calendar') {
    page = <CalendarPage navigate={navigate} />
  } else if (pathname === '/audit') {
    page = <AuditPage navigate={navigate} />
  } else if (pathname === '/employees') {
    page = <EmployeesPage navigate={navigate} params={params} />
  } else if (pathname === '/permits') {
    page = <PermitsPage navigate={navigate} params={params} />
  } else if (pathname === '/settings') {
    page = <SettingsPage navigate={navigate} />
  } else if (pathname === '/') {
    page = <DashboardPage navigate={navigate} />
  } else {
    page = (
      <div className="page">
        <div className="not-found">
          <h1>الصفحة غير موجودة</h1>
          <p>الرابط الذي فتحته غير صحيح أو تم نقله.</p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => navigate('/')}
          >
            العودة إلى اللوحة
          </button>
        </div>
      </div>
    )
  }

  return (
    <AppShell pathname={pathname} navigate={navigate}>
      {page}
    </AppShell>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AppDataProvider>
          <NumeralsProvider>
            <RoutedApp />
          </NumeralsProvider>
        </AppDataProvider>
      </ThemeProvider>
    </ErrorBoundary>
  )
}
