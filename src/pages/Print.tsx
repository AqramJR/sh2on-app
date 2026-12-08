import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { PrintFontSelect } from '../components/PrintFontSelect'
import {
  calcEmployee,
  employeeStatusText,
  getDailyGroups,
  getDashboardData,
  isGateService,
  permitStatus,
} from '../lib/calc'
import type { DailyGroup } from '../lib/calc'
import {
  addDays,
  formatFullDate,
  formatShortDate,
  formatWithWeekday,
  isValidISODate,
  todayISO,
} from '../lib/dates'
import { useAppData } from '../lib/store'
import { PRINT_FONT_KEY, readPrintFont } from '../lib/printFont'
import type { EmployeeCalc } from '../lib/types'

function usePrintTitle(title: string) {
  useEffect(() => {
    const previous = document.title
    document.title = title
    return () => {
      document.title = previous
    }
  }, [title])
}

function PrintToolbar({
  title,
  subtitle,
  backTo,
  navigate,
  font,
  onFontChange,
}: {
  title: string
  subtitle: string
  backTo: string
  navigate: (to: string) => void
  font: string
  onFontChange: (font: string) => void
}) {
  return (
    <div className="print-toolbar no-print">
      <button type="button" className="btn btn--ghost" onClick={() => navigate(backTo)}>
        <Icon name="arrow-left" size={18} />
        رجوع
      </button>
      <div className="print-toolbar__title">
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </div>
      <div className="print-toolbar__actions">
        <PrintFontSelect value={font} onChange={onFontChange} />
        <button type="button" className="btn btn--primary" onClick={() => window.print()}>
          <Icon name="print" size={18} />
          طباعة / PDF
        </button>
      </div>
    </div>
  )
}

function PrintSheet({
  children,
  title,
  subtitle,
  backTo,
  navigate,
  variant,
}: {
  children: ReactNode
  title: string
  subtitle: string
  backTo: string
  navigate: (to: string) => void
  variant?: 'bw'
}) {
  usePrintTitle(title)
  const [printFont, setPrintFont] = useState(readPrintFont)

  useEffect(() => {
    try {
      localStorage.setItem(PRINT_FONT_KEY, printFont)
    } catch {
      // localStorage may be unavailable in private mode.
    }
  }, [printFont])

  return (
    <div className="print-wrap">
      <PrintToolbar
        title={title}
        subtitle={subtitle}
        backTo={backTo}
        navigate={navigate}
        font={printFont}
        onFontChange={setPrintFont}
      />
      <div
        className={`print-sheet ${variant === 'bw' ? 'print-sheet--bw' : ''}`.trim()}
        style={{ fontFamily: printFont }}
      >
        {children}
      </div>
    </div>
  )
}

function PrintFooter({ page }: { page?: string }) {
  const { data } = useAppData()
  return (
    <footer className="print-footer">
      <span>{data.settings.orgName} — نظام متابعة الإجازات والتشغيل</span>
      <span>
        {page ? `${page} — ` : ''}
        تم الإنشاء: {formatShortDate(todayISO())}
      </span>
    </footer>
  )
}

function PrintHeader({
  date,
  title,
  subtitle,
  meta,
}: {
  date: string
  title: string
  subtitle?: string
  meta?: ReactNode
}) {
  const { data } = useAppData()
  return (
    <header className="print-head">
      <div className="print-head__brand">
        <span className="print-head__mark">
          <Icon name="calendar" size={26} />
        </span>
        <div>
          <p className="print-head__org">{data.settings.orgName}</p>
          <h1 className="print-head__title">{title}</h1>
          {subtitle && <p className="print-head__subtitle">{subtitle}</p>}
        </div>
      </div>
      <div className="print-head__meta">
        <span className="print-head__date">
          <Icon name="calendar" size={14} />
          {formatWithWeekday(date)}
        </span>
        {meta}
      </div>
    </header>
  )
}

function PrintKpi({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className={`print-kpi ${tone ? `print-kpi--${tone}` : ''}`.trim()}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

export function PrintDashboardPage({
  params,
  navigate,
}: {
  params: URLSearchParams
  navigate: (to: string) => void
}) {
  const { data } = useAppData()
  const dateParam = params.get('date') ?? todayISO()
  const date = isValidISODate(dateParam) ? dateParam : todayISO()
  const service = params.get('service') ?? ''
  const dashboard = getDashboardData(data, date, service)

  return (
    <PrintSheet
      title="لوحة المتابعة — طباعة"
      subtitle={formatFullDate(date)}
      backTo="/"
      navigate={navigate}
      variant="bw"
    >
      <PrintHeader
        date={date}
        title="لوحة متابعة الإجازات والتشغيل"
        subtitle="الحالة حسب التاريخ والخدمة — محسوبة تلقائيًا من الدورات والأذونات"
        meta={<span className="print-head__chip">{service || 'كل الخدمات'}</span>}
      />

      <div className="print-kpis">
        <PrintKpi label="إجمالي الأفراد" value={dashboard.total} />
        <PrintKpi label="حاضر" value={dashboard.present} tone="green" />
        <PrintKpi label="في إجازة" value={dashboard.leave} tone="amber" />
        <PrintKpi label="تحت التوزيع" value={dashboard.unassigned} tone="slate" />
      </div>

      <div className="print-two-col">
        <section className="print-block">
          <h2 className="print-block__title">
            نازلين إجازة اليوم
            <span className="print-block__count">{dashboard.leavingToday.length}</span>
          </h2>
          {dashboard.leavingToday.length ? (
            <table className="print-table print-table--compact">
              <thead>
                <tr>
                  <th>م</th>
                  <th>الاسم</th>
                  <th>الخدمة</th>
                  <th>العودة</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.leavingToday.map((calc, index) => (
                  <tr key={calc.employee.id}>
                    <td>{index + 1}</td>
                    <td>{calc.employee.name}</td>
                    <td>{calc.employee.service}</td>
                    <td>{calc.returnDate ? formatShortDate(calc.returnDate) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="print-empty">لا توجد إجازات تبدأ في هذا اليوم.</p>
          )}
        </section>

        <section className="print-block">
          <h2 className="print-block__title">
            راجعين اليوم
            <span className="print-block__count">{dashboard.returningToday.length}</span>
          </h2>
          {dashboard.returningToday.length ? (
            <table className="print-table print-table--compact">
              <thead>
                <tr>
                  <th>م</th>
                  <th>الاسم</th>
                  <th>الخدمة</th>
                  <th>الإجازة القادمة</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.returningToday.map((calc, index) => (
                  <tr key={calc.employee.id}>
                    <td>{index + 1}</td>
                    <td>{calc.employee.name}</td>
                    <td>{calc.employee.service}</td>
                    <td>{calc.nextLeave ? formatShortDate(calc.nextLeave) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="print-empty">لا توجد عودة للعمل في هذا اليوم.</p>
          )}
        </section>
      </div>

      <section className="print-block">
        <h2 className="print-block__title">حالة الدفعات</h2>
        <table className="print-table">
          <thead>
            <tr>
              <th>الدفعة</th>
              <th>الإجمالي</th>
              <th>حاضر</th>
              <th>في إجازة</th>
              <th>الحالة</th>
              <th>الحركة القادمة</th>
            </tr>
          </thead>
          <tbody>
            {dashboard.batches.map((batch) => (
              <tr key={batch.batch}>
                <td>{batch.label}</td>
                <td>{batch.total}</td>
                <td>{batch.present}</td>
                <td>{batch.leave}</td>
                <td>{batch.statusLabel}</td>
                <td>
                  {batch.nextChange
                    ? `${batch.nextChangeLabel}: ${formatShortDate(batch.nextChange)}`
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="print-block">
        <h2 className="print-block__title">ملخص الخدمات</h2>
        <table className="print-table print-table--dense">
          <thead>
            <tr>
              <th>الخدمة / الموقع</th>
              <th>الإجمالي</th>
              <th>حاضر</th>
              <th>في إجازة</th>
            </tr>
          </thead>
          <tbody>
            {dashboard.services.map((summary) => (
              <tr key={summary.service}>
                <td>{summary.service}</td>
                <td>{summary.total}</td>
                <td>{summary.present}</td>
                <td>{summary.leave}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="print-block">
        <h2 className="print-block__title">حركة الأيام القادمة</h2>
        <table className="print-table print-table--dense">
          <thead>
            <tr>
              <th>اليوم</th>
              <th>التاريخ</th>
              <th>نازلين إجازة</th>
              <th>راجعين</th>
              <th>إجمالي الإجازات</th>
            </tr>
          </thead>
          <tbody>
            {dashboard.lookahead.slice(1).map((day) => (
              <tr key={day.date}>
                <td>{formatFullDate(day.date)}</td>
                <td>{formatShortDate(day.date)}</td>
                <td>{day.leaving.length}</td>
                <td>{day.returning.length}</td>
                <td>{day.leave}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <PrintFooter />
    </PrintSheet>
  )
}

interface PaperTableSpec {
  key: string
  title: string
  calcs: EmployeeCalc[]
  targetRows: number
}

const BATCH_TABLE_ROWS = 25

function batchPaperTables(group: DailyGroup): PaperTableSpec[] {
  const gateCalcs = group.calcs.filter((calc) =>
    isGateService(calc.employee.service),
  )
  const fieldCalcs = group.calcs.filter(
    (calc) => !isGateService(calc.employee.service),
  )
  const tables: PaperTableSpec[] = []

  if (gateCalcs.length) {
    tables.push({
      key: `${group.key}-gate`,
      title: 'خدمات الاستعلامات وتشريفه',
      calcs: gateCalcs,
      targetRows: BATCH_TABLE_ROWS,
    })
  }

  if (fieldCalcs.length) {
    const fieldServices = new Set(
      fieldCalcs.map((calc) => calc.employee.service.trim()).filter(Boolean),
    )
    tables.push({
      key: `${group.key}-field`,
      title:
        fieldServices.size === 1 && fieldServices.has('خدمات')
          ? 'خدمة أبراج'
          : 'خدمات التشغيل',
      calcs: fieldCalcs,
      targetRows: BATCH_TABLE_ROWS,
    })
  }

  return tables
}

function PaperStatus({ calc }: { calc: EmployeeCalc }) {
  return (
    <span className={`paper-status paper-status--${calc.status}`}>
      {calc.statusLabel}
    </span>
  )
}

interface SupportService {
  service: string
  calcs: EmployeeCalc[]
}

const SUPPORT_TABLE_BASE_MM = 13
const SUPPORT_TABLE_ROW_MM = 10
const SUPPORT_TABLE_GAP_MM = 3
const SUPPORT_PAGE_BUDGET_MM = 200

function supportTableHeight(calcs: EmployeeCalc[]): number {
  return SUPPORT_TABLE_BASE_MM + Math.ceil(calcs.length / 2) * SUPPORT_TABLE_ROW_MM
}

function groupSupportServices(
  group: DailyGroup,
  settingsServices: string[],
): SupportService[] {
  const order = new Map(
    settingsServices.map((service, index) => [service, index]),
  )
  const map = new Map<string, EmployeeCalc[]>()

  group.calcs.forEach((calc) => {
    const service = calc.employee.service.trim() || 'خدمات مساندة'
    const list = map.get(service) ?? []
    list.push(calc)
    map.set(service, list)
  })

  return [...map.entries()]
    .sort(([a], [b]) => {
      const aOrder = order.get(a) ?? Number.MAX_SAFE_INTEGER
      const bOrder = order.get(b) ?? Number.MAX_SAFE_INTEGER
      if (aOrder !== bOrder) return aOrder - bOrder
      return a.localeCompare(b, 'ar')
    })
    .map(([service, calcs]) => ({ service, calcs }))
}

/**
 * Each service gets its own full-width table. Tables are packed into as many
 * pages as needed, leaving the rest of every page for ruled notes.
 */
function paginateSupportServices(services: SupportService[]): SupportService[][] {
  const pages: SupportService[][] = []
  let current: SupportService[] = []
  let used = 0

  for (const entry of services) {
    const height = supportTableHeight(entry.calcs)
    if (
      current.length &&
      used + SUPPORT_TABLE_GAP_MM + height > SUPPORT_PAGE_BUDGET_MM
    ) {
      pages.push(current)
      current = []
      used = 0
    }
    used += (current.length ? SUPPORT_TABLE_GAP_MM : 0) + height
    current.push(entry)
  }

  if (current.length) pages.push(current)
  return pages
}

function supportHalfCells(
  calc: EmployeeCalc | undefined,
  index: number,
  side: 'right' | 'left',
): ReactNode {
  if (!calc) {
    return Array.from({ length: 5 }).map((_, cellIndex) => (
      <td
        key={`${side}-blank-${cellIndex}`}
        className="paper-service__blank"
      />
    ))
  }

  const cells = {
    index: (
      <td key={`${side}-index`} className="paper-service__index">
        {index}
      </td>
    ),
    status: (
      <td key={`${side}-status`} className="paper-service__status">
        <PaperStatus calc={calc} />
      </td>
    ),
    leave: (
      <td key={`${side}-leave`} className="paper-service__date">
        {calc.leaveStart ? formatShortDate(calc.leaveStart) : '—'}
      </td>
    ),
    returnDate: (
      <td key={`${side}-return`} className="paper-service__date">
        {calc.returnDate ? formatShortDate(calc.returnDate) : '—'}
      </td>
    ),
    name: (
      <td
        key={`${side}-name`}
        className={`paper-service__name paper-service__name--${side}`}
      >
        {calc.employee.name}
      </td>
    ),
  }

  // The two name columns meet in the middle of the sheet. Status is directly
  // beside each name, then the leave and return dates, then the row number.
  return side === 'right'
    ? [cells.index, cells.returnDate, cells.leave, cells.status, cells.name]
    : [cells.name, cells.status, cells.leave, cells.returnDate, cells.index]
}

function PaperServiceTable({ entry }: { entry: SupportService }) {
  const { service, calcs } = entry
  const half = Math.ceil(calcs.length / 2)
  const right = calcs.slice(0, half)
  const left = calcs.slice(half)
  const rowCount = Math.max(right.length, left.length)

  return (
    <table className="paper-table paper-table--service">
      <colgroup>
        <col className="paper-service__col-index" />
        <col className="paper-service__col-return" />
        <col className="paper-service__col-leave" />
        <col className="paper-service__col-status" />
        <col className="paper-service__col-name" />
        <col className="paper-service__col-name" />
        <col className="paper-service__col-status" />
        <col className="paper-service__col-leave" />
        <col className="paper-service__col-return" />
        <col className="paper-service__col-index" />
      </colgroup>
      <thead>
        <tr className="paper-table__title">
          <th colSpan={10}>{service}</th>
        </tr>
        <tr className="paper-table__head">
          <th className="paper-service__index">م</th>
          <th className="paper-service__date">العودة</th>
          <th className="paper-service__date">الإجازة</th>
          <th className="paper-service__status">الحالة</th>
          <th className="paper-service__name">الاسم</th>
          <th className="paper-service__name">الاسم</th>
          <th className="paper-service__status">الحالة</th>
          <th className="paper-service__date">الإجازة</th>
          <th className="paper-service__date">العودة</th>
          <th className="paper-service__index">م</th>
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: rowCount }).map((_, rowIndex) => (
          <tr key={`${service}-row-${rowIndex}`}>
            {supportHalfCells(right[rowIndex], rowIndex + 1, 'right')}
            {supportHalfCells(left[rowIndex], half + rowIndex + 1, 'left')}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function batchPeriodText(group: DailyGroup): string | null {
  const first = group.calcs[0]
  if (!first) return null
  if (first.status === 'leave' && first.leaveStart && first.returnDate) {
    return `إجازة من يوم ${formatShortDate(first.leaveStart)} إلى ${formatShortDate(
      addDays(first.returnDate, -1),
    )} — العودة يوم ${formatShortDate(first.returnDate)}`
  }
  if (first.cycleStart && first.leaveStart) {
    return `حاضر من يوم ${formatShortDate(
      first.cycleStart,
    )} ونزول إجازة يوم ${formatShortDate(first.leaveStart)}`
  }
  return null
}

function PaperTable({ spec }: { spec: PaperTableSpec }) {
  const blankRows = Math.max(0, spec.targetRows - spec.calcs.length)
  return (
    <table className="paper-table">
      <colgroup>
        <col className="paper-col-index" />
        <col />
        <col className="paper-col-third" />
      </colgroup>
      <thead>
        <tr className="paper-table__title">
          <th colSpan={3}>{spec.title}</th>
        </tr>
        <tr className="paper-table__head">
          <th className="paper-col-index">م</th>
          <th>الاسم</th>
          <th className="paper-col-third">التحميل</th>
        </tr>
      </thead>
      <tbody>
        {spec.calcs.map((calc, index) => (
          <tr key={calc.employee.id} className="paper-row">
            <td className="paper-col-index">{index + 1}</td>
            <td className="paper-col-name">{calc.employee.name}</td>
            <td className="paper-col-third">
              {calc.employee.service || '—'}
            </td>
          </tr>
        ))}
        {Array.from({ length: blankRows }).map((_, index) => (
          <tr className="paper-table__blank" key={`${spec.key}-blank-${index}`}>
            <td />
            <td />
            <td />
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PaperNotes() {
  // The ruled lines are painted by CSS so they fill whatever space is left
  // after the service tables, at any page size.
  return (
    <section className="paper-notes-block">
      <div className="paper-notes-block__title">ملاحظات</div>
      <div className="paper-notes-block__body" />
    </section>
  )
}

function DailyPaperHead({
  group,
  date,
  orgName,
}: {
  group: DailyGroup
  date: string
  orgName: string
}) {
  const isBatch = Boolean(group.batch)
  const period = isBatch ? batchPeriodText(group) : null
  return (
    <header className="paper-head">
      <div className="paper-head__side">
        <span>وزارة الداخلية</span>
        <span>قطاع الأمن</span>
        <strong>{orgName}</strong>
      </div>

      <div className="paper-head__title">
        <h1>
          يومية تشغيل {orgName}{' '}
          <span>
            {isBatch ? `(${group.title})` : '— الخدمات المساندة'}
          </span>
        </h1>
        <p className="paper-head__period paper-head__period--date">
          كشف يوم {formatFullDate(date)}
        </p>
        {period && (
          <p className="paper-head__period paper-head__period--detail">
            {period}
          </p>
        )}
      </div>

      <div className="paper-head__spacer" aria-hidden="true" />
    </header>
  )
}

export function PrintDailyPage({
  params,
  navigate,
}: {
  params: URLSearchParams
  navigate: (to: string) => void
}) {
  const { data } = useAppData()
  const [printFont, setPrintFont] = useState(readPrintFont)

  useEffect(() => {
    try {
      localStorage.setItem(PRINT_FONT_KEY, printFont)
    } catch {
      // localStorage may be unavailable in private mode.
    }
  }, [printFont])

  const dateParam = params.get('date') ?? todayISO()
  const date = isValidISODate(dateParam) ? dateParam : todayISO()
  const groups = getDailyGroups(data, date)
  const batchGroups = groups.filter((group) => group.batch)
  const supportGroup = groups.find((group) => !group.batch)
  const supportPages = supportGroup
    ? paginateSupportServices(
        groupSupportServices(supportGroup, data.settings.services),
      )
    : []
  const pageCount = batchGroups.length + supportPages.length

  usePrintTitle('الحضور اليومي — طباعة')

  return (
    <div className="print-wrap">
      <PrintToolbar
        title="الحضور اليومي — طباعة"
        subtitle={`${formatFullDate(date)} · ${pageCount} صفحات A4`}
        backTo="/daily"
        navigate={navigate}
        font={printFont}
        onFontChange={setPrintFont}
      />
      <div
        className="print-sheet print-sheet--daily"
        style={{ fontFamily: printFont }}
      >
        {batchGroups.map((group) => {
          const batchTables = batchPaperTables(group)

          return (
            <section
              className="print-page print-page--daily print-page--paper"
              key={group.key}
            >
              <DailyPaperHead
                group={group}
                date={date}
                orgName={data.settings.orgName}
              />

              <div
                className={`paper-grid ${
                  batchTables.length === 1 ? 'paper-grid--single' : ''
                }`.trim()}
              >
                {batchTables.map((spec) => (
                  <PaperTable key={spec.key} spec={spec} />
                ))}
              </div>
            </section>
          )
        })}

        {supportGroup &&
          supportPages.map((services, pageIndex) => (
            <section
              className="print-page print-page--daily print-page--paper"
              key={`support-${pageIndex}`}
            >
              <DailyPaperHead
                group={supportGroup}
                date={date}
                orgName={data.settings.orgName}
              />

              <div className="paper-service-stack">
                {services.map((entry) => (
                  <section className="paper-service-card" key={entry.service}>
                    <h3 className="paper-service-card__title">{entry.service}</h3>
                    <div className="paper-service-scroll">
                      <PaperServiceTable entry={entry} />
                    </div>
                  </section>
                ))}
              </div>

              <PaperNotes />
            </section>
          ))}
      </div>
    </div>
  )
}

export function PrintEmployeesPage({
  params,
  navigate,
}: {
  params: URLSearchParams
  navigate: (to: string) => void
}) {
  const { data } = useAppData()
  const dateParam = params.get('date') ?? todayISO()
  const date = isValidISODate(dateParam) ? dateParam : todayISO()
  const dashboard = getDashboardData(data, date)

  return (
    <PrintSheet
      title="قائمة الأفراد — طباعة"
      subtitle={formatWithWeekday(date)}
      backTo="/employees"
      navigate={navigate}
    >
      <PrintHeader
        date={date}
        title="قائمة الأفراد والحالات"
        subtitle="مرتبة حسب تسلسل الأفراد — الحالة بتاريخ المتابعة"
        meta={
          <span className="print-head__totals">
            إجمالي {dashboard.total} · حاضر {dashboard.present} · إجازة {dashboard.leave}
          </span>
        }
      />
      <table className="print-table print-table--dense print-table--employees">
        <thead>
          <tr>
            <th>م</th>
            <th>الاسم</th>
            <th>الخدمة / الموقع</th>
            <th>الدفعة</th>
            <th>نوع الإذن</th>
            <th>الحالة</th>
            <th>تاريخ العودة</th>
          </tr>
        </thead>
        <tbody>
          {data.employees
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((employee, index) => {
              const record = calcEmployee(
                employee,
                date,
                data.settings,
                data.exceptions,
                { leaveAdjustments: data.leaveAdjustments },
              )
              return (
                <tr key={employee.id}>
                  <td>{index + 1}</td>
                  <td>{employee.name}</td>
                  <td>{employee.service || 'تحت التوزيع'}</td>
                  <td>{employee.batch ? `الدفعة ${employee.batch}` : 'مساندة'}</td>
                  <td>{employee.type || '—'}</td>
                  <td className={record.status === 'leave' ? 'is-leave' : 'is-present'}>
                    {employeeStatusText(record)}
                  </td>
                  <td>
                    {record.status === 'leave' && record.returnDate
                      ? formatShortDate(record.returnDate)
                      : '—'}
                  </td>
                </tr>
              )
            })}
        </tbody>
      </table>
      <PrintFooter />
    </PrintSheet>
  )
}

export function PrintPermitsPage({
  navigate,
}: {
  navigate: (to: string) => void
}) {
  const { data } = useAppData()
  const today = todayISO()
  const sorted = data.permits.slice().sort((a, b) => a.order - b.order)
  const active = sorted.filter(
    (permit) => permitStatus(permit, today) === 'نشط',
  ).length

  return (
    <PrintSheet
      title="سجل الأذونات — طباعة"
      subtitle={`${sorted.length} إذنًا · ${active} نشط`}
      backTo="/permits"
      navigate={navigate}
    >
      <PrintHeader
        date={today}
        title="سجل الأذونات والإجازات"
        subtitle="سجل مرجعي للأذونات — تُحسب الحالة تلقائيًا حتى تاريخ الطباعة"
        meta={<span className="print-head__chip">{sorted.length} إذنًا</span>}
      />
      <table className="print-table print-table--dense">
        <thead>
          <tr>
            <th>م</th>
            <th>الاسم</th>
            <th>الخدمة</th>
            <th>نوع الإذن</th>
            <th>البداية</th>
            <th>المدة</th>
            <th>العودة</th>
            <th>الحالة</th>
            <th>ملاحظات</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((permit, index) => {
            const status = permitStatus(permit, today)
            return (
              <tr key={permit.id}>
                <td>{index + 1}</td>
                <td>{permit.name}</td>
                <td>{permit.service || '—'}</td>
                <td>{permit.type}</td>
                <td>{formatShortDate(permit.start)}</td>
                <td>{permit.days} يومًا</td>
                <td>{formatShortDate(permit.returnDate)}</td>
                <td>{status}</td>
                <td>{permit.note || '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <PrintFooter />
    </PrintSheet>
  )
}
