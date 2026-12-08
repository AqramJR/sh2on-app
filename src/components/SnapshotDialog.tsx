import { useEffect, useMemo, useRef, useState } from 'react'
import { CoverageAlerts } from './CoverageAlerts'
import { Icon } from './Icon'
import { Modal, Pill } from './ui'
import { formatShortDate, formatTimestamp, formatWithWeekday } from '../lib/dates'
import { getDayReport, isSnapshotStale } from '../lib/ops'
import { isSheetWriteConfigured } from '../lib/sheetWrite'
import type { SheetWriteResult } from '../lib/sheetWrite'
import { useAppData } from '../lib/store'
import type { DailySnapshot } from '../lib/types'

export function SnapshotStatus({
  date,
  onOpen,
  onShare,
}: {
  date: string
  onOpen: () => void
  onShare: () => void
}) {
  const { data } = useAppData()
  const snapshot = data.snapshots.find((item) => item.date === date)
  const stale = snapshot ? isSnapshotStale(snapshot, data, date) : false

  return (
    <section className="snapshot-bar" aria-label="حالة اعتماد كشف اليوم">
      <span
        className={`snapshot-bar__icon ${snapshot ? 'is-approved' : ''} ${
          stale ? 'is-stale' : ''
        }`.trim()}
      >
        <Icon name={snapshot ? (stale ? 'alert' : 'check') : 'archive'} size={20} />
      </span>
      <div className="snapshot-bar__body">
        <strong>
          {snapshot
            ? stale
              ? 'كشف اليوم معتمد لكن به تغييرات جديدة'
              : 'كشف اليوم معتمد ومؤرشف'
            : 'كشف اليوم غير معتمد بعد'}
        </strong>
        <p>
          {snapshot
            ? `آخر اعتماد ${formatTimestamp(snapshot.createdAt)} · حاضر ${snapshot.counts.present} · إجازة ${snapshot.counts.leave}${
                snapshot.coverage.length
                  ? ` · ${snapshot.coverage.length} تنبيه تغطية`
                  : ''
              }`
            : 'اعتمد الكشف لحفظ صورة ثابتة ومشاركتها عبر واتساب.'}
        </p>
      </div>
      <div className="snapshot-bar__actions">
        <button type="button" className="btn btn--tiny btn--outline" onClick={onShare}>
          <Icon name="share" size={16} />
          واتساب
        </button>
        <button type="button" className="btn btn--tiny btn--primary" onClick={onOpen}>
          <Icon name={snapshot ? 'refresh' : 'archive'} size={16} />
          {snapshot ? 'مراجعة' : 'اعتماد'}
        </button>
      </div>
    </section>
  )
}

export function SnapshotDialog({
  open,
  date,
  onClose,
  onDone,
}: {
  open: boolean
  date: string
  onClose: () => void
  onDone?: (message: string) => void
}) {
  const { data, approveDay, deleteSnapshot, sheetWriteConfig, sendDayToSheet } =
    useAppData()
  const snapshot = useMemo<DailySnapshot | undefined>(
    () => data.snapshots.find((item) => item.date === date),
    [data.snapshots, date],
  )
  const report = useMemo(
    () => (open ? getDayReport(data, date) : null),
    [data, date, open],
  )
  const stale = useMemo(
    () => (snapshot ? isSnapshotStale(snapshot, data, date) : false),
    [snapshot, data, date],
  )
  const [note, setNote] = useState(snapshot?.note ?? '')
  const [feedback, setFeedback] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [approving, setApproving] = useState(false)
  const [writeBusy, setWriteBusy] = useState(false)
  const [writeResult, setWriteResult] = useState<SheetWriteResult | null>(null)
  const writeResultRef = useRef<HTMLDivElement>(null)
  const configured = isSheetWriteConfigured(sheetWriteConfig)
  const autoTargets = [
    sheetWriteConfig.autoDaily ? 'سجل الحضور اليومي' : '',
    sheetWriteConfig.autoSnapshot ? 'الكشوف المعتمدة' : '',
  ]
    .filter(Boolean)
    .join(' + ')
  const autoEnabled = configured && Boolean(autoTargets)

  useEffect(() => {
    if (!open) return
    setNote(snapshot?.note ?? '')
    setFeedback('')
    setConfirmDelete(false)
    setApproving(false)
    setWriteBusy(false)
    setWriteResult(null)
    // Only reset when the dialog opens for a date; approving in place must keep
    // the success message visible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, date])

  // Approval closes over a long dialog; bring the best-effort sheet result into
  // view so a failed write is not silently left below the fold.
  useEffect(() => {
    if (!writeResult) return
    const timer = window.setTimeout(() => {
      writeResultRef.current?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [writeResult])

  const handleApprove = async () => {
    if (approving || writeBusy) return
    setApproving(true)
    setWriteResult(null)
    setFeedback(
      snapshot ? 'تم تحديث اعتماد الكشف بنجاح.' : 'تم اعتماد الكشف وأرشفته بنجاح.',
    )
    onDone?.(
      snapshot ? 'تم تحديث اعتماد الكشف.' : 'تم اعتماد الكشف وأرشفته.',
    )
    try {
      const result = await approveDay(date, note)
      if (result) setWriteResult(result)
    } catch {
      setWriteResult({
        ok: false,
        mode: 'both',
        at: new Date().toISOString(),
        message:
          'تم الاعتماد في التطبيق، لكن حدث خطأ غير متوقع أثناء محاولة الإرسال إلى Google Sheets.',
      })
    } finally {
      setApproving(false)
    }
  }

  const handleSheetSend = async () => {
    if (!snapshot || stale || writeBusy || approving) return
    setWriteBusy(true)
    setWriteResult(null)
    try {
      const result = await sendDayToSheet(date, 'both')
      setWriteResult(result)
    } catch {
      setWriteResult({
        ok: false,
        mode: 'both',
        at: new Date().toISOString(),
        message:
          'تعذر إرسال الكشف إلى Google Sheets. أعد المحاولة؛ الاعتماد محفوظ في التطبيق.',
      })
    } finally {
      setWriteBusy(false)
    }
  }

  const handleDelete = () => {
    if (!snapshot) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    deleteSnapshot(snapshot.id)
    setConfirmDelete(false)
    setFeedback('تم حذف الكشف من الأرشيف — يمكن التراجع من سجل التعديلات.')
    onDone?.('تم حذف الكشف من الأرشيف.')
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="اعتماد وأرشفة كشف اليوم"
      subtitle={formatWithWeekday(date)}
      size="wide"
      footer={
        <>
          <div className="modal__actions-group">
            {snapshot && (
              <button
                type="button"
                className="btn btn--danger-ghost"
                onClick={handleDelete}
                onBlur={() => setConfirmDelete(false)}
                disabled={approving || writeBusy}
              >
                <Icon name="trash" size={17} />
                {confirmDelete ? 'تأكيد حذف الأرشيف' : 'حذف من الأرشيف'}
              </button>
            )}
          </div>
          <div className="modal__actions-group">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              إغلاق
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void handleApprove()}
              disabled={approving || writeBusy}
            >
              <Icon name="archive" size={17} />
              {approving
                ? autoEnabled
                  ? 'جارٍ الاعتماد والإرسال…'
                  : 'جارٍ الاعتماد…'
                : snapshot
                  ? 'تحديث الاعتماد'
                  : 'اعتماد الكشف'}
            </button>
          </div>
        </>
      }
    >
      <div className="snapshot-status">
        <div className="snapshot-status__main">
          <span
            className={`snapshot-status__icon ${snapshot ? 'is-approved' : ''}`}
          >
            <Icon name={snapshot ? 'check' : 'clock'} size={20} />
          </span>
          <div>
            <strong>{snapshot ? 'الكشف معتمد ومؤرشف' : 'الكشف غير معتمد بعد'}</strong>
            <p>
              {snapshot
                ? `اعتُمد ${formatTimestamp(snapshot.createdAt)}${
                    snapshot.actor ? ` بواسطة ${snapshot.actor}` : ''
                  }`
                : 'الاعتماد يحفظ صورة ثابتة من الحاضرين والإجازات والتغطية.'}
            </p>
          </div>
        </div>
        <Pill tone={stale ? 'amber' : snapshot ? 'green' : 'neutral'}>
          {stale ? 'يوجد تغيير بعد الاعتماد' : snapshot ? 'محدّث' : 'بانتظار الاعتماد'}
        </Pill>
      </div>

      {stale && (
        <div className="inline-alert inline-alert--warning">
          <Icon name="alert" size={17} />
          <span>
            تغيّرت البيانات بعد الاعتماد. حدّث الاعتماد ليحفظ الأرشيف الحالة
            الحالية.
          </span>
        </div>
      )}

      {report && (
        <>
          <div className="snapshot-counts">
            <div className="snapshot-counts__item">
              <span>الإجمالي</span>
              <strong>{report.summary.total}</strong>
            </div>
            <div className="snapshot-counts__item snapshot-counts__item--green">
              <span>حاضر</span>
              <strong>{report.summary.present}</strong>
            </div>
            <div className="snapshot-counts__item snapshot-counts__item--amber">
              <span>إجازة</span>
              <strong>{report.summary.leave}</strong>
            </div>
            <div className="snapshot-counts__item">
              <span>تحت التوزيع</span>
              <strong>{report.summary.unassigned}</strong>
            </div>
            <div className="snapshot-counts__item">
              <span>استثناءات</span>
              <strong>{report.exceptionRows.length}</strong>
            </div>
          </div>

          <CoverageAlerts alerts={report.summary.coverage} />

          <div className="snapshot-section">
            <div className="snapshot-section__head">
              <h3>الإجازات في الكشف</h3>
              <span>{report.leave.length}</span>
            </div>
            {report.leave.length ? (
              <ul className="snapshot-leave">
                {report.leave.map((calc) => (
                  <li key={calc.employee.id}>
                    <span className="snapshot-leave__name">
                      {calc.employee.name}
                      {calc.isException && (
                        <span className="tag tag--amber">استثناء</span>
                      )}
                    </span>
                    <span className="snapshot-leave__meta">
                      {calc.employee.service || 'بدون خدمة'}
                      {calc.returnDate
                        ? ` · حتى ${formatShortDate(calc.returnDate)}`
                        : ' · يوم واحد'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-text">لا توجد إجازات في هذا اليوم.</p>
            )}
          </div>

          {report.exceptionRows.length > 0 && (
            <div className="snapshot-section">
              <div className="snapshot-section__head">
                <h3>استثناءات اليوم</h3>
                <span>{report.exceptionRows.length}</span>
              </div>
              <ul className="snapshot-exceptions">
                {report.exceptionRows.map((row) => (
                  <li key={row.exception.id}>
                    <Icon name="bolt" size={15} />
                    <span>
                      <strong>{row.employee.name}</strong>
                      {' — '}
                      {row.exception.kind === 'leave' ? 'إجازة' : 'حضور'}
                      {row.exception.note ? ` · ${row.exception.note}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <label className="field">
        <span className="field__label">ملاحظة الاعتماد (اختياري)</span>
        <textarea
          className="textarea"
          rows={2}
          value={note}
          maxLength={400}
          onChange={(event) => setNote(event.target.value)}
          placeholder="مثال: تم الاعتماد بعد مراجعة الاستثناءات."
        />
        <span className="field__hint">
          تُحفظ الملاحظة مع نسخة الأرشيف وتظهر في سجل التعديلات.
        </span>
      </label>

      {feedback && (
        <div className="inline-alert inline-alert--success">
          <Icon name="check" size={17} />
          <span>{feedback}</span>
        </div>
      )}

      {configured && (
        <div className="sheet-write-panel">
          <div className="sheet-write-panel__body">
            <span className="sheet-write-panel__icon">
              <Icon name="table" size={18} />
            </span>
            <div>
              <strong>Google Sheets</strong>
              <p>
                {stale
                  ? 'تغيّرت البيانات بعد الاعتماد، لذا أُوقف الإرسال اليدوي حتى لا يختلط سجل اليوم بكشف قديم. اضغط «تحديث الاعتماد» أولًا.'
                  : autoEnabled
                    ? `تلقائي بعد الاعتماد: ${autoTargets}.`
                    : 'الكتابة التلقائية متوقفة — يمكنك إرسال الكشف يدويًا.'}
                {!snapshot ? ' يتاح الإرسال بعد اعتماد الكشف.' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn--tiny btn--outline"
            onClick={() => void handleSheetSend()}
            disabled={!snapshot || stale || writeBusy || approving}
            title={
              stale
                ? 'حدّث الاعتماد أولًا حتى يطابق سجل الشيت البيانات الحالية.'
                : undefined
            }
          >
            <Icon
              name={stale ? 'alert' : 'upload'}
              size={16}
              className={writeBusy ? 'icon-spin' : undefined}
            />
            {stale
              ? 'حدّث الاعتماد أولًا'
              : writeBusy
                ? 'جارٍ الإرسال…'
                : 'إرسال إلى الشيت'}
          </button>
        </div>
      )}

      {writeResult && (
        <div
          ref={writeResultRef}
          role="status"
          aria-live="polite"
          className={`inline-alert inline-alert--${
            writeResult.ok
              ? 'success'
              : writeResult.skipped
                ? 'info'
                : 'warning'
          }`}
        >
          <Icon
            name={writeResult.ok ? 'check' : writeResult.skipped ? 'clock' : 'alert'}
            size={17}
          />
          <span>{writeResult.message}</span>
        </div>
      )}

      {snapshot?.note && snapshot.note !== note.trim() && (
        <p className="snapshot-note">
          الملاحظة المحفوظة حاليًا: «{snapshot.note}»
        </p>
      )}
    </Modal>
  )
}
