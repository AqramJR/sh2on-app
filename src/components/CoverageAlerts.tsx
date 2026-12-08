import { Icon } from './Icon'
import type { CoverageAlert } from '../lib/types'

export function CoverageAlerts({
  alerts,
  title = 'تنبيه تغطية الخدمات',
  compact = false,
}: {
  alerts: CoverageAlert[]
  title?: string
  compact?: boolean
}) {
  if (!alerts.length) return null

  return (
    <section
      className={`coverage-alert ${compact ? 'coverage-alert--compact' : ''}`.trim()}
      aria-label={title}
    >
      <header className="coverage-alert__head">
        <span className="coverage-alert__icon" aria-hidden="true">
          <Icon name="alert" size={19} />
        </span>
        <div className="coverage-alert__intro">
          <strong>{title}</strong>
          <p>
            {alerts.length === 1
              ? 'خدمة واحدة تحت الحد الأدنى للحضور.'
              : `${alerts.length} خدمات تحت الحد الأدنى للحضور.`}
          </p>
        </div>
        <span className="coverage-alert__count">{alerts.length}</span>
      </header>
      <ul className="coverage-alert__list">
        {alerts.map((alert) => (
          <li key={alert.service} className="coverage-alert__row">
            <span className="coverage-alert__service">{alert.service}</span>
            <span className="coverage-alert__numbers">
              حاضر <strong>{alert.present}</strong> من الحد{' '}
              <strong>{alert.minimum}</strong>
            </span>
            <span className="coverage-alert__gap">ناقص {alert.gap}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
