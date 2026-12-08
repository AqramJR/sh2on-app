import { useEffect, useId, useRef } from 'react'
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { addDays, formatFullDate, formatShortDate, todayISO } from '../lib/dates'
import type { EmployeeStatus } from '../lib/types'
import { Icon } from './Icon'
import type { IconName } from './Icon'

const STATUS_TONES: Record<
  EmployeeStatus | 'mixed',
  { label: string; tone: string }
> = {
  present: { label: 'حاضر', tone: 'green' },
  leave: { label: 'في إجازة', tone: 'amber' },
  unassigned: { label: 'تحت التوزيع', tone: 'slate' },
  unscheduled: { label: 'غير مجدول', tone: 'rose' },
  mixed: { label: 'مختلط', tone: 'blue' },
}

export function StatusBadge({
  status,
  label,
  className = '',
}: {
  status: EmployeeStatus | 'mixed'
  label?: string
  className?: string
}) {
  const meta = STATUS_TONES[status]
  return (
    <span className={`badge badge--${meta.tone} ${className}`.trim()}>
      <span className="badge__dot" aria-hidden="true" />
      {label ?? meta.label}
    </span>
  )
}

export function Pill({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode
  tone?: 'neutral' | 'green' | 'amber' | 'blue' | 'rose' | 'gold'
  className?: string
}) {
  return (
    <span className={`pill pill--${tone} ${className}`.trim()}>{children}</span>
  )
}

export function IconButton({
  icon,
  label,
  onClick,
  variant = 'ghost',
  disabled,
  type = 'button',
}: {
  icon: IconName
  label: string
  onClick?: () => void
  variant?: 'ghost' | 'solid' | 'outline'
  disabled?: boolean
  type?: 'button' | 'submit'
}) {
  return (
    <button
      type={type}
      className={`icon-btn icon-btn--${variant}`}
      onClick={onClick}
      aria-label={label}
      title={label}
      disabled={disabled}
    >
      <Icon name={icon} size={19} />
    </button>
  )
}

export function SectionCard({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: ReactNode
  subtitle?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`card ${className}`.trim()}>
      {(title || action) && (
        <header className="card__head">
          <div>
            {title && <h2 className="card__title">{title}</h2>}
            {subtitle && <p className="card__subtitle">{subtitle}</p>}
          </div>
          {action && <div className="card__action">{action}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function EmptyState({
  icon = 'sparkles',
  title,
  text,
  action,
}: {
  icon?: IconName
  title: string
  text?: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <span className="empty__icon">
        <Icon name={icon} size={26} />
      </span>
      <p className="empty__title">{title}</p>
      {text && <p className="empty__text">{text}</p>}
      {action}
    </div>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'ابحث بالاسم…',
  label = 'بحث',
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  label?: string
}) {
  return (
    <div className="search">
      <Icon name="search" size={18} className="search__icon" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="search__input"
      />
      {value && (
        <button
          type="button"
          className="search__clear"
          onClick={() => onChange('')}
          aria-label="مسح البحث"
        >
          <Icon name="close" size={15} />
        </button>
      )}
    </div>
  )
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: string; count?: number }[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
}) {
  return (
    <div className="segmented" role="tablist" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          className={`segmented__item ${value === option.value ? 'is-active' : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {typeof option.count === 'number' && (
            <span className="segmented__count">{option.count}</span>
          )}
        </button>
      ))}
    </div>
  )
}

export function DateNavigator({
  date,
  onChange,
  compact = false,
}: {
  date: string
  onChange: (date: string) => void
  compact?: boolean
}) {
  const isToday = date === todayISO()
  return (
    <div className={`date-nav ${compact ? 'date-nav--compact' : ''}`.trim()}>
      <button
        type="button"
        className="date-nav__arrow"
        onClick={() => onChange(addDays(date, -1))}
        aria-label="اليوم السابق"
      >
        <Icon name="chevron-right" size={18} />
      </button>
      <label className="date-nav__center">
        <span className="date-nav__label">تاريخ المتابعة</span>
        <span className="date-nav__value">{formatFullDate(date)}</span>
        <span className="date-nav__short">{formatShortDate(date)}</span>
        <input
          type="date"
          value={date}
          onChange={(event) => {
            if (event.target.value) onChange(event.target.value)
          }}
          className="date-nav__input"
          aria-label="اختيار تاريخ المتابعة"
        />
      </label>
      <button
        type="button"
        className="date-nav__arrow"
        onClick={() => onChange(addDays(date, 1))}
        aria-label="اليوم التالي"
      >
        <Icon name="chevron-left" size={18} />
      </button>
      {!compact && (
        <button
          type="button"
          className={`btn btn--tiny ${isToday ? 'btn--soft' : 'btn--outline'}`}
          onClick={() => onChange(todayISO())}
          disabled={isToday}
        >
          اليوم
        </button>
      )}
    </div>
  )
}

export function FormField({
  label,
  hint,
  error,
  required,
  children,
  className = '',
}: {
  label: string
  hint?: string
  error?: string | null
  required?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <label className={`field ${className}`.trim()}>
      <span className="field__label">
        {label}
        {required && <span className="field__required">*</span>}
      </span>
      {children}
      {hint && !error && <span className="field__hint">{hint}</span>}
      {error && <span className="field__error">{error}</span>}
    </label>
  )
}

export function TextInput({
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`input ${className}`.trim()} {...props} />
}

export function SelectInput({
  className = '',
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`input select ${className}`.trim()} {...props}>
      {children}
    </select>
  )
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'normal',
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  size?: 'normal' | 'wide'
}) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const timer = window.setTimeout(() => closeRef.current?.focus(), 60)
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.clearTimeout(timer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!open) return null

  return createPortal(
    <div className="modal-overlay" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <div
        className={`modal modal--${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="modal__head">
          <div>
            <h2 id={titleId} className="modal__title">{title}</h2>
            {subtitle && <p className="modal__subtitle">{subtitle}</p>}
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn icon-btn--ghost"
            onClick={onClose}
            aria-label="إغلاق"
          >
            <Icon name="close" size={20} />
          </button>
        </header>
        <div className="modal__body">{children}</div>
        {footer && <footer className="modal__footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

export function Spinner({ label = 'جارٍ التحميل' }: { label?: string }) {
  return (
    <span className="spinner-wrap">
      <span className="spinner" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  )
}
