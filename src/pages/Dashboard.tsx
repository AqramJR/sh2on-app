import { useMemo, useState } from 'react'
import { CoverageAlerts } from '../components/CoverageAlerts'
import { ExceptionDialog } from '../components/ExceptionDialog'
import { Icon } from '../components/Icon'
import { InstallBanner } from '../components/InstallBanner'
import { SnapshotDialog, SnapshotStatus } from '../components/SnapshotDialog'
import {
  DateNavigator,
  SectionCard,
  StatusBadge,
} from '../components/ui'
import { getDashboardData, isUnassignedService } from '../lib/calc'
import {
  formatFullDate,
  formatShortDate,
  todayISO,
  weekdayName,
} from '../lib/dates'
import { buildWhatsAppSummary, shareWhatsApp } from '../lib/ops'
import { useAppData } from '../lib/store'
import { UNASSIGNED_SERVICE } from '../lib/types'

export function DashboardPage({
  navigate,
}: {
  navigate: (to: string) => void
}) {
  const { data } = useAppData()
  const [date, setDate] = useState(todayISO())
  const [service, setService] = useState('')
  const [snapshotOpen, setSnapshotOpen] = useState(false)
  const [exceptionOpen, setExceptionOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const dashboard = useMemo(
    () => getDashboardData(data, date, service),
    [data, date, service],
  )

  const handleShare = async () => {
    const result = await shareWhatsApp(buildWhatsAppSummary(data, date))
    if (result === 'copied') {
      setNotice('تم نسخ ملخص اليوم — أرسله في المحادثة التي تريدها.')
    } else if (result === 'whatsapp') {
      setNotice('فُتح واتساب مع ملخص اليوم، وتم نسخ النص كاحتياط.')
    }
  }

  const serviceOptions = useMemo(() => {
    const names = new Set<string>(data.settings.services)
    data.employees.forEach((employee) => {
      if (!isUnassignedService(employee.service)) {
        names.add(employee.service)
      }
    })
    return [...names].sort((a, b) => a.localeCompare(b, 'ar'))
  }, [data.settings.services, data.employees])

  const printUrl = `/print/dashboard?date=${date}${service ? `&service=${encodeURIComponent(service)}` : ''}`
  const presentPercent = dashboard.total
    ? Math.round((dashboard.present / dashboard.total) * 100)
    : 0

  return (
    <div className="page dashboard-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">متابعة التشغيل اليومي</p>
          <h1 className="page-title">لوحة المتابعة</h1>
          <p className="page-subtitle">
            {formatFullDate(date)} — الحالة محسوبة تلقائيًا من الدورات والأذونات.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn--outline"
            onClick={handleShare}
          >
            <Icon name="share" size={18} />
            ملخص واتساب
          </button>
          <button
            type="button"
            className="btn btn--outline"
            onClick={() => navigate(printUrl)}
          >
            <Icon name="print" size={18} />
            طباعة اللوحة
          </button>
        </div>
      </div>

      {notice && (
        <div className="inline-alert inline-alert--success">
          <Icon name="check" size={17} />
          <span>{notice}</span>
          <button
            type="button"
            className="inline-alert__close"
            onClick={() => setNotice('')}
            aria-label="إغلاق التنبيه"
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      )}

      <div className="control-bar">
        <DateNavigator date={date} onChange={setDate} />
        <div className="control-bar__filters">
          <label className="select-wrap">
            <Icon name="filter" size={17} />
            <select
              value={service}
              onChange={(event) => setService(event.target.value)}
              aria-label="تصفية حسب الخدمة"
            >
              <option value="">كل الخدمات</option>
              {serviceOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card stat-card--ink">
          <span className="stat-card__icon">
            <Icon name="users" size={20} />
          </span>
          <span className="stat-card__label">إجمالي الأفراد</span>
          <strong className="stat-card__value">{dashboard.total}</strong>
          <span className="stat-card__hint">
            {service || 'كل الخدمات والدفعات'}
          </span>
        </div>
        <div className="stat-card stat-card--green">
          <span className="stat-card__icon">
            <Icon name="check" size={20} />
          </span>
          <span className="stat-card__label">حاضر</span>
          <strong className="stat-card__value">{dashboard.present}</strong>
          <span className="stat-card__hint">{presentPercent}% من الإجمالي</span>
        </div>
        <div className="stat-card stat-card--amber">
          <span className="stat-card__icon">
            <Icon name="calendar" size={20} />
          </span>
          <span className="stat-card__label">في إجازة</span>
          <strong className="stat-card__value">{dashboard.leave}</strong>
          <span className="stat-card__hint">حسب تاريخ المتابعة</span>
        </div>
        <div className="stat-card stat-card--slate">
          <span className="stat-card__icon">
            <Icon name="filter" size={20} />
          </span>
          <span className="stat-card__label">تحت التوزيع</span>
          <strong className="stat-card__value">{dashboard.unassigned}</strong>
          <span className="stat-card__hint">
            {dashboard.unscheduled > 0
              ? `${dashboard.unscheduled} غير مجدول`
              : 'كل الأفراد مجدولون'}
          </span>
        </div>
      </div>

      <SnapshotStatus
        date={date}
        onOpen={() => setSnapshotOpen(true)}
        onShare={handleShare}
      />

      <CoverageAlerts alerts={dashboard.coverage} />

      <InstallBanner onOpenGuide={() => navigate('/settings')} />

      <div className="movement-grid">
        <section className="movement movement--leave">
          <header className="movement__head">
            <span className="movement__icon">
              <Icon name="arrow-down" size={20} />
            </span>
            <div>
              <h2 className="movement__title">نازلين إجازة النهاردة</h2>
              <p className="movement__subtitle">تبدأ إجازتهم في هذا التاريخ</p>
            </div>
            <strong className="movement__count">
              {dashboard.leavingToday.length}
            </strong>
          </header>
          {dashboard.leavingToday.length ? (
            <ul className="movement__list">
              {dashboard.leavingToday.slice(0, 4).map((calc) => (
                <li key={calc.employee.id}>
                  <button
                    type="button"
                    className="movement__person"
                    onClick={() => navigate(`/employees?edit=${calc.employee.id}`)}
                  >
                    <span className="movement__avatar">
                      {calc.employee.name.slice(0, 1)}
                    </span>
                    <span className="movement__info">
                      <span className="movement__name">{calc.employee.name}</span>
                      <span className="movement__meta">
                        {calc.employee.service || UNASSIGNED_SERVICE}
                        {calc.returnDate
                          ? ` · عودة ${formatShortDate(calc.returnDate)}`
                          : ''}
                      </span>
                    </span>
                    <Icon name="chevron-left" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="movement__empty">لا توجد إجازات تبدأ اليوم.</p>
          )}
          {dashboard.leavingToday.length > 4 && (
            <button
              type="button"
              className="movement__more"
              onClick={() => navigate(`/daily?date=${date}`)}
            >
              عرض {dashboard.leavingToday.length - 4} أسماء أخرى
            </button>
          )}
        </section>

        <section className="movement movement--return">
          <header className="movement__head">
            <span className="movement__icon">
              <Icon name="arrow-up" size={20} />
            </span>
            <div>
              <h2 className="movement__title">راجعين النهاردة</h2>
              <p className="movement__subtitle">يعودون للعمل في هذا التاريخ</p>
            </div>
            <strong className="movement__count">
              {dashboard.returningToday.length}
            </strong>
          </header>
          {dashboard.returningToday.length ? (
            <ul className="movement__list">
              {dashboard.returningToday.slice(0, 4).map((calc) => (
                <li key={calc.employee.id}>
                  <button
                    type="button"
                    className="movement__person"
                    onClick={() => navigate(`/employees?edit=${calc.employee.id}`)}
                  >
                    <span className="movement__avatar">
                      {calc.employee.name.slice(0, 1)}
                    </span>
                    <span className="movement__info">
                      <span className="movement__name">{calc.employee.name}</span>
                      <span className="movement__meta">
                        {calc.employee.service || UNASSIGNED_SERVICE}
                        {calc.nextLeave
                          ? ` · إجازة ${formatShortDate(calc.nextLeave)}`
                          : ''}
                      </span>
                    </span>
                    <Icon name="chevron-left" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="movement__empty">لا توجد عودة للعمل اليوم.</p>
          )}
          {dashboard.returningToday.length > 4 && (
            <button
              type="button"
              className="movement__more"
              onClick={() => navigate(`/daily?date=${date}`)}
            >
              عرض {dashboard.returningToday.length - 4} أسماء أخرى
            </button>
          )}
        </section>
      </div>

      <SectionCard
        title="حالة الدفعات"
        subtitle={`دورات الأمن الثلاث — عمل ${data.settings.batches.workDays} يومًا وإجازة ${data.settings.batches.leaveDays} أيام`}
        action={
          <button
            type="button"
            className="link-btn"
            onClick={() => navigate('/daily')}
          >
            الحضور اليومي
          </button>
        }
      >
        <div className="batch-grid">
          {dashboard.batches.map((batch) => (
            <button
              type="button"
              key={batch.batch}
              className={`batch-card batch-card--${batch.batch}`}
              onClick={() => navigate(`/daily?date=${date}`)}
            >
              <span className="batch-card__top">
                <span className="batch-card__label">{batch.label}</span>
                <span className="batch-card__count">{batch.total}</span>
              </span>
              <StatusBadge status={batch.status} label={batch.statusLabel} />
              <span className="batch-card__split">
                <span>{batch.present} حاضر</span>
                <span>{batch.leave} إجازة</span>
              </span>
              {batch.nextChange && (
                <span className="batch-card__next">
                  {batch.nextChangeLabel}: {formatShortDate(batch.nextChange)}
                </span>
              )}
            </button>
          ))}
          {!dashboard.batches.length && (
            <p className="muted-text">لا توجد دفعات ضمن هذا الفلتر.</p>
          )}
        </div>
      </SectionCard>

      <SectionCard
        title="ملخص الخدمات"
        subtitle={
          service
            ? `الفلتر الحالي: ${service}`
            : `${dashboard.services.length} خدمة / موقع`
        }
        action={
          service ? (
            <button
              type="button"
              className="link-btn"
              onClick={() => setService('')}
            >
              عرض الكل
            </button>
          ) : (
            <span className="card__legend">
              <span className="card__legend-dot card__legend-dot--green" /> حاضر
              <span className="card__legend-dot card__legend-dot--amber" /> إجازة
            </span>
          )
        }
      >
        <div className="service-table">
          <div className="service-table__head">
            <span>الخدمة</span>
            <span>الإجمالي</span>
            <span>حاضر</span>
            <span>إجازة</span>
            <span className="service-table__bar-head">التوزيع</span>
          </div>
          {dashboard.services.map((summary) => {
            const presentWidth = summary.total
              ? (summary.present / summary.total) * 100
              : 0
            const leaveWidth = summary.total
              ? (summary.leave / summary.total) * 100
              : 0
            return (
              <button
                type="button"
                key={summary.service}
                className={`service-row ${service === summary.service ? 'is-active' : ''}`}
                onClick={() =>
                  setService(service === summary.service ? '' : summary.service)
                }
              >
                <span className="service-row__name">{summary.service}</span>
                <span className="service-row__num">{summary.total}</span>
                <span className="service-row__num service-row__num--green">
                  {summary.present}
                </span>
                <span className="service-row__num service-row__num--amber">
                  {summary.leave}
                </span>
                <span className="service-row__bar">
                  <span
                    className="service-row__bar-present"
                    style={{ width: `${presentWidth}%` }}
                  />
                  <span
                    className="service-row__bar-leave"
                    style={{ width: `${leaveWidth}%` }}
                  />
                </span>
              </button>
            )
          })}
          {!dashboard.services.length && (
            <p className="muted-text">لا توجد بيانات ضمن هذا الفلتر.</p>
          )}
        </div>
      </SectionCard>

      <div className="dashboard-bottom">
        <SectionCard
          title="حركة الأيام القادمة"
          subtitle="اضغط على أي يوم لعرض حالته"
        >
          <div className="lookahead">
            {dashboard.lookahead.slice(1).map((day) => (
              <button
                type="button"
                key={day.date}
                className="lookahead__row"
                onClick={() => setDate(day.date)}
              >
                <span className="lookahead__day">
                  <span className="lookahead__weekday">{weekdayName(day.date)}</span>
                  <span className="lookahead__date">{formatShortDate(day.date)}</span>
                </span>
                <span className="lookahead__stats">
                  <span className="lookahead__stat lookahead__stat--leave">
                    <Icon name="arrow-down" size={14} />
                    {day.leaving.length} نازل
                  </span>
                  <span className="lookahead__stat lookahead__stat--return">
                    <Icon name="arrow-up" size={14} />
                    {day.returning.length} راجع
                  </span>
                </span>
              </button>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="إجراءات سريعة" subtitle="أكثر المهام استخدامًا">
          <div className="quick-actions">
            <button
              type="button"
              className="quick-action"
              onClick={() => navigate('/employees?new=1')}
            >
              <span className="quick-action__icon quick-action__icon--green">
                <Icon name="plus" size={20} />
              </span>
              <span>
                <strong>إضافة فرد</strong>
                <small>فرد جديد أو خدمة مساندة</small>
              </span>
            </button>
            <button
              type="button"
              className="quick-action"
              onClick={() => navigate('/permits?new=1')}
            >
              <span className="quick-action__icon quick-action__icon--amber">
                <Icon name="permit" size={20} />
              </span>
              <span>
                <strong>تسجيل إذن</strong>
                <small>إذن خدمات أو مأمورية</small>
              </span>
            </button>
            <button
              type="button"
              className="quick-action"
              onClick={() => navigate(`/daily?date=${date}`)}
            >
              <span className="quick-action__icon quick-action__icon--blue">
                <Icon name="print" size={20} />
              </span>
              <span>
                <strong>طباعة الحضور</strong>
                <small>تنسيق A4 جاهز للطباعة</small>
              </span>
            </button>
            <button
              type="button"
              className="quick-action"
              onClick={() => setExceptionOpen(true)}
            >
              <span className="quick-action__icon quick-action__icon--amber">
                <Icon name="bolt" size={20} />
              </span>
              <span>
                <strong>استثناء يومي</strong>
                <small>حضور أو إجازة ليوم واحد</small>
              </span>
            </button>
            <button
              type="button"
              className="quick-action"
              onClick={() => navigate('/calendar')}
            >
              <span className="quick-action__icon quick-action__icon--blue">
                <Icon name="calendar" size={20} />
              </span>
              <span>
                <strong>تقويم الشهر</strong>
                <small>الحضور والتغطية والأرشيف</small>
              </span>
            </button>
            <button
              type="button"
              className="quick-action"
              onClick={() => navigate('/audit')}
            >
              <span className="quick-action__icon quick-action__icon--green">
                <Icon name="history" size={20} />
              </span>
              <span>
                <strong>سجل التعديلات</strong>
                <small>مراجعة وتراجع عن الإجراءات</small>
              </span>
            </button>
          </div>
        </SectionCard>
      </div>

      <SnapshotDialog
        open={snapshotOpen}
        date={date}
        onClose={() => setSnapshotOpen(false)}
        onDone={setNotice}
      />
      <ExceptionDialog
        open={exceptionOpen}
        date={date}
        onClose={() => setExceptionOpen(false)}
        onDone={setNotice}
      />
    </div>
  )
}
