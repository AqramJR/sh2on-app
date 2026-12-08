/**
 * Leave app → Google Sheets write-back endpoint.
 *
 * This script is meant to be bound to the shared spreadsheet. It never writes
 * to the «الأفراد» reference tab; it only maintains two additive tabs:
 *   - سجل الحضور اليومي
 *   - الكشوف المعتمدة
 *
 * Setup (once per spreadsheet):
 *   1. Extensions → Apps Script, paste this file, save.
 *   2. Run setupWriteback() and copy the generated token.
 *   3. Deploy → New deployment → Web app.
 *      Execute as: Me. Who has access: Anyone.
 *   4. Copy the /exec URL and the token into the app Settings.
 *
 * After changing this code, create a new deployment version (Deploy → Manage
 * deployments → Edit → Version: New version), otherwise /exec keeps the old
 * code. Changing the WRITE_TOKEN script property does not require redeploying.
 *
 * Authentication: a long random token stored in Script Properties. The token
 * is sent in the JSON body over HTTPS, never in the URL.
 */

const WRITE_TOKEN_PROPERTY = 'WRITE_TOKEN'
const SPREADSHEET_ID_PROPERTY = 'SPREADSHEET_ID'
const DAILY_SHEET_NAME = 'سجل الحضور اليومي'
const SNAPSHOT_SHEET_NAME = 'الكشوف المعتمدة'
const WRITEBACK_VERSION = '1.0.0'
const MAX_BODY_BYTES = 900 * 1024
const MAX_DAILY_ROWS = 500
const LOCK_TIMEOUT_MS = 30000

const DAILY_HEADERS = [
  'التاريخ',
  'الفرد',
  'الخدمة / الموقع',
  'الدفعة',
  'الحالة',
  'بداية الإجازة / الإذن',
  'تاريخ العودة',
  'الإجازة القادمة',
  'استثناء يومي',
  'ملاحظة الاستثناء',
  'المصدر',
  'وقت الكتابة',
  'معرّف الفرد',
]

const SNAPSHOT_HEADERS = [
  'التاريخ',
  'اليوم',
  'الإجمالي',
  'حاضر',
  'إجازة',
  'تحت التوزيع',
  'غير مجدول',
  'استثناءات',
  'تنبيهات التغطية',
  'نسبة الحضور %',
  'ملخص الخدمات',
  'الإجازات',
  'تفاصيل التغطية',
  'ملاحظة الاعتماد',
  'المعتمد',
  'وقت الاعتماد',
  'وقت الكتابة',
  'معرّف الكشف',
]

const DAILY_WIDTHS = [
  100, 190, 130, 110, 120, 145, 110, 110, 95, 190, 115, 160, 160,
]

const SNAPSHOT_WIDTHS = [
  100, 105, 80, 80, 80, 105, 95, 90, 120, 115, 360, 360, 320, 260, 130,
  160, 160, 160,
]

/**
 * Run once from the Apps Script editor. Creates the two tabs and prints a new
 * write token to the execution log. Running it again keeps the existing token.
 */
function setupWriteback() {
  const properties = PropertiesService.getScriptProperties()
  let token = String(properties.getProperty(WRITE_TOKEN_PROPERTY) || '').trim()
  if (!token) {
    token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '')
    properties.setProperty(WRITE_TOKEN_PROPERTY, token)
  }

  const spreadsheet = getSpreadsheet_()
  ensureWritebackSheets_()
  SpreadsheetApp.flush()

  Logger.log('Spreadsheet: %s', spreadsheet.getName())
  Logger.log('WRITE_TOKEN=%s', token)
  Logger.log(
    'جاهز. انسخ الرمز أعلاه إلى التطبيق، ثم انشر Web App بصلاحية Anyone.',
  )
}

/**
 * Optional helper when you want to invalidate the old token.
 * Existing app installs will stop writing until the new token is saved.
 */
function rotateWritebackToken() {
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '')
  PropertiesService.getScriptProperties().setProperty(
    WRITE_TOKEN_PROPERTY,
    token,
  )
  Logger.log('WRITE_TOKEN=%s', token)
  Logger.log('تم توليد رمز جديد. حدّثه في إعدادات التطبيق.')
}

/** A harmless GET response helps verify that /exec exists without exposing data. */
function doGet() {
  return json_({
    ok: true,
    service: 'leave-sheet-writeback',
    version: WRITEBACK_VERSION,
    message: 'POST only',
  })
}

function doPost(e) {
  try {
    if (!e || !e.postData || typeof e.postData.contents !== 'string') {
      return fail_('BAD_REQUEST', 'لم يصل طلب صالح إلى Apps Script.')
    }
    if (e.postData.contents.length > MAX_BODY_BYTES) {
      return fail_('TOO_LARGE', 'حجم البيانات أكبر من الحد المسموح.')
    }

    const expectedToken = (function () {
      try {
        return getWriteToken_()
      } catch (error) {
        return ''
      }
    })()
    if (!expectedToken) {
      return fail_(
        'NOT_CONFIGURED',
        'إعداد Apps Script غير مكتمل. شغّل setupWriteback مرة واحدة من محرر Apps Script.',
      )
    }
    let body
    try {
      body = JSON.parse(e.postData.contents)
    } catch (error) {
      return fail_('BAD_JSON', 'تعذر قراءة بيانات الطلب.')
    }

    if (!body || typeof body !== 'object') {
      return fail_('BAD_REQUEST', 'صيغة الطلب غير مدعومة.')
    }
    if (!safeEqual_(body.token, expectedToken)) {
      return fail_(
        'UNAUTHORIZED',
        'رمز الكتابة غير صحيح. حدّث رمز Apps Script في إعدادات التطبيق.',
      )
    }

    if (body.action === 'health') {
      return handleHealth_()
    }
    if (body.action === 'writeDay') {
      return handleWriteDay_(body.payload)
    }
    return fail_('UNKNOWN_ACTION', 'الإجراء المطلوب غير معروف.')
  } catch (error) {
    console.error(error)
    if (error && error.userMessage) {
      return fail_('SHEET_ERROR', error.message)
    }
    return fail_(
      'SERVER_ERROR',
      'تعذر تنفيذ الطلب داخل Apps Script. راجع سجل التنفيذ ثم أعد المحاولة.',
    )
  }
}

function handleHealth_() {
  const spreadsheet = getSpreadsheet_()
  const daily = ensureSheet_(spreadsheet, DAILY_SHEET_NAME, DAILY_HEADERS)
  const snapshots = ensureSheet_(
    spreadsheet,
    SNAPSHOT_SHEET_NAME,
    SNAPSHOT_HEADERS,
  )
  SpreadsheetApp.flush()

  return json_({
    ok: true,
    action: 'health',
    version: WRITEBACK_VERSION,
    spreadsheet: spreadsheet.getName(),
    spreadsheetId: spreadsheet.getId(),
    sheets: {
      daily: sheetUrl_(spreadsheet, daily),
      snapshots: sheetUrl_(spreadsheet, snapshots),
    },
    serverTime: new Date().toISOString(),
  })
}

function handleWriteDay_(payload) {
  if (!payload || typeof payload !== 'object') {
    return fail_('BAD_REQUEST', 'بيانات اليوم غير موجودة.')
  }

  let date
  let dailyRows
  let snapshotRow
  try {
    date = assertIsoDate_(payload.date)
    const daily = payload.daily || null
    const snapshot = payload.snapshot || null
    if (!daily && !snapshot) {
      return fail_('BAD_REQUEST', 'لم تُحدد بيانات للكتابة.')
    }
    dailyRows = daily ? validateDailyRows_(daily.rows, date) : null
    snapshotRow = snapshot ? validateSnapshotRow_(snapshot.row, date) : null
  } catch (error) {
    return fail_('BAD_REQUEST', error.message || 'بيانات الكتابة غير صالحة.')
  }

  const lock = LockService.getScriptLock()
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) {
    return fail_(
      'BUSY',
      'الجدول مشغول بكتابة أخرى. أعد المحاولة بعد لحظات.',
    )
  }

  try {
    const spreadsheet = getSpreadsheet_()
    let dailyCount = 0
    let snapshotCount = 0

    if (dailyRows) {
      const sheet = ensureSheet_(spreadsheet, DAILY_SHEET_NAME, DAILY_HEADERS)
      dailyCount = rewriteDateRows_(sheet, DAILY_HEADERS.length, date, dailyRows)
    }
    if (snapshotRow) {
      const sheet = ensureSheet_(
        spreadsheet,
        SNAPSHOT_SHEET_NAME,
        SNAPSHOT_HEADERS,
      )
      snapshotCount = rewriteDateRows_(
        sheet,
        SNAPSHOT_HEADERS.length,
        date,
        [snapshotRow],
      )
    }

    SpreadsheetApp.flush()
    return json_({
      ok: true,
      action: 'writeDay',
      date: date,
      dailyRows: dailyCount,
      snapshotRows: snapshotCount,
      spreadsheet: spreadsheet.getName(),
      serverTime: new Date().toISOString(),
    })
  } catch (error) {
    console.error(error)
    return fail_(
      'SHEET_ERROR',
      error && error.userMessage
        ? error.message
        : 'تعذر الكتابة إلى الجدول. راجع سجل تنفيذ Apps Script ثم أعد المحاولة.',
    )
  } finally {
    lock.releaseLock()
  }
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                 */
/* -------------------------------------------------------------------------- */

function getWriteToken_() {
  const token = String(
    PropertiesService.getScriptProperties().getProperty(WRITE_TOKEN_PROPERTY) ||
      '',
  ).trim()
  if (!token) {
    throw new Error(
      'WRITE_TOKEN is missing. Run setupWriteback() from the Apps Script editor.',
    )
  }
  return token
}

function assertIsoDate_(value) {
  const date = String(value || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('صيغة التاريخ غير صحيحة.')
  }
  const parts = date.split('-').map(Number)
  const parsed = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
  if (
    parsed.getUTCFullYear() !== parts[0] ||
    parsed.getUTCMonth() !== parts[1] - 1 ||
    parsed.getUTCDate() !== parts[2]
  ) {
    throw new Error('التاريخ غير موجود في التقويم.')
  }
  return date
}

function validateDailyRows_(rows, date) {
  if (!Array.isArray(rows)) {
    throw new Error('سجل الحضور اليومي غير صالح.')
  }
  if (rows.length > MAX_DAILY_ROWS) {
    throw new Error('عدد صفوف اليوم أكبر من الحد المسموح.')
  }
  return rows.map(function (row) {
    if (!Array.isArray(row) || row.length !== DAILY_HEADERS.length) {
      throw new Error('أعمدة سجل الحضور لا تطابق إصدار التطبيق المتوقع.')
    }
    const normalized = normalizeRow_(row)
    normalized[0] = date
    return normalized
  })
}

function validateSnapshotRow_(row, date) {
  if (!Array.isArray(row) || row.length !== SNAPSHOT_HEADERS.length) {
    throw new Error('أعمدة الكشف المعتمد لا تطابق إصدار التطبيق المتوقع.')
  }
  const normalized = normalizeRow_(row)
  normalized[0] = date
  return normalized
}

function normalizeRow_(row) {
  return row.map(function (value) {
    if (typeof value === 'number' && isFinite(value)) return value
    if (typeof value === 'boolean') return value ? 'نعم' : 'لا'
    return safeCell_(value)
  })
}

/**
 * Keeps user-controlled text as text and blocks spreadsheet formula injection.
 * Apps Script writes strings starting with =, +, - or @ as formulas otherwise.
 */
function safeCell_(value) {
  if (value === null || value === undefined) return ''
  let text = String(value)
  if (text.length > 5000) text = text.slice(0, 5000)
  if (/^[=+\-@\t\r]/.test(text)) return "'" + text
  return text
}

function safeEqual_(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false
  const a = provided.trim()
  const b = expected.trim()
  if (!a || a.length !== b.length) return false
  let difference = 0
  for (let index = 0; index < a.length; index += 1) {
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index)
  }
  return difference === 0
}

/**
 * Marks an error message as safe to show to the app. Unexpected Apps Script
 * errors keep the generic server message instead of leaking internals.
 */
function userError_(message) {
  const error = new Error(message)
  error.userMessage = true
  return error
}

/* -------------------------------------------------------------------------- */
/* Spreadsheet helpers                                                        */
/* -------------------------------------------------------------------------- */

function getSpreadsheet_() {
  const properties = PropertiesService.getScriptProperties()
  const spreadsheetId = String(
    properties.getProperty(SPREADSHEET_ID_PROPERTY) || '',
  ).trim()
  if (spreadsheetId) return SpreadsheetApp.openById(spreadsheetId)

  const active = SpreadsheetApp.getActiveSpreadsheet()
  if (!active) {
    throw userError_(
      'لا يوجد جدول مرتبط. اربط السكربت بالجدول أو أضف خاصية SPREADSHEET_ID.',
    )
  }
  return active
}

function ensureWritebackSheets_() {
  const spreadsheet = getSpreadsheet_()
  ensureSheet_(spreadsheet, DAILY_SHEET_NAME, DAILY_HEADERS)
  ensureSheet_(spreadsheet, SNAPSHOT_SHEET_NAME, SNAPSHOT_HEADERS)
}

function ensureSheet_(spreadsheet, name, headers) {
  let sheet = spreadsheet.getSheetByName(name)
  if (!sheet) {
    sheet = spreadsheet.insertSheet(name)
  }

  const lastRow = sheet.getLastRow()
  if (lastRow === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
  } else {
    const existing = sheet
      .getRange(1, 1, 1, headers.length)
      .getValues()[0]
      .map(function (value) {
        return String(value || '').trim()
      })
    const mismatch = headers.some(function (header, index) {
      return existing[index] !== header
    })
    if (mismatch) {
      throw userError_(
        'التبويب «' +
          name +
          '» موجود لكن ترويسته لا تطابق نسخة التطبيق. أعد تسميته أو احتفظ بنسخة منه ثم احذفه ليُنشأ من جديد.',
      )
    }
  }

  const header = sheet.getRange(1, 1, 1, headers.length)
  header
    .setFontWeight('bold')
    .setFontColor('#ffffff')
    .setBackground('#0b4f5c')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(false)
  sheet.setFrozenRows(1)
  sheet.setRowHeight(1, 30)
  const widths = name === DAILY_SHEET_NAME ? DAILY_WIDTHS : SNAPSHOT_WIDTHS
  widths.forEach(function (width, index) {
    sheet.setColumnWidth(index + 1, width)
  })
  return sheet
}

/**
 * Replaces all rows for one date and keeps a single date group. This makes
 * retries and re-approvals idempotent, unlike append-only writes.
 */
function rewriteDateRows_(sheet, width, date, newRows) {
  const lastRow = sheet.getLastRow()
  let keptRows = []
  if (lastRow > 1) {
    const existingRows = sheet.getRange(2, 1, lastRow - 1, width).getValues()
    keptRows = existingRows.filter(function (row) {
      const hasContent = row.some(function (cell) {
        return String(cell || '').trim() !== ''
      })
      if (!hasContent) return false
      return dateKey_(row[0]) !== date
    })
  }

  const allRows = keptRows.concat(newRows)
  allRows.sort(function (a, b) {
    return dateKey_(b[0]).localeCompare(dateKey_(a[0]))
  })

  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, width).clearContent()
  }
  if (allRows.length > 0) {
    sheet.getRange(2, 1, allRows.length, width).setValues(allRows)
  }
  return newRows.length
}

function dateKey_(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone(),
      'yyyy-MM-dd',
    )
  }
  return String(value || '').trim().slice(0, 10)
}

function sheetUrl_(spreadsheet, sheet) {
  return (
    'https://docs.google.com/spreadsheets/d/' +
    spreadsheet.getId() +
    '/edit#gid=' +
    sheet.getSheetId()
  )
}

/* -------------------------------------------------------------------------- */
/* Responses                                                                  */
/* -------------------------------------------------------------------------- */

function json_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  )
}

function fail_(code, message) {
  return json_({
    ok: false,
    code: code,
    message: message,
    serverTime: new Date().toISOString(),
  })
}
