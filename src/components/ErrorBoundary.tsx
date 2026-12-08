import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Icon } from './Icon'

interface State {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'خطأ غير معروف',
    }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('App error', error, info)
  }

  private reload = () => {
    window.location.reload()
  }

  private resetLocal = () => {
    const confirmed = window.confirm(
      'سيتم مسح النسخة المحلية وإعادة تحميل البيانات الأصلية. هل أنت متأكد؟',
    )
    if (!confirmed) return
    localStorage.removeItem('sh2on.leave.state.v1')
    window.location.reload()
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div className="error-screen">
        <div className="error-screen__card">
          <span className="error-screen__icon">
            <Icon name="alert" size={30} />
          </span>
          <h1>حدث خطأ غير متوقع</h1>
          <p>
            يمكنك إعادة تحميل التطبيق. إذا تكرر الخطأ، مسح النسخة المحلية يعيد
            البيانات الأصلية، لكنه سيحذف أي تعديلات غير متزامنة.
          </p>
          <code className="error-screen__code">{this.state.message}</code>
          <div className="error-screen__actions">
            <button type="button" className="btn btn--primary" onClick={this.reload}>
              إعادة التحميل
            </button>
            <button
              type="button"
              className="btn btn--danger-ghost"
              onClick={this.resetLocal}
            >
              مسح النسخة المحلية
            </button>
          </div>
        </div>
      </div>
    )
  }
}
