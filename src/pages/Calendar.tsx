import { useMemo, useState } from 'react'
import { CoverageAlerts } from '../components/CoverageAlerts'
import { Icon } from '../components/Icon'
import { SnapshotDialog } from '../components/SnapshotDialog'
import { EmptyState, Pill, SectionCard } from '../components/ui'
import { getDaySummary } from '../lib/calc'
import {
  addDays,
  daysInMonth,
  formatShortDate,
  formatTimestamp,
  formatWithWeekday,
  monthName,
  todayISO,
  weekdayIndex,
} from '../lib/dates'
import { buildWhatsAppSummary, isSnapshotStale, shareWhatsApp } from '../lib/ops'
import { useAppData } from '../lib/store'
import type { DaySummary } from '../lib/types'

interface CalendarDay {
  date: string
  summary: DaySummary
  inMonth: boolean
}

const WEEKDAY_SHORT = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت']

export function CalendarPage({
  navigate,
}: {
  navigate: (to: string) => void
}) {
  const { data } = useAppData()
  const today = todayISO()
  const [month, setMonth] = useState(`${today.slice(0, 7)}-01`)
  const [selected, setSelected] = useState(today)
  const [snapshotOpen, setSnapshotOpen] = useState(false)
  const [showAllArchive, setShowAllArchive] = useState(false)
  const [notice, setNotice] = useState('')

  const snapshotByDate = useMemo(() => {
    const map = new Map<string, (typeof data.snapshots)[number]>()
    data.snapshots.forEach((snapshot) => map.set(snapshot.date, snapshot))
    return map
  }, [data.snapshots])

  const days = useMemo<CalendarDay[]>(() => {
    const first = month
    const count = daysInMonth(first)
    const leading = weekdayIndex(first)
    const cells: CalendarDay[] = []
    for (let index = 0; index < leading; index += 1) {
      const date = addDays(first, index - leading)
      cells.push({ date, summary: getDaySummary(data, date), inMonth: false })
    }
    for (let day = 0; day < count; day += 1) {
      const date = addDays(first, day)
      cells.push({ date, summary: getDaySummary(data, date), inMonth: true })
    }
    while (cells.length % 7 !== 0) {
      const date = addDays(cells[cells.length - 1].date, 1)
      cells.push({ date, summary: getDaySummary(data, date), inMonth: false })
    }
    return cells
  }, [data, month])

  const selectedSummary = useMemo(
    () => getDaySummary(data, selected),
    [data, selected],
  )
  const selectedSnapshot = snapshotByDate.get(selected)
  const selectedStale = selectedSnapshot
    ? isSnapshotStale(selectedSnapshot, data, selected)
    : false

  const archive = useMemo(
    () => [...data.snapshots].sort((a, b) => b.date.localeCompare(a.date)),
    [data.snapshots],
  )
  const visibleArchive = showAllArchive ? archive : archive.slice(0, 8)
  const monthLabel = `${monthName(month)} ${month.slice(0, 4)}`
  const approvedInMonth = days.filter(
    (day) => day.inMonth && snapshotByDate.has(day.date),
  ).length
  const alertsInMonth = days.filter(
    (day) => day.inMonth && day.summary.coverage.length > 0,
  ).length

  const goMonth = (offset: number) => {
    const next = addDays(month, offset < 0 ? -1 : 1)
    const nextMonth = `${next.slice(0, 7)}-01`
    setMonth(nextMonth)
    setSelected(
      nextMonth === `${today.slice(0, 7)}-01` ? today : nextMonth,
    )
  }

  const goToday = () => {
    setMonth(`${today.slice(0, 7)}-01`)
    setSelected(today)
  }

  const handleShare = async () => {
    const result = await shareWhatsApp(buildWhatsAppSummary(data, selected))
    if (result === 'copied') {
      setNotice('تم نسخ ملخص اليوم — أرسله في المحادثة التي تريدها.')
    } else if (result === 'whatsapp') {
      setNotice('فُتح واتساب مع ملخص اليوم، وتم نسخ النص كاحتياط.')
    }
  }

  return (
    <div className="page calendar-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">التقويم والأرشيف</p>
          <h1 className="page-title">تقويم التشغيل</h1>
          <p className="page-subtitle">
            نظرة شهرية على الحضور والإجازات والتغطية، مع أرشيف الكشوف المعتمدة.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => navigate('/audit')}
          >
            <Icon name="history" size={18} />
            سجل التعديلات
          </button>
          <button
            type="button"
            className="btn btn--outline"
            onClick={() =>
              navigate(
                `/print/documents?template=ops&date=${selected}&back=${encodeURIComponent(
                  '/calendar',
                )}`,
              )
            }
          >
            <Icon name="print" size={18} />
            طباعة اليوم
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

      <div className="calendar-shell">
        <section className="calendar-card" aria-label={`تقويم ${monthLabel}`}>
          <header className="calendar-head">
            <div className="calendar-head__title">
              <span className="calendar-head__icon">
                <Icon name="calendar" size={20} />
              </span>
              <div>
                <h2>{monthLabel}</h2>
                <p>
                  {approvedInMonth} كشف معتمد · {alertsInMonth} يوم بتنبيه تغطية
                </p>
              </div>
            </div>
            <div className="calendar-nav">
              <button
                type="button"
                className="icon-btn icon-btn--outline"
                onClick={() => goMonth(1)}
                aria-label="الشهر التالي"
              >
                <Icon name="chevron-left" size={18} />
              </button>
              <button type="button" className="btn btn--tiny btn--soft" onClick={goToday}>
                اليوم
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--outline"
                onClick={() => goMonth(-1)}
                aria-label="الشهر السابق"
              >
                <Icon name="chevron-right" size={18} />
              </button>
            </div>
          </header>

          <div className="calendar-weekdays" aria-hidden="true">
            {WEEKDAY_SHORT.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>

          <div className="calendar-grid">
            {days.map((day) => {
              const snapshot = snapshotByDate.get(day.date)
              const isToday = day.date === today
              const isSelected = day.date === selected
              const alerts = day.summary.coverage.length
              return (
                <button
                  type="button"
                  key={day.date}
                  className={[
                    'calendar-day',
                    day.inMonth ? '' : 'is-muted',
                    isToday ? 'is-today' : '',
                    isSelected ? 'is-selected' : '',
                    alerts ? 'has-alert' : '',
                    snapshot ? 'is-approved' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setSelected(day.date)}
                  aria-label={`${formatWithWeekday(day.date)} — حاضر ${day.summary.present}، إجازة ${day.summary.leave}`}
                >
                  <span className="calendar-day__top">
                    <span className="calendar-day__num">{Number(day.date.slice(8, 10))}</span>
                    {snapshot && (
                      <span className="calendar-day__check" title="كشف معتمد">
                        <Icon name="check" size={10} />
                      </span>
                    )}
                    {alerts > 0 && (
                      <span className="calendar-day__alert" title="تنبيه تغطية" />
                    )}
                  </span>
                  {day.inMonth && (
                    <span className="calendar-day__stats">
                      <span className="calendar-day__present">{day.summary.present}</span>
                      <span className="calendar-day__leave">{day.summary.leave}</span>
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          <footer className="calendar-legend">
            <span>
              <i className="calendar-legend__dot calendar-legend__dot--green" />
              حاضر
            </span>
            <span>
              <i className="calendar-legend__dot calendar-legend__dot--amber" />
              إجازة
            </span>
            <span>
              <i className="calendar-legend__dot calendar-legend__dot--rose" />
              تنبيه تغطية
            </span>
            <span>
              <i className="calendar-legend__dot calendar-legend__dot--check">
                <Icon name="check" size={9} />
              </i>
              معتمد
            </span>
          </footer>
        </section>

        <section className="calendar-day-panel" aria-label="تفاصيل اليوم المحدد">
          <header className="calendar-day-panel__head">
            <div>
              <p className="eyebrow">اليوم المحدد</p>
              <h2>{formatWithWeekday(selected)}</h2>
            </div>
            <Pill
              tone={
                selectedSnapshot
                  ? selectedStale
                    ? 'amber'
                    : 'green'
                  : 'neutral'
              }
            >
              {selectedSnapshot
                ? selectedStale
                  ? 'معتمد · به تغييرات'
                  : 'معتمد ومؤرشف'
                : 'غير معتمد'}
            </Pill>
          </header>

          <div className="calendar-kpis">
            <div>
              <span>حاضر</span>
              <strong>{selectedSummary.present}</strong>
            </div>
            <div>
              <span>إجازة</span>
              <strong>{selectedSummary.leave}</strong>
            </div>
            <div>
              <span>استثناءات</span>
              <strong>{selectedSummary.exceptions}</strong>
            </div>
            <div>
              <span>الإجمالي</span>
              <strong>{selectedSummary.total}</strong>
            </div>
          </div>

          {selectedSnapshot && (
            <p className="calendar-day-panel__meta">
              <Icon name="archive" size={14} />
              اعتُمد {formatTimestamp(selectedSnapshot.createdAt)}
              {selectedSnapshot.actor ? ` بواسطة ${selectedSnapshot.actor}` : ''}
              {selectedSnapshot.note ? ` — «${selectedSnapshot.note}»` : ''}
            </p>
          )}

          <CoverageAlerts alerts={selectedSummary.coverage} compact />

          <div className="calendar-day-panel__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => navigate(`/daily?date=${selected}`)}
            >
              <Icon name="table" size={17} />
              فتح الكشف
            </button>
            <button
              type="button"
              className="btn btn--outline"
              onClick={() => setSnapshotOpen(true)}
            >
              <Icon name={selectedSnapshot ? 'refresh' : 'archive'} size={17} />
              {selectedSnapshot ? 'مراجعة الاعتماد' : 'اعتماد اليوم'}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={handleShare}
            >
              <Icon name="share" size={17} />
              واتساب
            </button>
          </div>
        </section>
      </div>

      <SectionCard
        title="أرشيف الكشوف المعتمدة"
        subtitle={`${archive.length} كشفًا محفوظًا · آخر ${daysInMonth(month)} يومًا في التقويم`}
        action={
          archive.length > 8 ? (
            <button
              type="button"
              className="link-btn"
              onClick={() => setShowAllArchive((value) => !value)}
            >
              {showAllArchive ? 'عرض أقل' : `عرض الكل (${archive.length})`}
            </button>
          ) : undefined
        }
      >
        {archive.length ? (
          <ul className="archive-list">
            {visibleArchive.map((snapshot) => (
              <li key={snapshot.id}>
                <button
                  type="button"
                  className="archive-row"
                  onClick={() => {
                    setSelected(snapshot.date)
                    setMonth(`${snapshot.date.slice(0, 7)}-01`)
                    setSnapshotOpen(true)
                  }}
                >
                  <span className="archive-row__date">
                    <strong>{formatShortDate(snapshot.date)}</strong>
                    <small>{formatTimestamp(snapshot.createdAt)}</small>
                  </span>
                  <span className="archive-row__counts">
                    <span className="archive-row__present">
                      {snapshot.counts.present} حاضر
                    </span>
                    <span className="archive-row__leave">
                      {snapshot.counts.leave} إجازة
                    </span>
                    {snapshot.coverage.length > 0 && (
                      <span className="archive-row__alert">
                        {snapshot.coverage.length} تنبيه
                      </span>
                    )}
                  </span>
                  <span className="archive-row__meta">
                    {snapshot.exceptions > 0
                      ? `${snapshot.exceptions} استثناء`
                      : snapshot.actor || 'معتمد'}
                  </span>
                  <Icon name="chevron-left" size={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon="archive"
            title="لا يوجد أرشيف بعد"
            text="اعتمد كشف أي يوم من التقويم أو من صفحة الحضور اليومي ليظهر هنا."
            action={
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => navigate(`/daily?date=${selected}`)}
              >
                فتح كشف اليوم
              </button>
            }
          />
        )}
      </SectionCard>

      <SnapshotDialog
        open={snapshotOpen}
        date={selected}
        onClose={() => setSnapshotOpen(false)}
        onDone={setNotice}
      />
    </div>
  )
}
