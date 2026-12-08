import { useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { PrintFontSelect } from '../components/PrintFontSelect'
import {
  calcEmployee,
  getDailyGroups,
  isGateService,
  isMissionPermit,
  isUnassignedService,
} from '../lib/calc'
import type { DailyGroup } from '../lib/calc'
import {
  addDays,
  formatShortDate,
  isValidISODate,
  todayISO,
  weekdayName,
} from '../lib/dates'
import { useAppData } from '../lib/store'
import { PRINT_FONT_KEY, readPrintFont } from '../lib/printFont'
import type { EmployeeCalc } from '../lib/types'

type DocTemplate = 'permits' | 'ops' | 'recruits'
type DocVariant = 'permits' | 'ops' | 'recruits'

const TEMPLATES: { id: DocTemplate; label: string }[] = [
  { id: 'permits', label: 'أذونات' },
  { id: 'ops', label: 'تشغيل' },
  { id: 'recruits', label: 'مجندين' },
]

const DOC_TITLES: Record<DocTemplate, string> = {
  permits: 'أذونات الأقسام — طباعة',
  ops: 'يومية التشغيل — طباعة',
  recruits: 'يومية المجندين — طباعة',
}

const BATCH_DOC_LABELS: Record<string, string> = {
  '1': 'الدفع الأول',
  '2': 'الدفع الثاني',
  '3': 'الدفع الثالث',
}

const OPS_PERMIT_LABELS = ['الاول', 'الثاني', 'الثالث']

const PERMIT_DOC_SERVICES: { service: string; title: string }[] = [
  { service: 'بروجي', title: 'اذون البروجي' },
  { service: 'مطبخ', title: 'اذون المطبخ' },
  { service: 'تعيين', title: 'اذون التعيين' },
  { service: 'بوفية', title: 'اذون البوفيه' },
  { service: 'مسجد', title: 'اذون المسجد' },
  { service: 'مكواة', title: 'اذون المكواه' },
  { service: 'جيم', title: 'اذون الجيم' },
  { service: 'تشجير', title: 'اذون التشجير' },
  { service: 'شئون', title: 'شئون المجندين' },
  { service: 'عساكر السيد المشرف', title: 'عساكر السيد مشرف الامن' },
  { service: 'سائقي السيد المشرف', title: 'سائقي السيد مشرف الامن' },
]

const OPS_SUPPORT_SERVICES: { service: string; title: string }[] = [
  { service: 'مطبخ', title: 'المطبخ' },
  { service: 'بوفية', title: 'البوفيه' },
  { service: 'تعيين', title: 'التعيين' },
  { service: 'بروجي', title: 'البروجي' },
  { service: 'جيم', title: 'الجيم' },
  { service: 'تشجير', title: 'التشجير' },
  { service: 'مكواة', title: 'المكواه' },
  { service: 'مسجد', title: 'المسجد' },
]

const OFFICER_SERVICES = [
  'شئون',
  'عساكر السيد المشرف',
  'سائقي السيد المشرف',
]

const OFFICER_SERVICE_LABELS: Record<string, string> = {
  'شئون': 'شئون المجندين',
  'عساكر السيد المشرف': 'عساكر السيد المشرف',
  'سائقي السيد المشرف': 'سائق',
}

function usePrintTitle(title: string) {
  useEffect(() => {
    const previous = document.title
    document.title = title
    return () => {
      document.title = previous
    }
  }, [title])
}

function formatDayMonth(iso: string): string {
  const [, month, day] = iso.split('-')
  return `${Number(day)}/${Number(month)}`
}

function formatDayOnly(iso: string): string {
  return String(Number(iso.slice(8, 10)))
}

function formatDashedDate(iso: string): string {
  const [year, month, day] = iso.split('-')
  return `${Number(day)}-${Number(month)}-${year}`
}

function sortByOrder(calcs: EmployeeCalc[]): EmployeeCalc[] {
  return calcs.slice().sort((a, b) => a.employee.order - b.employee.order)
}

function PrintDocumentsToolbar({
  template,
  date,
  pageCount,
  backTo,
  navigate,
  font,
  onFontChange,
}: {
  template: DocTemplate
  date: string
  pageCount: number
  backTo: string
  navigate: (to: string) => void
  font: string
  onFontChange: (font: string) => void
}) {
  const go = (nextTemplate: DocTemplate, nextDate = date) =>
    navigate(
      `/print/documents?template=${nextTemplate}&date=${nextDate}&back=${encodeURIComponent(
        backTo,
      )}`,
    )

  return (
    <div className="print-toolbar doc-toolbar no-print">
      <button
        type="button"
        className="btn btn--ghost"
        onClick={() => navigate(backTo)}
      >
        <Icon name="arrow-left" size={18} />
        رجوع
      </button>

      <div className="doc-toolbar__center">
        <div className="doc-tabs" role="tablist" aria-label="نوع الكشف">
          {TEMPLATES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={template === item.id}
              className={`doc-tab ${template === item.id ? 'is-active' : ''}`}
              onClick={() => go(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="doc-date-nav">
          <button
            type="button"
            className="doc-date-nav__button"
            aria-label="اليوم السابق"
            onClick={() => go(template, addDays(date, -1))}
          >
            <Icon name="chevron-right" size={16} />
          </button>
          <input
            type="date"
            className="doc-date-nav__input"
            value={date}
            aria-label="تاريخ الكشف"
            onChange={(event) => {
              if (isValidISODate(event.target.value)) {
                go(template, event.target.value)
              }
            }}
          />
          <button
            type="button"
            className="doc-date-nav__button"
            aria-label="اليوم التالي"
            onClick={() => go(template, addDays(date, 1))}
          >
            <Icon name="chevron-left" size={16} />
          </button>
        </div>

        <div className="doc-toolbar__controls">
          <PrintFontSelect value={font} onChange={onFontChange} />

          <span className="doc-toolbar__meta">
            {formatShortDate(date)} · {pageCount} صفحات A4
          </span>
        </div>
      </div>

      <button
        type="button"
        className="btn btn--primary"
        onClick={() => window.print()}
      >
        <Icon name="print" size={18} />
        طباعة / PDF
      </button>
    </div>
  )
}

function DocPage({
  variant,
  children,
}: {
  variant: DocVariant
  children: ReactNode
}) {
  return <section className={`doc-page doc-page--${variant}`}>{children}</section>
}

function DocLetterhead() {
  return (
    <header className="doc-letterhead">
      <span>وزارة الداخلية</span>
      <span>قطاع الحماية المجتمعية</span>
      <span>قسم الأمن</span>
    </header>
  )
}

function batchPeriodText(group: DailyGroup): string {
  const first = group.calcs[0]
  if (!first) return ''

  const allLeave =
    group.calcs.length > 0 &&
    group.calcs.every((calc) => calc.status === 'leave')
  if (allLeave && first.leaveStart && first.returnDate) {
    return `إجازة من ${formatDayMonth(first.leaveStart)} حتى ${formatDayMonth(
      addDays(first.returnDate, -1),
    )}`
  }

  if (first.cycleStart) {
    return `حاضر من يوم ${formatDayOnly(first.cycleStart)}`
  }
  return 'حاضر'
}

function batchRows(
  group: DailyGroup,
): { gate: EmployeeCalc[]; towers: EmployeeCalc[]; rowCount: number } {
  const gate = group.calcs.filter((calc) => isGateService(calc.employee.service))
  const towers = group.calcs.filter(
    (calc) => !isGateService(calc.employee.service),
  )
  return { gate, towers, rowCount: Math.max(gate.length, towers.length) }
}

function BlankCells({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <td key={`blank-${index}`} />
      ))}
    </>
  )
}

function PermitsBatchTable({ group }: { group: DailyGroup }) {
  const { gate, towers, rowCount } = batchRows(group)
  const targetRows = group.batch === '1' ? 31 : group.batch === '2' ? 29 : 26
  const remaining = Math.max(0, targetRows - 2 - rowCount)
  const hasNotes = group.batch === '1' || group.batch === '2'
  const blankRows = Math.max(0, remaining - (hasNotes ? 8 : 0))
  const showOfficers = group.batch === '1'
  const showNotes = group.batch === '2'

  return (
    <table className="doc-table doc-table--batch">
      <colgroup>
        <col className="doc-col-index" />
        <col className="doc-col-name" />
        <col className="doc-col-gap" />
        <col className="doc-col-op" />
        <col className="doc-col-index" />
        <col className="doc-col-name" />
        <col className="doc-col-gap" />
        <col className="doc-col-op" />
      </colgroup>
      <thead>
        <tr>
          <th />
          <th colSpan={3}>خدمة استعلامات وتشريفه</th>
          <th />
          <th colSpan={3}>خدمة ابراج</th>
        </tr>
        <tr>
          <th>م</th>
          <th colSpan={2}>الاسم</th>
          <th>التشغيل</th>
          <th>م</th>
          <th colSpan={2}>الاسم</th>
          <th>التشغيل</th>
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: rowCount }).map((_, index) => {
          const gateCalc = gate[index]
          const towerCalc = towers[index]
          return (
            <tr key={`${group.key}-data-${index}`}>
              <td>{gateCalc ? index + 1 : ''}</td>
              <td className="doc-name doc-name--right" colSpan={2}>
                {gateCalc?.employee.name ?? ''}
              </td>
              <td>{gateCalc?.employee.service ?? ''}</td>
              <td>{towerCalc ? index + 1 : ''}</td>
              <td className="doc-name doc-name--right" colSpan={2}>
                {towerCalc?.employee.name ?? ''}
              </td>
              <td>{towerCalc?.employee.service ?? ''}</td>
            </tr>
          )
        })}

        {Array.from({ length: blankRows }).map((_, index) => (
          <tr key={`${group.key}-blank-${index}`}>
            <BlankCells count={8} />
          </tr>
        ))}

        {showOfficers && (
          <>
            <tr>
              <th colSpan={4}>مجندين الضباط</th>
              <th colSpan={4}>ملاحظات</th>
            </tr>
            {Array.from({ length: 7 }).map((_, index) => (
              <tr key={`${group.key}-officers-${index}`}>
                <td />
                <td colSpan={3} />
                <td />
                <td colSpan={3} />
              </tr>
            ))}
          </>
        )}

        {showNotes && (
          <>
            <tr>
              <td colSpan={4} />
              <th colSpan={4}>ملاحظات</th>
            </tr>
            {Array.from({ length: 7 }).map((_, index) => (
              <tr key={`${group.key}-notes-${index}`}>
                <td colSpan={4} />
                <td colSpan={4} />
              </tr>
            ))}
          </>
        )}
      </tbody>
    </table>
  )
}

function OpsBatchTable({ group }: { group: DailyGroup }) {
  const { gate, towers, rowCount } = batchRows(group)
  const blankRows = Math.max(0, 11 - rowCount)

  return (
    <table className="doc-table doc-table--ops">
      <colgroup>
        <col className="doc-col-index" />
        <col className="doc-col-name" />
        <col className="doc-col-op" />
        <col className="doc-col-index" />
        <col className="doc-col-name" />
        <col className="doc-col-op" />
      </colgroup>
      <thead>
        <tr>
          <th />
          <th colSpan={2}>خدمة استعلامات وتشريفه</th>
          <th />
          <th colSpan={2}>خدمة أبراج</th>
        </tr>
        <tr>
          <th>م</th>
          <th>الاسم</th>
          <th>التشغيل</th>
          <th>م</th>
          <th>الاسم</th>
          <th>التشغيل</th>
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: rowCount }).map((_, index) => {
          const gateCalc = gate[index]
          const towerCalc = towers[index]
          return (
            <tr key={`${group.key}-ops-${index}`}>
              <td>{gateCalc ? index + 1 : ''}</td>
              <td className="doc-name doc-name--right">
                {gateCalc?.employee.name ?? ''}
              </td>
              <td className="doc-op">{gateCalc?.employee.service ?? ''}</td>
              <td>{towerCalc ? index + 1 : ''}</td>
              <td className="doc-name doc-name--right">
                {towerCalc?.employee.name ?? ''}
              </td>
              <td className="doc-op">{towerCalc?.employee.service ?? ''}</td>
            </tr>
          )
        })}
        {Array.from({ length: blankRows }).map((_, index) => (
          <tr key={`${group.key}-ops-blank-${index}`}>
            <BlankCells count={6} />
          </tr>
        ))}
      </tbody>
    </table>
  )
}

interface PermitTableData {
  key: string
  title: string
  first: EmployeeCalc[]
  second: EmployeeCalc[]
  middle: EmployeeCalc | null
  units: number
}

function splitPermitGroup(calcs: EmployeeCalc[]) {
  const count = calcs.length
  if (count === 0) {
    return {
      first: [] as EmployeeCalc[],
      second: [] as EmployeeCalc[],
      middle: null as EmployeeCalc | null,
    }
  }
  if (count % 2 === 1) {
    const half = (count - 1) / 2
    return {
      first: calcs.slice(0, half),
      second: calcs.slice(half + 1),
      middle: calcs[half] ?? null,
    }
  }
  const half = count / 2
  return {
    first: calcs.slice(0, half),
    second: calcs.slice(half),
    middle: null as EmployeeCalc | null,
  }
}

function permitGroupHeader(label: string, group: EmployeeCalc[]): string {
  if (!group.length) return label

  const leaveCalcs = group.filter(
    (calc) => calc.status === 'leave' && calc.leaveStart && calc.returnDate,
  )
  if (leaveCalcs.length === group.length) {
    const start = leaveCalcs.reduce(
      (min, calc) =>
        calc.leaveStart! < min ? calc.leaveStart! : min,
      leaveCalcs[0].leaveStart!,
    )
    const end = leaveCalcs.reduce(
      (max, calc) => (calc.returnDate! > max ? calc.returnDate! : max),
      leaveCalcs[0].returnDate!,
    )
    return `${label} (${formatDayMonth(start)} حتى ${formatDayMonth(end)})`
  }

  if (group.some((calc) => calc.status === 'present')) {
    return `${label} (حاضر)`
  }
  return label
}

function buildPermitTables(calcs: EmployeeCalc[]): PermitTableData[] {
  return PERMIT_DOC_SERVICES.flatMap(({ service, title }) => {
    const group = sortByOrder(
      calcs.filter((calc) => calc.employee.service === service),
    )
    if (!group.length) return []
    const parts = splitPermitGroup(group)
    return [
      {
        key: service,
        title,
        first: parts.first,
        second: parts.second,
        middle: parts.middle,
        units:
          2 +
          Math.max(parts.first.length, parts.second.length) +
          (parts.middle ? 1 : 0),
      },
    ]
  })
}

function paginatePermitTables(
  tables: PermitTableData[],
  maxUnits = 28,
): PermitTableData[][] {
  const pages: PermitTableData[][] = []
  let current: PermitTableData[] = []
  let used = 0

  for (const table of tables) {
    if (current.length && used + table.units > maxUnits) {
      pages.push(current)
      current = []
      used = 0
    }
    current.push(table)
    used += table.units
  }

  if (current.length) pages.push(current)
  return pages
}

function PermitTable({ table }: { table: PermitTableData }) {
  const rowCount = Math.max(table.first.length, table.second.length)
  return (
    <table className="doc-table doc-table--permits">
      <thead>
        <tr>
          <th colSpan={2} className="doc-table__title">
            {table.title}
          </th>
        </tr>
        <tr>
          <th>{permitGroupHeader('الاذن الأول', table.first)}</th>
          <th>{permitGroupHeader('الاذن الثاني', table.second)}</th>
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: rowCount }).map((_, index) => (
          <tr key={`${table.key}-${index}`}>
            <td className="doc-name">{table.first[index]?.employee.name ?? ''}</td>
            <td className="doc-name">{table.second[index]?.employee.name ?? ''}</td>
          </tr>
        ))}
        {table.middle && (
          <tr>
            <td colSpan={2} className="doc-name">
              {table.middle.employee.name}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  )
}

function OpsSupportPage({ calcs }: { calcs: EmployeeCalc[] }) {
  const support = calcs.filter((calc) => !calc.employee.batch)
  const officers = sortByOrder(
    support.filter((calc) => OFFICER_SERVICES.includes(calc.employee.service)),
  )

  return (
    <DocPage variant="ops">
      <div className="doc-support-stack">
        {OPS_SUPPORT_SERVICES.map(({ service, title }) => {
          const present = sortByOrder(
            support.filter(
              (calc) =>
                calc.employee.service === service && calc.status === 'present',
            ),
          )
          const rows: (EmployeeCalc | null)[] = present.length
            ? present
            : [null]
          return (
            <table className="doc-table doc-table--support" key={service}>
              <thead>
                <tr>
                  <th colSpan={2}>{title}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((calc, index) => (
                  <tr key={`${service}-${calc?.employee.id ?? index}`}>
                    <td className="doc-support-index">{index + 1}</td>
                    <td className="doc-name doc-name--right">
                      {calc?.employee.name ?? ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        })}

        <table className="doc-table doc-table--officers">
          <colgroup>
            <col />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th colSpan={3}>مجندين ضباط قسم الامن</th>
            </tr>
            <tr>
              <th>م</th>
              <th>الاسم</th>
              <th>التشغيل</th>
            </tr>
          </thead>
          <tbody>
            {(officers.length ? officers : Array(13).fill(null)).map(
              (calc, index) => (
                <tr key={calc?.employee.id ?? `officer-${index}`}>
                  <td>{index + 1}</td>
                  <td className="doc-name doc-name--right">
                    {calc?.employee.name ?? ''}
                  </td>
                  <td>
                    {calc
                      ? OFFICER_SERVICE_LABELS[calc.employee.service] ??
                        calc.employee.service
                      : ''}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </DocPage>
  )
}

interface RecruitsGroup {
  key: string
  title: string
  calcs: EmployeeCalc[]
}

function buildRecruitsGroups(calcs: EmployeeCalc[]): RecruitsGroup[] {
  const standard = calcs.filter((calc) => !isMissionPermit(calc.employee))
  // The recruits sheet lists every security member once, including batch
  // members, grouped by their service. Mission permits stay out of these
  // tables and appear in their own section on the last page.
  const byService = (services: string[]) =>
    sortByOrder(
      standard.filter((calc) => services.includes(calc.employee.service)),
    )

  const groups: RecruitsGroup[] = [
    {
      key: 'under',
      title: 'تحت التوزيع',
      calcs: sortByOrder(
        standard.filter((calc) => isUnassignedService(calc.employee.service)),
      ),
    },
    {
      key: 'daily',
      title: 'يومي',
      calcs: sortByOrder(
        standard.filter(
          (calc) =>
            calc.employee.type.includes('يومي') ||
            calc.employee.permitType.includes('يومي'),
        ),
      ),
    },
    {
      key: 'affairs',
      title: 'شئون المجندين',
      calcs: byService(['شئون']),
    },
    {
      key: 'office',
      title: 'مكتب وسائقي الأمن',
      calcs: byService(['سائقي السيد المشرف', 'عساكر السيد المشرف']),
    },
    {
      key: 'kitchen',
      title: 'المطبخ',
      calcs: byService(['مطبخ']),
    },
    {
      key: 'assignment',
      title: 'تعيين',
      calcs: byService(['تعيين']),
    },
    {
      key: 'gym',
      title: 'الجيم',
      calcs: byService(['جيم']),
    },
    {
      key: 'trees',
      title: 'التشجير',
      calcs: byService(['تشجير']),
    },
    {
      key: 'canteen',
      title: 'الكانتين',
      calcs: byService(['بوفية']),
    },
    {
      key: 'iron',
      title: 'المكواه',
      calcs: byService(['مكواة']),
    },
    {
      key: 'mosque',
      title: 'المسجد',
      calcs: byService(['مسجد']),
    },
    {
      key: 'brogy',
      title: 'بروجي',
      calcs: byService(['بروجي']),
    },
    {
      key: 'protection',
      title: 'الحماية',
      calcs: byService(['حماية']),
    },
    {
      key: 'services',
      title: 'الخدمات',
      calcs: byService(['خدمات']),
    },
    {
      key: 'gates',
      title: 'بوابات',
      calcs: byService(['بوابة امامية', 'بوابة خلفية']),
    },
    {
      key: 'inquiries',
      title: 'استعلامات',
      calcs: byService(['استعلامات']),
    },
  ]

  return groups.filter((group) => group.calcs.length > 0)
}

function RecruitsGroupTable({ group }: { group: RecruitsGroup }) {
  return (
    <table className="doc-table doc-table--recruits">
      <colgroup>
        <col className="doc-col-recruits-index" />
        <col className="doc-col-recruits-name" />
        <col className="doc-col-recruits-small" />
        <col className="doc-col-recruits-small" />
        <col className="doc-col-recruits-date" />
        <col className="doc-col-recruits-date" />
        <col className="doc-col-recruits-small" />
      </colgroup>
      <thead>
        <tr>
          <th>الرقم</th>
          <th>الاسم</th>
          <th>حضور</th>
          <th>الاجازات</th>
          <th>من يوم</th>
          <th>حتى يوم</th>
          <th>غياب</th>
        </tr>
      </thead>
      <tbody>
        {group.calcs.map((calc, index) => (
          <tr key={calc.employee.id}>
            <td>{index + 1}.</td>
            <td className="doc-name doc-name--right">{calc.employee.name}</td>
            <td>{calc.status === 'present' ? 'ح ✓' : ''}</td>
            <td>{calc.status === 'leave' ? 'أ ✓' : ''}</td>
            <td>
              {calc.status === 'leave' && calc.leaveStart
                ? formatDayMonth(calc.leaveStart)
                : ''}
            </td>
            <td>
              {calc.status === 'leave' && calc.returnDate
                ? formatDayMonth(calc.returnDate)
                : ''}
            </td>
            <td />
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function RecruitsSummaryTable({ calcs }: { calcs: EmployeeCalc[] }) {
  const missionCalcs = calcs.filter((calc) => isMissionPermit(calc.employee))
  const missionIds = new Set(missionCalcs.map((calc) => calc.employee.id))
  const present = calcs.filter(
    (calc) => calc.status === 'present' && !missionIds.has(calc.employee.id),
  ).length
  const leave = calcs.filter(
    (calc) => calc.status === 'leave' && !missionIds.has(calc.employee.id),
  ).length
  const absent = calcs.filter(
    (calc) =>
      calc.status === 'unassigned' || calc.status === 'unscheduled',
  ).length

  const headers = [
    'حضور',
    'الإجازات',
    'غياب',
    'مأموريات',
    'سجن',
    'مرضى',
    'خوارج',
    'الإجمالي',
  ]
  const values = [
    present,
    leave,
    absent,
    missionCalcs.length,
    0,
    0,
    0,
    calcs.length,
  ]

  return (
    <table className="doc-table doc-table--summary">
      <colgroup>
        <col />
        <col />
        <col />
        <col />
        <col />
        <col />
        <col />
        <col />
      </colgroup>
      <thead>
        <tr>
          {headers.map((header) => (
            <th key={header}>{header}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          {values.map((value, index) => (
            <td key={`${headers[index]}-${value}`}>{value}</td>
          ))}
        </tr>
      </tbody>
    </table>
  )
}

function MissionTable({ calcs }: { calcs: EmployeeCalc[] }) {
  const missions = sortByOrder(
    calcs.filter((calc) => isMissionPermit(calc.employee)),
  )
  const rows: (EmployeeCalc | null)[] = missions.length ? missions : [null]

  return (
    <table className="doc-table doc-table--mission">
      <colgroup>
        <col />
        <col />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th colSpan={3}>مأموريات خارجية</th>
        </tr>
        <tr>
          <th>م</th>
          <th>الاسم</th>
          <th>التشغيل</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((calc, index) => (
          <tr key={calc?.employee.id ?? `mission-${index}`}>
            <td>{calc ? index + 1 : ''}</td>
            <td className="doc-name doc-name--right">
              {calc?.employee.name ?? ''}
            </td>
            <td>{calc?.employee.notes || calc?.employee.service || ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function RecruitsPageOne({
  calcs,
  groups,
  date,
}: {
  calcs: EmployeeCalc[]
  groups: RecruitsGroup[]
  date: string
}) {
  const pageGroups = groups.filter((group) =>
    ['under', 'daily', 'affairs', 'office'].includes(group.key),
  )

  return (
    <DocPage variant="recruits">
      <RecruitsSummaryTable calcs={calcs} />
      <p className="doc-recruits-title">
        يومية مجندين قسم الأمن عن يوم {weekdayName(date)} {formatDashedDate(date)}
      </p>
      <div className="doc-recruits-stack">
        {pageGroups.map((group) => (
          <section className="doc-recruits-group" key={group.key}>
            <h2 className="doc-recruits-group__title">{group.title}</h2>
            <RecruitsGroupTable group={group} />
          </section>
        ))}
      </div>
    </DocPage>
  )
}

function RecruitsPageTwo({ groups }: { groups: RecruitsGroup[] }) {
  const pageGroups = groups.filter((group) =>
    [
      'kitchen',
      'assignment',
      'gym',
      'trees',
      'canteen',
      'iron',
      'mosque',
    ].includes(group.key),
  )

  return (
    <DocPage variant="recruits">
      <div className="doc-recruits-stack">
        {pageGroups.map((group) => (
          <section className="doc-recruits-group" key={group.key}>
            <h2 className="doc-recruits-group__title">{group.title}</h2>
            <RecruitsGroupTable group={group} />
          </section>
        ))}
      </div>
    </DocPage>
  )
}

function RecruitsPageThree({ groups }: { groups: RecruitsGroup[] }) {
  const pageGroups = groups.filter((group) =>
    ['brogy', 'protection', 'services'].includes(group.key),
  )

  return (
    <DocPage variant="recruits">
      <div className="doc-recruits-stack">
        {pageGroups.map((group) => (
          <section className="doc-recruits-group" key={group.key}>
            <h2 className="doc-recruits-group__title">{group.title}</h2>
            <RecruitsGroupTable group={group} />
          </section>
        ))}
      </div>
    </DocPage>
  )
}

function RecruitsPageFour({
  calcs,
  groups,
}: {
  calcs: EmployeeCalc[]
  groups: RecruitsGroup[]
}) {
  const pageGroups = groups.filter((group) =>
    ['gates', 'inquiries'].includes(group.key),
  )

  return (
    <DocPage variant="recruits">
      <div className="doc-recruits-stack">
        {pageGroups.map((group) => (
          <section className="doc-recruits-group" key={group.key}>
            <h2 className="doc-recruits-group__title">{group.title}</h2>
            <RecruitsGroupTable group={group} />
          </section>
        ))}
        <MissionTable calcs={calcs} />
      </div>
    </DocPage>
  )
}

export function PrintDocumentsPage({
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
  const templateParam = params.get('template')
  const template: DocTemplate =
    templateParam === 'permits' ||
    templateParam === 'ops' ||
    templateParam === 'recruits'
      ? templateParam
      : 'ops'
  const backParam = params.get('back')
  const backTo =
    backParam === '/calendar' || backParam === '/daily' ? backParam : '/daily'

  const calcs = data.employees.map((employee) =>
    calcEmployee(employee, date, data.settings, data.exceptions, {
      leaveAdjustments: data.leaveAdjustments,
    }),
  )
  const recruitsCalcs = data.employees.map((employee) =>
    calcEmployee(employee, date, data.settings, data.exceptions, {
      allowUnassigned: true,
      leaveAdjustments: data.leaveAdjustments,
    }),
  )
  const groups = getDailyGroups(data, date)
  const batchGroups = groups.filter((group) => group.batch)

  const permitTables = buildPermitTables(
    calcs.filter((calc) => !calc.employee.batch),
  )
  const permitPages = paginatePermitTables(permitTables)

  const presentCount = calcs.filter((calc) => calc.status === 'present').length
  const opsPresentBatches = batchGroups.filter((group) =>
    group.calcs.some((calc) => calc.status === 'present'),
  )
  const opsGroups = (
    opsPresentBatches.length ? opsPresentBatches : batchGroups.slice(0, 2)
  ).slice(0, 3)

  const recruitsGroups = buildRecruitsGroups(recruitsCalcs)
  const recruitsPageCount =
    (recruitsGroups.some((group) =>
      ['under', 'daily', 'affairs', 'office'].includes(group.key),
    )
      ? 1
      : 0) +
    (recruitsGroups.some((group) =>
      [
        'kitchen',
        'assignment',
        'gym',
        'trees',
        'canteen',
        'iron',
        'mosque',
      ].includes(group.key),
    )
      ? 1
      : 0) +
    (recruitsGroups.some((group) =>
      ['brogy', 'protection', 'services'].includes(group.key),
    )
      ? 1
      : 0) +
    1

  const pageCount =
    template === 'permits'
      ? batchGroups.length + permitPages.length
      : template === 'ops'
        ? opsGroups.length + 1
        : recruitsPageCount

  usePrintTitle(DOC_TITLES[template])

  return (
    <div className="print-wrap doc-wrap">
      <PrintDocumentsToolbar
        template={template}
        date={date}
        pageCount={pageCount}
        backTo={backTo}
        navigate={navigate}
        font={printFont}
        onFontChange={setPrintFont}
      />

      <div
        className="doc-pages"
        data-latin-numerals
        style={{ '--print-font': printFont } as CSSProperties}
      >
        {template === 'permits' && (
          <>
            {batchGroups.map((group) => (
              <DocPage variant="permits" key={group.key}>
                <DocLetterhead />
                <p className="doc-title">
                  يوميه تشغيل سريه امن المجندين (
                  {BATCH_DOC_LABELS[group.batch] ?? group.title})
                </p>
                <p className="doc-subtitle">{batchPeriodText(group)}</p>
                <PermitsBatchTable group={group} />
              </DocPage>
            ))}

            {permitPages.map((page, index) => (
              <DocPage variant="permits" key={`permit-page-${index}`}>
                <div className="doc-permit-stack">
                  {page.map((table) => (
                    <PermitTable table={table} key={table.key} />
                  ))}
                </div>
              </DocPage>
            ))}
          </>
        )}

        {template === 'ops' && (
          <>
            {opsGroups.map((group, index) => (
              <DocPage variant="ops" key={group.key}>
                <DocLetterhead />
                <p className="doc-title">
                  يوميه التشغيل عن يوم {weekdayName(date)} الموافق{' '}
                  {formatShortDate(date)}
                </p>
                <p className="doc-subtitle">
                  (الاذن {OPS_PERMIT_LABELS[index] ?? 'الاول'})
                </p>
                <OpsBatchTable group={group} />
                <div className="doc-counts">
                  <p>عدد مجندين قسم الامن اليوم/ {presentCount}</p>
                  <p>عدد مجندين قسم الأمن/ {calcs.length}</p>
                </div>
              </DocPage>
            ))}

            <OpsSupportPage calcs={calcs} />
          </>
        )}

        {template === 'recruits' && (
          <>
            <RecruitsPageOne
              calcs={recruitsCalcs}
              groups={recruitsGroups}
              date={date}
            />
            <RecruitsPageTwo groups={recruitsGroups} />
            <RecruitsPageThree groups={recruitsGroups} />
            <RecruitsPageFour calcs={recruitsCalcs} groups={recruitsGroups} />
          </>
        )}
      </div>
    </div>
  )
}
