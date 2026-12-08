import { batchLabel } from './calc'
import {
  formatFullDate,
  formatShortDate,
  formatTimestamp,
  todayISO,
} from './dates'
import type {
  AppState,
  AuditAction,
  Employee,
} from './types'
import { UNASSIGNED_SERVICE } from './types'

/**
 * Arabic-aware text search shared by the global command palette and the
 * per-page filters. Everything is normalised once (diacritics, alef/ya/ta
 * variants, Arabic-Indic digits) so «الأفراد» and «الافراد» match equally.
 */
export function normalizeArabic(input: string): string {
  return input
    .toString()
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ـ/g, '')
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripArticle(token: string): string {
  return token.length >= 5 && token.startsWith('ال') ? token.slice(2) : token
}

/** Cheap bounded edit distance check (max one edit). */
function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1
      j += 1
      continue
    }
    edits += 1
    if (edits > 1) return false
    if (a.length > b.length) i += 1
    else if (b.length > a.length) j += 1
    else {
      i += 1
      j += 1
    }
  }
  if (i < a.length || j < b.length) edits += 1
  return edits <= 1
}

function tokenScore(queryToken: string, textToken: string): number {
  const q = stripArticle(queryToken)
  const t = stripArticle(textToken)
  if (textToken === queryToken || t === q) return 50
  if (textToken.startsWith(queryToken) || t.startsWith(q)) return 42
  if (textToken.includes(queryToken) || t.includes(q)) return 32
  if (queryToken.length >= 4 && withinOneEdit(textToken, queryToken)) return 20
  return 0
}

function matchScore(query: string, text: string): number {
  if (!query || !text) return 0
  if (text === query) return 100
  if (text.startsWith(query)) return 90
  if (text.includes(` ${query}`)) return 80
  if (text.includes(query)) return 60

  const strippedQuery = query
    .split(' ')
    .map(stripArticle)
    .join(' ')
  const strippedText = text
    .split(' ')
    .map(stripArticle)
    .join(' ')
  if (strippedQuery !== query) {
    if (strippedText === strippedQuery) return 95
    if (strippedText.includes(strippedQuery)) return 70
  }

  const queryTokens = query.split(' ')
  const textTokens = text.split(' ')
  let total = 0
  for (const queryToken of queryTokens) {
    let best = 0
    for (const textToken of textTokens) {
      const score = tokenScore(queryToken, textToken)
      if (score > best) best = score
      if (best === 50) break
    }
    if (!best) return 0
    total += best
  }
  return Math.round(total / queryTokens.length)
}

/** Boolean matcher used by page-level filters. */
export function matchesSearch(
  query: string,
  fields: Array<string | null | undefined>,
): boolean {
  const normalized = normalizeArabic(query)
  if (!normalized) return true
  const haystack = normalizeArabic(fields.filter(Boolean).join(' '))
  return matchScore(normalized, haystack) > 0
}

export type SearchKind =
  | 'employee'
  | 'permit'
  | 'exception'
  | 'snapshot'
  | 'audit'
  | 'page'
  | 'action'

export interface SearchEntry {
  id: string
  kind: SearchKind
  title: string
  subtitle: string
  meta?: string
  path: string
  order: number
  /** Normalised at index time to keep keystrokes cheap. */
  primary: string
  haystack: string
}

export const SEARCH_KIND_LABELS: Record<SearchKind, string> = {
  employee: 'الأفراد',
  permit: 'الأذونات',
  exception: 'الاستثناءات اليومية',
  snapshot: 'الكشوف المعتمدة',
  audit: 'سجل التعديلات',
  page: 'الصفحات',
  action: 'إجراءات سريعة',
}

export const SEARCH_KIND_ORDER: SearchKind[] = [
  'employee',
  'permit',
  'exception',
  'snapshot',
  'audit',
  'action',
  'page',
]

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  'employee-create': 'إضافة فرد',
  'employee-update': 'تعديل فرد',
  'employee-delete': 'حذف فرد',
  'employee-bulk-update': 'تعديل جماعي للأفراد',
  'employee-bulk-delete': 'حذف جماعي للأفراد',
  'employee-import': 'استيراد أفراد من Excel',
  'leave-adjustment-save': 'تسوية خصم إجازات',
  'leave-adjustment-delete': 'حذف تسوية خصم إجازات',
  'permit-create': 'إضافة إذن',
  'permit-update': 'تعديل إذن',
  'permit-delete': 'حذف إذن',
  'settings-save': 'تعديل الإعدادات',
  'exception-save': 'استثناء يومي',
  'exception-delete': 'حذف استثناء',
  'exception-bulk': 'استثناء جماعي',
  'snapshot-save': 'اعتماد كشف',
  'snapshot-delete': 'حذف أرشيف',
  'sheet-sync': 'مزامنة الشيت',
  'data-import': 'استيراد نسخة',
  'data-reset': 'استعادة البيانات',
  undo: 'تراجع',
}

interface EntryInput {
  id: string
  kind: SearchKind
  title: string
  subtitle: string
  meta?: string
  path: string
  order: number
  fields: Array<string | null | undefined>
}

function entry(input: EntryInput): SearchEntry {
  const { fields, ...rest } = input
  const haystack = normalizeArabic(fields.filter(Boolean).join(' '))
  return {
    ...rest,
    primary: normalizeArabic(input.title),
    haystack,
  }
}

function staticEntries(today: string): SearchEntry[] {
  const pages: EntryInput[] = [
    {
      id: 'page-dashboard',
      kind: 'page',
      title: 'لوحة المتابعة',
      subtitle: 'ملخص اليوم والدفعات والتغطية',
      path: '/',
      order: 0,
      fields: ['لوحة المتابعة', 'الرئيسية', 'ملخص', 'dashboard', 'home'],
    },
    {
      id: 'page-daily',
      kind: 'page',
      title: 'الحضور اليومي',
      subtitle: 'كشف التشغيل اليومي والاستثناءات',
      path: '/daily',
      order: 1,
      fields: ['الحضور اليومي', 'كشف اليوم', 'الحضور', 'attendance', 'daily'],
    },
    {
      id: 'page-employees',
      kind: 'page',
      title: 'الأفراد',
      subtitle: 'قاعدة بيانات الأفراد والخدمات',
      path: '/employees',
      order: 2,
      fields: ['الأفراد', 'الافراد', 'قاعدة البيانات', 'employees', 'people'],
    },
    {
      id: 'page-permits',
      kind: 'page',
      title: 'الأذونات',
      subtitle: 'سجل الأذونات والإجازات الفردية',
      path: '/permits',
      order: 3,
      fields: ['الأذونات', 'الاذونات', 'الإجازات', 'permits', 'leaves'],
    },
    {
      id: 'page-calendar',
      kind: 'page',
      title: 'التقويم',
      subtitle: 'نظرة شهرية على الحضور والإجازات',
      path: '/calendar',
      order: 4,
      fields: ['التقويم', 'الشهر', 'calendar', 'month'],
    },
    {
      id: 'page-audit',
      kind: 'page',
      title: 'سجل التعديلات',
      subtitle: 'تتبع التغييرات والتراجع عنها',
      path: '/audit',
      order: 5,
      fields: ['سجل التعديلات', 'السجل', 'التراجع', 'audit', 'history'],
    },
    {
      id: 'page-settings',
      kind: 'page',
      title: 'الإعدادات',
      subtitle: 'الخدمات والدفعات والنسخ الاحتياطي',
      path: '/settings',
      order: 6,
      fields: ['الإعدادات', 'الاعدادات', 'settings', 'backup'],
    },
  ]

  const actions: EntryInput[] = [
    {
      id: 'action-new-employee',
      kind: 'action',
      title: 'إضافة فرد جديد',
      subtitle: 'فتح نموذج فرد جديد',
      path: '/employees?new=1',
      order: 10,
      fields: ['إضافة فرد', 'فرد جديد', 'اضافه', 'new employee', 'add'],
    },
    {
      id: 'action-new-permit',
      kind: 'action',
      title: 'تسجيل إذن جديد',
      subtitle: 'فتح نموذج تسجيل إذن أو إجازة',
      path: '/permits?new=1',
      order: 11,
      fields: ['تسجيل إذن', 'إذن جديد', 'إجازة', 'new permit'],
    },
    {
      id: 'action-quick-exception',
      kind: 'action',
      title: 'استثناء يومي سريع',
      subtitle: 'فتح استثناء حاضر/إجازة لتاريخ اليوم',
      path: `/daily?date=${today}&exception=new`,
      order: 12,
      fields: ['استثناء', 'استثناء سريع', 'حاضر', 'إجازة', 'exception'],
    },
    {
      id: 'action-approve-today',
      kind: 'action',
      title: 'اعتماد كشف اليوم',
      subtitle: 'فتح حوار اعتماد كشف تاريخ اليوم',
      path: `/daily?date=${today}&snapshot=1`,
      order: 13,
      fields: ['اعتماد', 'كشف اليوم', 'أرشيف', 'approve', 'snapshot'],
    },
    {
      id: 'action-print-daily',
      kind: 'action',
      title: 'طباعة كشف اليوم',
      subtitle: 'فتح معاينة الطباعة A4',
      path: `/print/documents?template=ops&date=${today}`,
      order: 14,
      fields: ['طباعة', 'كشف اليوم', 'pdf', 'print'],
    },
    {
      id: 'action-print-employees',
      kind: 'action',
      title: 'طباعة قائمة الأفراد',
      subtitle: 'فتح معاينة طباعة الأفراد',
      path: `/print/employees?date=${today}`,
      order: 15,
      fields: ['طباعة الأفراد', 'قائمة الأفراد', 'pdf', 'print employees'],
    },
    {
      id: 'action-print-permits',
      kind: 'action',
      title: 'طباعة سجل الأذونات',
      subtitle: 'فتح معاينة طباعة الأذونات',
      path: '/print/permits',
      order: 16,
      fields: ['طباعة الأذونات', 'سجل الأذونات', 'pdf', 'print permits'],
    },
    {
      id: 'action-sheet-write',
      kind: 'action',
      title: 'الكتابة إلى Google Sheets',
      subtitle: 'إعداد رابط Apps Script والرمز',
      path: '/settings',
      order: 17,
      fields: ['جوجل شيت', 'الشيت', 'google sheets', 'apps script', 'كتابة'],
    },
    {
      id: 'action-backup',
      kind: 'action',
      title: 'النسخ الاحتياطي والاستيراد',
      subtitle: 'تصدير نسخة JSON أو استيرادها',
      path: '/settings',
      order: 18,
      fields: ['نسخة احتياطية', 'استيراد', 'تصدير', 'backup', 'json'],
    },
  ]

  return [...pages, ...actions].map(entry)
}

function employeeFields(employee: Employee): string[] {
  return [
    employee.name,
    employee.service || UNASSIGNED_SERVICE,
    batchLabel(employee.batch),
    employee.batch ? `الدفعة ${employee.batch}` : 'الخدمات المساندة',
    employee.type,
    employee.notes,
    employee.permitType,
  ]
}

/** Builds the searchable snapshot of the current state. */
export function buildSearchIndex(state: AppState): SearchEntry[] {
  const today = todayISO()
  const employeesById = new Map(
    state.employees.map((employee) => [employee.id, employee]),
  )
  const entries: SearchEntry[] = []

  state.employees.forEach((employee, index) => {
    entries.push(
      entry({
        id: `employee-${employee.id}`,
        kind: 'employee',
        title: employee.name,
        subtitle: [
          employee.service || UNASSIGNED_SERVICE,
          batchLabel(employee.batch),
          employee.type,
        ]
          .filter(Boolean)
          .join(' · '),
        meta: employee.notes,
        path: `/employees?edit=${employee.id}`,
        order: index,
        fields: employeeFields(employee),
      }),
    )
  })

  state.permits.forEach((permit, index) => {
    entries.push(
      entry({
        id: `permit-${permit.id}`,
        kind: 'permit',
        title: permit.name,
        subtitle: [
          permit.type || 'إذن',
          permit.service || 'بدون خدمة',
          `حتى ${formatShortDate(permit.returnDate)}`,
        ].join(' · '),
        meta: [permit.status, permit.note].filter(Boolean).join(' · '),
        path: `/permits?edit=${permit.id}`,
        order: index,
        fields: [
          permit.name,
          permit.type,
          permit.service,
          permit.note,
          permit.status,
          permit.start,
          permit.returnDate,
          formatShortDate(permit.start),
          formatShortDate(permit.returnDate),
          formatFullDate(permit.start),
          formatFullDate(permit.returnDate),
        ],
      }),
    )
  })

  state.exceptions.forEach((exception, index) => {
    const employee = employeesById.get(exception.employeeId)
    if (!employee) return
    const kind = exception.kind === 'leave' ? 'إجازة' : 'حضور'
    entries.push(
      entry({
        id: `exception-${exception.id}`,
        kind: 'exception',
        title: employee.name,
        subtitle: `${kind} · ${formatShortDate(exception.date)}${
          exception.note ? ` · ${exception.note}` : ''
        }`,
        meta: employee.service || UNASSIGNED_SERVICE,
        path: `/daily?date=${exception.date}&exception=${employee.id}`,
        order: index,
        fields: [
          employee.name,
          employee.service,
          kind,
          exception.note,
          exception.date,
          formatShortDate(exception.date),
          formatFullDate(exception.date),
        ],
      }),
    )
  })

  state.snapshots.forEach((snapshot, index) => {
    entries.push(
      entry({
        id: `snapshot-${snapshot.id}`,
        kind: 'snapshot',
        title: `كشف ${formatShortDate(snapshot.date)}`,
        subtitle: `حاضر ${snapshot.counts.present} · إجازة ${snapshot.counts.leave}${
          snapshot.coverage.length
            ? ` · ${snapshot.coverage.length} تنبيه تغطية`
            : ''
        }`,
        meta: [snapshot.actor, snapshot.note].filter(Boolean).join(' · '),
        path: `/daily?date=${snapshot.date}&snapshot=1`,
        order: index,
        fields: [
          snapshot.date,
          formatShortDate(snapshot.date),
          formatFullDate(snapshot.date),
          snapshot.note,
          snapshot.actor,
          'كشف معتمد',
          ...snapshot.services.map((service) => service.service),
          ...snapshot.leave.map((item) => item.name),
        ],
      }),
    )
  })

  state.audit.forEach((log, index) => {
    const actionLabel = AUDIT_ACTION_LABELS[log.action]
    entries.push(
      entry({
        id: `audit-${log.id}`,
        kind: 'audit',
        title: log.label || actionLabel,
        subtitle: `${actionLabel} · ${formatTimestamp(log.at)}`,
        meta: log.actor,
        path: '/audit',
        order: index,
        fields: [
          log.label,
          log.detail,
          log.actor,
          actionLabel,
          log.action,
          log.at,
          formatTimestamp(log.at),
        ],
      }),
    )
  })

  entries.push(...staticEntries(today))
  return entries
}

function scorePrepared(
  query: string,
  primary: string,
  haystack: string,
): number {
  const primaryScore = matchScore(query, primary)
  const haystackScore = matchScore(query, haystack)
  return Math.max(
    primaryScore ? primaryScore + 20 : 0,
    haystackScore,
  )
}

/** Returns entries sorted by relevance. An empty query shows pages/actions. */
export function searchEntries(
  entries: SearchEntry[],
  query: string,
  kind: SearchKind | 'all' = 'all',
): SearchEntry[] {
  const normalized = normalizeArabic(query)
  const scoped =
    kind === 'all' ? entries : entries.filter((item) => item.kind === kind)

  if (!normalized) {
    return scoped
      .filter((item) => item.kind === 'page' || item.kind === 'action')
      .sort((a, b) => a.order - b.order)
  }

  return scoped
    .map((item) => ({
      item,
      score: scorePrepared(normalized, item.primary, item.haystack),
    }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.item.order - b.item.order)
    .map((hit) => hit.item)
}
