"""Build the full offline Excel replica of the leave/attendance app.

The workbook is generated from ``src/data/seed.json`` and the same defaults the
web app uses. Run from the ``leave-app`` directory:

    python scripts/build_full_workbook.py

Output: ``public/excel/leave-system-full.xlsx``
"""

from __future__ import annotations

import datetime as dt
import json
import math
from collections import Counter
from pathlib import Path

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.page import PageMargins
from openpyxl.worksheet.properties import PageSetupProperties
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.hyperlink import Hyperlink
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.worksheet.views import Pane
from openpyxl.worksheet.pagebreak import Break

ROOT = Path(__file__).resolve().parents[1]
SEED_PATH = ROOT / "src" / "data" / "seed.json"
OUT_PATH = ROOT / "public" / "excel" / "leave-system-full.xlsx"

REPORT_DATE = "2026-12-01"
UPDATED_LABEL = "1/12/2026"

# App palette (src/styles/base.css)
PRIMARY = "0D3B4F"
PRIMARY_2 = "146166"
PRIMARY_SOFT = "E4F1F1"
PRIMARY_SOFTER = "F0F8F8"
INK = "152B36"
INK_2 = "3D5561"
MUTED = "748791"
LINE = "DBE7EA"
LINE_STRONG = "C6D7DB"
ACCENT = "D9A441"
ACCENT_SOFT = "FBF0D9"
GREEN = "1B8B61"
GREEN_DEEP = "146A4A"
GREEN_SOFT = "E7F6EE"
AMBER = "B96A17"
AMBER_SOFT = "FDF0DF"
ROSE = "B34658"
ROSE_SOFT = "FCECEF"
BLUE = "2A6F97"
BLUE_SOFT = "E8F2F8"
SLATE = "5A6F7B"
SLATE_SOFT = "EAF0F3"
WHITE = "FFFFFF"
GREY_PRINT = "A6A6A6"

FONT_UI = "Segoe UI"
FONT_PRINT = "Arabic Typesetting"

THIN = Side(style="thin", color=LINE)
THIN_DARK = Side(style="thin", color="8EA0A8")
MEDIUM_DARK = Side(style="medium", color="000000")
DOUBLE_DARK = Side(style="double", color="000000")
BORDER_LIGHT = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
BORDER_DARK = Border(left=MEDIUM_DARK, right=MEDIUM_DARK, top=MEDIUM_DARK, bottom=MEDIUM_DARK)
BORDER_DOUBLE = Border(
    left=DOUBLE_DARK, right=DOUBLE_DARK, top=DOUBLE_DARK, bottom=DOUBLE_DARK
)

ARABIC_WEEKDAYS = [
    "الأحد",
    "الاثنين",
    "الثلاثاء",
    "الأربعاء",
    "الخميس",
    "الجمعة",
    "السبت",
]
ARABIC_MONTHS = [
    "يناير",
    "فبراير",
    "مارس",
    "أبريل",
    "مايو",
    "يونيو",
    "يوليو",
    "أغسطس",
    "سبتمبر",
    "أكتوبر",
    "نوفمبر",
    "ديسمبر",
]

BATCH_LABELS = {"1": "الدفعة الأولى", "2": "الدفعة الثانية", "3": "الدفعة الثالثة"}
BATCH_PRINT_LABELS = {"1": "الدفع الأول", "2": "الدفع الثاني", "3": "الدفع الثالث"}
STATUS_LABELS = {
    "present": "حاضر",
    "leave": "في إجازة",
    "unassigned": "تحت التوزيع",
    "unscheduled": "غير مجدول",
}
SOURCE_LABELS = {
    "batch": "دفعة",
    "cycle": "دورة",
    "permit": "إذن فردي",
    "mission": "مأمورية",
    "daily": "يومي",
    "none": "بدون خدمة",
}

PERMIT_TYPES = [
    {"name": "إذن خدمات", "days": 14, "deductsLeave": True},
    {"name": "إذن بروجي", "days": 14, "deductsLeave": True},
    {"name": "إذن مطبخ", "days": 14, "deductsLeave": True},
    {"name": "إذن تعيين", "days": 14, "deductsLeave": True},
    {"name": "إذن بوفية", "days": 14, "deductsLeave": True},
    {"name": "إذن مسجد", "days": 14, "deductsLeave": True},
    {"name": "إذن مكواة", "days": 14, "deductsLeave": True},
    {"name": "إذن جيم", "days": 14, "deductsLeave": True},
    {"name": "إذن التشجير", "days": 14, "deductsLeave": True},
    {"name": "إذن الشئون", "days": 14, "deductsLeave": True},
    {"name": "إذن سائقي السيد المشرف", "days": 15, "deductsLeave": True},
    {"name": "إذن عساكر السيد المشرف", "days": 15, "deductsLeave": True},
    {"name": "إذن مأمورية", "days": 15, "deductsLeave": False},
    {"name": "يومي", "days": 0, "deductsLeave": False},
]

DEFAULT_SETTINGS = {
    "orgName": "سرية أمن المجندين",
    "batches": {
        "start": "2026-10-03",
        "workDays": 20,
        "leaveDays": 10,
        "offset": 10,
        "count": 3,
    },
    "defaults": {"workDays": 14, "leaveDays": 14, "lookaheadDays": 7},
    "coverage": {"enabled": True},
}

PERMIT_DOC_SERVICES = [
    ("بروجي", "اذون البروجي"),
    ("مطبخ", "اذون المطبخ"),
    ("تعيين", "اذون التعيين"),
    ("بوفية", "اذون البوفيه"),
    ("مسجد", "اذون المسجد"),
    ("مكواة", "اذون المكواه"),
    ("جيم", "اذون الجيم"),
    ("تشجير", "اذون التشجير"),
    ("شئون", "شئون المجندين"),
    ("عساكر السيد المشرف", "عساكر السيد مشرف الامن"),
    ("سائقي السيد المشرف", "سائقي السيد مشرف الامن"),
]
OPS_SUPPORT_SERVICES = [
    ("مطبخ", "المطبخ"),
    ("بوفية", "البوفيه"),
    ("تعيين", "التعيين"),
    ("بروجي", "البروجي"),
    ("جيم", "الجيم"),
    ("تشجير", "التشجير"),
    ("مكواة", "المكواه"),
    ("مسجد", "المسجد"),
]
OFFICER_SERVICES = ["شئون", "عساكر السيد المشرف", "سائقي السيد المشرف"]
OFFICER_LABELS = {
    "شئون": "شئون المجندين",
    "عساكر السيد المشرف": "عساكر السيد المشرف",
    "سائقي السيد المشرف": "سائق",
}
GATE_SERVICES = {"استعلامات", "بوابة امامية", "بوابة خلفية", "حماية"}


# ---------------------------------------------------------------------------
# Date and data helpers
# ---------------------------------------------------------------------------


def parse_date(text: str) -> dt.date:
    return dt.date.fromisoformat(text)


def add_days(iso: str, days: int) -> str:
    return (parse_date(iso) + dt.timedelta(days=days)).isoformat()


def diff_days(later: str, earlier: str) -> int:
    return (parse_date(later) - parse_date(earlier)).days


def format_short(iso: str) -> str:
    y, m, d = iso.split("-")
    return f"{int(d)}/{int(m)}/{y}"


def format_day_month(iso: str) -> str:
    return f"{int(iso[8:10])}/{int(iso[5:7])}"


def format_dashed(iso: str) -> str:
    y, m, d = iso.split("-")
    return f"{int(d)}-{int(m)}-{y}"


def weekday_name(iso: str) -> str:
    return ARABIC_WEEKDAYS[parse_date(iso).weekday() + 1 if parse_date(iso).weekday() < 6 else 0]


def long_date(iso: str) -> str:
    d = parse_date(iso)
    return f"{d.day} {ARABIC_MONTHS[d.month - 1]} {d.year}"


def full_date(iso: str) -> str:
    d = parse_date(iso)
    return f"{ARABIC_WEEKDAYS[(d.weekday() + 1) % 7]} {long_date(iso)}"


def batch_label(batch: str) -> str:
    return BATCH_LABELS.get(batch, "الخدمات المساندة")


def is_mission(employee: dict) -> bool:
    return "مأمور" in (employee.get("permitType") or "") or "مأمور" in (
        employee.get("type") or ""
    )


def is_daily(employee: dict) -> bool:
    return employee["service"].strip() == "يومي" or (employee.get("type") or "").strip() == "يومي"


def is_unassigned(employee: dict) -> bool:
    return not employee["service"].strip()


def is_gate(service: str) -> bool:
    service = service.strip()
    return service in GATE_SERVICES or service.startswith("بوابة") or "استعلام" in service


def effective_permit_status(permit: dict, date: str) -> str:
    if permit.get("status") in ("ملغي", "منتهي"):
        return permit["status"]
    return "منتهي" if permit["returnDate"] <= date else "نشط"


def leave_cycle_length(employee: dict, settings: dict) -> int:
    if employee.get("batch"):
        batches = settings["batches"]
        return max(1, batches["workDays"] + batches["leaveDays"])
    personal = max(0, int(employee.get("workDays") or 0)) + max(
        0, int(employee.get("leaveDays") or 0)
    )
    if personal > 0:
        return personal
    defaults = settings["defaults"]
    return max(1, defaults["workDays"] + defaults["leaveDays"])


def deduction_shift_days(
    employee: dict,
    leave_start: str,
    leave_days: int,
    cycle_length: int,
    adjustments: list[dict],
) -> int:
    """Days a recorded deduction moves this leave forward.

    Mirrors src/lib/calc.ts deductionShiftDays: negative adjustments in the
    cycle before the leave delay its start, while the return date is unchanged.
    """
    if leave_days <= 0 or cycle_length <= 0 or not adjustments:
        return 0
    window_start = add_days(leave_start, -cycle_length)
    # A manual permit is its own leave request: deductions already applied to
    # it must not delay the regular cycle that follows it a second time.
    permit_start = employee.get("permitStart")
    if permit_start and window_start < permit_start < leave_start:
        lower_bound = permit_start
    else:
        lower_bound = window_start
    total = 0
    for item in adjustments:
        if item.get("employeeId") != employee["id"]:
            continue
        days = item.get("days") or 0
        if days >= 0:
            continue
        when = item.get("date")
        if not when or when <= lower_bound or when > leave_start:
            continue
        total += int(round(abs(days)))
    return min(total, max(0, leave_days - 1))


def calc_employee(
    employee: dict,
    date: str,
    settings: dict,
    adjustments: list[dict] | None = None,
) -> dict:
    """Mirror src/lib/calc.ts calcEmployee for the default exception-free state."""
    adjustments = adjustments or []
    if is_unassigned(employee):
        return {
            "status": "unassigned",
            "statusLabel": STATUS_LABELS["unassigned"],
            "leaveStart": None,
            "returnDate": None,
            "nextLeave": None,
            "source": "none",
            "cycleStart": None,
            "deductionShift": 0,
        }

    if is_mission(employee):
        return {
            "status": "present",
            "statusLabel": "حاضر",
            "leaveStart": None,
            "returnDate": None,
            "nextLeave": None,
            "source": "mission",
            "cycleStart": None,
            "deductionShift": 0,
        }

    if is_daily(employee):
        return {
            "status": "present",
            "statusLabel": "حاضر",
            "leaveStart": None,
            "returnDate": None,
            "nextLeave": None,
            "source": "daily",
            "cycleStart": None,
            "deductionShift": 0,
        }

    if (
        employee.get("permitType")
        and employee.get("permitStart")
        and employee.get("permitEnd")
    ):
        permit_start = employee["permitStart"]
        permit_end = employee["permitEnd"]
        permit_days = max(0, diff_days(permit_end, permit_start))
        shift = deduction_shift_days(
            employee,
            permit_start,
            permit_days,
            leave_cycle_length(employee, settings),
            adjustments,
        )
        effective_start = add_days(permit_start, shift)
        if effective_start <= date < permit_end:
            return {
                "status": "leave",
                "statusLabel": "في إجازة",
                "leaveStart": effective_start,
                "returnDate": permit_end,
                "nextLeave": effective_start,
                "source": "permit",
                "cycleStart": None,
                "deductionShift": shift,
            }
        if permit_start <= date < effective_start:
            return {
                "status": "present",
                "statusLabel": "حاضر",
                "leaveStart": effective_start,
                "returnDate": permit_end,
                "nextLeave": effective_start,
                "source": "permit",
                "cycleStart": None,
                "deductionShift": shift,
            }

    if employee.get("batch"):
        batch = int(employee["batch"])
        batch_settings = settings["batches"]
        anchor = add_days(batch_settings["start"], (batch - 1) * batch_settings["offset"])
        work = batch_settings["workDays"]
        leave = batch_settings["leaveDays"]
        cycle_length = work + leave
        if date < anchor:
            base_leave_start = add_days(anchor, work)
            return_date = add_days(base_leave_start, leave)
            shift = deduction_shift_days(
                employee, base_leave_start, leave, cycle_length, adjustments
            )
            leave_start = add_days(base_leave_start, shift)
            return {
                "status": "present",
                "statusLabel": "حاضر",
                "leaveStart": leave_start,
                "returnDate": return_date,
                "nextLeave": leave_start,
                "source": "batch",
                "cycleStart": anchor,
                "deductionShift": shift,
            }
        elapsed = diff_days(date, anchor)
        position = elapsed % cycle_length
        cycle_start = add_days(anchor, (elapsed // cycle_length) * cycle_length)
        base_leave_start = add_days(cycle_start, work)
        return_date = add_days(base_leave_start, leave)
        shift = deduction_shift_days(
            employee, base_leave_start, leave, cycle_length, adjustments
        )
        leave_start = add_days(base_leave_start, shift)
        status = "leave" if leave > 0 and date >= leave_start else "present"
        return {
            "status": status,
            "statusLabel": STATUS_LABELS[status],
            "leaveStart": leave_start,
            "returnDate": return_date,
            "nextLeave": leave_start,
            "source": "batch",
            "cycleStart": cycle_start,
            "deductionShift": shift,
        }

    work = max(0, int(employee.get("workDays") or 0))
    leave = max(0, int(employee.get("leaveDays") or 0))
    cycle_length = work + leave
    if not employee.get("cycleStart") or cycle_length <= 0:
        return {
            "status": "unscheduled",
            "statusLabel": STATUS_LABELS["unscheduled"],
            "leaveStart": None,
            "returnDate": None,
            "nextLeave": None,
            "source": "none",
            "cycleStart": None,
        }
    elapsed = diff_days(date, employee["cycleStart"])
    position = elapsed % cycle_length
    cycle_start = add_days(date, -position)

    if employee.get("startState") == "إجازة":
        if leave > 0 and position < leave:
            leave_end = add_days(cycle_start, leave)
            shift = deduction_shift_days(
                employee, cycle_start, leave, cycle_length, adjustments
            )
            leave_start = add_days(cycle_start, shift)
            return_date = leave_end
            status = "leave" if date >= leave_start else "present"
        else:
            base_leave_start = add_days(cycle_start, cycle_length)
            return_date = add_days(base_leave_start, leave)
            shift = deduction_shift_days(
                employee, base_leave_start, leave, cycle_length, adjustments
            )
            leave_start = add_days(base_leave_start, shift)
            status = "present"
    else:
        base_leave_start = add_days(cycle_start, work)
        return_date = add_days(base_leave_start, leave)
        shift = deduction_shift_days(
            employee, base_leave_start, leave, cycle_length, adjustments
        )
        leave_start = add_days(base_leave_start, shift)
        status = "leave" if leave > 0 and date >= leave_start else "present"

    return {
        "status": status,
        "statusLabel": STATUS_LABELS[status],
        "leaveStart": leave_start,
        "returnDate": return_date,
        "nextLeave": leave_start,
        "source": "cycle",
        "cycleStart": cycle_start,
        "deductionShift": shift,
    }


def build_state() -> dict:
    seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    settings = {
        **DEFAULT_SETTINGS,
        "services": list(seed["services"]),
        "permitTypes": [dict(item) for item in PERMIT_TYPES],
        "coverage": {
            "enabled": True,
            "minimums": {service: 1 for service in seed["services"]},
        },
    }
    employees = []
    for employee in seed["employees"]:
        employees.append(dict(employee))
    employees.sort(key=lambda item: item["order"])
    return {
        "employees": employees,
        "permits": seed["permits"],
        "exceptions": seed.get("exceptions", []),
        "leaveAdjustments": seed.get("leaveAdjustments", []),
        "settings": settings,
        "services": seed["services"],
    }


# ---------------------------------------------------------------------------
# Styles and workbook utilities
# ---------------------------------------------------------------------------


def fill(color: str) -> PatternFill:
    return PatternFill("solid", fgColor=color)


def font(size=11, bold=False, color=INK, name=FONT_UI, italic=False):
    return Font(name=name, size=size, bold=bold, color=color, italic=italic)


def align(horizontal="center", vertical="center", wrap=False, reading_order=2, shrink_to_fit=False):
    return Alignment(
        horizontal=horizontal,
        vertical=vertical,
        wrap_text=wrap,
        readingOrder=reading_order,
        shrink_to_fit=shrink_to_fit,
    )


def set_widths(ws, widths: dict):
    for column, width in widths.items():
        ws.column_dimensions[column].width = width


def merge_write(
    ws,
    row: int,
    col_start: int,
    col_end: int,
    value,
    *,
    font_obj=None,
    fill_obj=None,
    align_obj=None,
    border_obj=None,
    height=None,
):
    ws.merge_cells(
        start_row=row,
        start_column=col_start,
        end_row=row,
        end_column=col_end,
    )
    cell = ws.cell(row=row, column=col_start, value=value)
    if font_obj:
        cell.font = font_obj
    if fill_obj:
        cell.fill = fill_obj
    if align_obj:
        cell.alignment = align_obj
    if border_obj:
        cell.border = border_obj
    if height:
        ws.row_dimensions[row].height = height
    for col in range(col_start, col_end + 1):
        target = ws.cell(row=row, column=col)
        if fill_obj:
            target.fill = fill_obj
        if border_obj:
            target.border = border_obj
        if align_obj:
            target.alignment = align_obj
    return cell


def style_header_row(ws, row: int, col_start: int, col_end: int, color=PRIMARY):
    for col in range(col_start, col_end + 1):
        cell = ws.cell(row=row, column=col)
        cell.fill = fill(color)
        cell.font = font(10, True, WHITE)
        cell.alignment = align("center", "center", True)
        cell.border = BORDER_LIGHT


def style_body_range(ws, row_start, row_end, col_start, col_end, size=9):
    for row in range(row_start, row_end + 1):
        for col in range(col_start, col_end + 1):
            cell = ws.cell(row=row, column=col)
            cell.font = font(size, False, INK_2)
            cell.alignment = align("center", "center", True)
            cell.border = BORDER_LIGHT


def setup_sheet(ws, landscape=False, fit_width=1, fit_height=0, margins=None):
    ws.sheet_view.rightToLeft = True
    ws.sheet_view.zoomScale = 90
    ws.page_setup.orientation = "landscape" if landscape else "portrait"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = fit_width
    ws.page_setup.fitToHeight = fit_height
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.print_options.horizontalCentered = True
    ws.page_margins = margins or PageMargins(
        left=0.3, right=0.3, top=0.45, bottom=0.45, header=0.15, footer=0.15
    )


def add_table(ws, ref: str, name: str, style="TableStyleMedium2"):
    table = Table(displayName=name, ref=ref)
    table.tableStyleInfo = TableStyleInfo(
        name=style,
        showFirstColumn=False,
        showLastColumn=False,
        showRowStripes=True,
        showColumnStripes=False,
    )
    ws.add_table(table)


def title_block(ws, title: str, subtitle: str, end_col: int):
    merge_write(
        ws,
        1,
        1,
        end_col,
        title,
        font_obj=font(20, True, WHITE, FONT_UI),
        fill_obj=fill(PRIMARY),
        align_obj=align("center", "center"),
        height=38,
    )
    merge_write(
        ws,
        2,
        1,
        end_col,
        subtitle,
        font_obj=font(10, False, "D8E8EA", FONT_UI),
        fill_obj=fill(PRIMARY),
        align_obj=align("center", "center"),
        height=24,
    )
    merge_write(
        ws,
        3,
        1,
        end_col,
        f"لقطة بيانات بتاريخ {UPDATED_LABEL} — {weekday_name(REPORT_DATE)}",
        font_obj=font(9, False, MUTED, FONT_UI),
        fill_obj=fill(PRIMARY_SOFTER),
        align_obj=align("center", "center"),
        height=22,
    )


def section_title(ws, row: int, end_col: int, text: str, sub: str = ""):
    merge_write(
        ws,
        row,
        1,
        end_col,
        text,
        font_obj=font(12, True, PRIMARY),
        fill_obj=fill(PRIMARY_SOFT),
        align_obj=align("right", "center"),
        height=24,
    )
    if sub:
        merge_write(
            ws,
            row + 1,
            1,
            end_col,
            sub,
            font_obj=font(8, False, MUTED),
            align_obj=align("right", "center"),
            height=18,
        )


def write_table(
    ws,
    start_row: int,
    headers: list[str],
    rows: list[list],
    *,
    table_name: str | None = None,
    table_style="TableStyleMedium2",
    date_columns: set[int] | None = None,
    widths: dict | None = None,
):
    for index, header in enumerate(headers, 1):
        ws.cell(row=start_row, column=index, value=header)
    style_header_row(ws, start_row, 1, len(headers))
    date_columns = date_columns or set()
    for row_index, values in enumerate(rows, start_row + 1):
        for col_index, value in enumerate(values, 1):
            cell = ws.cell(row=row_index, column=col_index, value=value)
            cell.font = font(9, False, INK_2)
            cell.alignment = align("center", "center", True)
            cell.border = BORDER_LIGHT
            if col_index in date_columns and value:
                cell.number_format = "dd/mm/yyyy"
    if table_name:
        ref = f"A{start_row}:{chr(64 + len(headers))}{start_row + len(rows)}"
        add_table(ws, ref, table_name, table_style)
    if widths:
        set_widths(ws, widths)
    return start_row + 1 + len(rows)


def status_fill(status: str) -> str:
    return {"present": GREEN_SOFT, "leave": AMBER_SOFT, "unassigned": SLATE_SOFT}.get(
        status, PRIMARY_SOFTER
    )


def status_font_color(status: str) -> str:
    return {"present": GREEN_DEEP, "leave": AMBER, "unassigned": SLATE}.get(
        status, INK
    )


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------


def build_dashboard(wb: Workbook, state: dict, calcs: list[dict]):
    ws = wb.active
    ws.title = "لوحة التحكم"
    ws.sheet_properties.tabColor = ACCENT
    setup_sheet(ws, landscape=False, fit_width=1, fit_height=1)
    ws.print_area = "A1:O42"
    set_widths(ws, {column: 5.0 for column in "ABCDEFGHIJKLMNO"})
    title_block(
        ws,
        "لوحة متابعة الإجازات والتشغيل",
        f"{state['settings']['orgName']} — نسخة Excel كاملة تعمل دون إنترنت",
        15,
    )

    service_counts = Counter(item["employee"]["service"] or "تحت التوزيع" for item in calcs)
    status_counts = Counter(item["status"] for item in calcs)
    missions = sum(1 for item in calcs if item["source"] == "mission")
    daily = sum(1 for item in calcs if item["source"] == "daily")
    present = status_counts["present"]
    leave = status_counts["leave"]
    unassigned = status_counts["unassigned"]

    cards = [
        ("إجمالي الأفراد", len(calcs), PRIMARY, PRIMARY_SOFTER),
        ("حاضر", present, GREEN_DEEP, GREEN_SOFT),
        ("في إجازة", leave, AMBER, AMBER_SOFT),
        ("مأموريات", missions, BLUE, BLUE_SOFT),
        ("تحت التوزيع", unassigned, SLATE, SLATE_SOFT),
    ]
    starts = [1, 4, 7, 10, 13]
    for (label, value, color, bg), start in zip(cards, starts):
        merge_write(
            ws,
            5,
            start,
            start + 2,
            label,
            font_obj=font(9, True, MUTED),
            fill_obj=fill(bg),
            align_obj=align("center", "center"),
            height=21,
        )
        merge_write(
            ws,
            6,
            start,
            start + 2,
            value,
            font_obj=font(22, True, color),
            fill_obj=fill(bg),
            align_obj=align("center", "center"),
            height=38,
        )
        merge_write(
            ws,
            7,
            start,
            start + 2,
            f"من {len(calcs)} فردًا"
            if label != "إجمالي الأفراد"
            else state["settings"]["orgName"],
            font_obj=font(7.5, False, MUTED),
            fill_obj=fill(bg),
            align_obj=align("center", "center"),
            height=18,
        )

    # Service coverage table (left).
    merge_write(
        ws,
        9,
        1,
        8,
        "تغطية الخدمات اليوم",
        font_obj=font(11, True, WHITE),
        fill_obj=fill(PRIMARY_2),
        align_obj=align("right", "center"),
        height=23,
    )
    merge_write(
        ws,
        10,
        1,
        3,
        "الخدمة",
        font_obj=font(7, True, WHITE),
        fill_obj=fill(PRIMARY),
        align_obj=align("center", "center", True),
        border_obj=BORDER_LIGHT,
        height=28,
    )
    for idx, header in enumerate(["الإجمالي", "حاضر", "إجازة", "تحت التوزيع", "الحالة"], 4):
        cell = ws.cell(row=10, column=idx, value=header)
        cell.font = font(7, True, WHITE)
        cell.fill = fill(PRIMARY)
        cell.alignment = align("center", "center", True)
        cell.border = BORDER_LIGHT
    ws.row_dimensions[10].height = 28
    service_rows = []
    seen_services = set()
    for summary_item in sorted(
        [
            {
                "service": service,
                "total": count,
                "present": sum(
                    1
                    for item in calcs
                    if (item["employee"]["service"] or "تحت التوزيع") == service
                    and item["status"] == "present"
                ),
                "leave": sum(
                    1
                    for item in calcs
                    if (item["employee"]["service"] or "تحت التوزيع") == service
                    and item["status"] == "leave"
                ),
            }
            for service, count in service_counts.items()
        ],
        key=lambda item: (
            state["settings"]["services"].index(item["service"])
            if item["service"] in state["settings"]["services"]
            else 999
        ),
    ):
        if summary_item["service"] in seen_services:
            continue
        seen_services.add(summary_item["service"])
        minimum = 1
        coverage = "مغطى" if summary_item["present"] >= minimum else f"نقص {minimum - summary_item['present']}"
        service_rows.append([summary_item["service"], summary_item["total"], summary_item["present"], summary_item["leave"], 0, coverage])

    row = 11
    for service_row in service_rows:
        merge_write(
            ws,
            row,
            1,
            3,
            service_row[0],
            font_obj=font(8, False, INK_2),
            align_obj=align("right", "center", True),
            border_obj=BORDER_LIGHT,
            height=15,
        )
        ws.cell(row=row, column=1).alignment = align("right", "center", shrink_to_fit=True)
        for col, value in enumerate(service_row[1:], 4):
            cell = ws.cell(row=row, column=col, value=value)
            cell.font = font(8, False, INK_2)
            cell.alignment = align("center", "center", True)
            cell.border = BORDER_LIGHT
        ws.cell(row=row, column=8).fill = fill(
            GREEN_SOFT if service_row[5] == "مغطى" else AMBER_SOFT
        )
        ws.cell(row=row, column=8).font = font(
            8, True, GREEN_DEEP if service_row[5] == "مغطى" else AMBER
        )
        ws.row_dimensions[row].height = 15
        row += 1

    # Batch status (right top).
    merge_write(
        ws,
        9,
        10,
        15,
        "حالة الدفعات",
        font_obj=font(11, True, WHITE),
        fill_obj=fill(PRIMARY_2),
        align_obj=align("right", "center"),
        height=23,
    )
    batch_headers = ["الدفعة", "الإجمالي", "حاضر", "إجازة", "الحالة", "التغيير"]
    for idx, header in enumerate(batch_headers, 10):
        cell = ws.cell(row=10, column=idx, value=header)
        cell.font = font(7, True, WHITE)
        cell.fill = fill(PRIMARY)
        cell.alignment = align("center", "center", True)
        cell.border = BORDER_LIGHT
    batch_rows = []
    for batch in ["1", "2", "3"]:
        group = [item for item in calcs if item["employee"]["batch"] == batch]
        if not group:
            continue
        leave_count = sum(1 for item in group if item["status"] == "leave")
        present_count = sum(1 for item in group if item["status"] == "present")
        status = "leave" if leave_count == len(group) else "present" if present_count == len(group) else "mixed"
        label = {"leave": "إجازة", "present": "حاضر", "mixed": "مختلط"}[status]
        first = group[0]
        # The batch card shows the nearest event for the whole group. A single
        # shifted employee must not make the whole batch look delayed.
        changes = []
        for item in group:
            if item["status"] == "present" and item["leaveStart"]:
                changes.append(item["leaveStart"])
            elif item["status"] == "leave" and item["returnDate"]:
                changes.append(item["returnDate"])
        next_change = min(changes) if changes else first["leaveStart"]
        batch_rows.append(
            [batch_label(batch).replace("الدفعة ", ""), len(group), present_count, leave_count, label, format_day_month(next_change)]
        )
    row = 11
    for batch_row in batch_rows:
        for col, value in enumerate(batch_row, 10):
            cell = ws.cell(row=row, column=col, value=value)
            cell.font = font(8, False, INK_2)
            cell.alignment = align("center", "center", True)
            cell.border = BORDER_LIGHT
        ws.cell(row=row, column=14).fill = fill(
            GREEN_SOFT if batch_row[4] == "حاضر" else AMBER_SOFT if batch_row[4] == "إجازة" else SLATE_SOFT
        )
        ws.cell(row=row, column=14).font = font(
            8, True, GREEN_DEEP if batch_row[4] == "حاضر" else AMBER if batch_row[4] == "إجازة" else SLATE
        )
        ws.row_dimensions[row].height = 20
        row += 1

    # Attendance summary (right middle).
    merge_write(
        ws,
        16,
        10,
        15,
        "ملخص الحضور",
        font_obj=font(11, True, WHITE),
        fill_obj=fill(PRIMARY_2),
        align_obj=align("right", "center"),
        height=23,
    )
    leave_summary = [
        ("إجمالي الأفراد", len(calcs)),
        ("حاضر", present),
        ("في إجازة", leave),
        ("مأموريات", missions),
        ("يومي", daily),
        ("تحت التوزيع", unassigned),
    ]
    for idx, (label, value) in enumerate(leave_summary):
        row = 17 + idx
        ws.merge_cells(start_row=row, start_column=10, end_row=row, end_column=12)
        ws.merge_cells(start_row=row, start_column=13, end_row=row, end_column=15)
        left = ws.cell(row=row, column=10, value=label)
        right = ws.cell(row=row, column=13, value=value)
        left.font = font(8, False, INK_2)
        right.font = font(9, True, PRIMARY if idx < 4 else AMBER)
        for cell in (left, right):
            cell.fill = fill(PRIMARY_SOFTER)
            cell.alignment = align("right" if cell is left else "center", "center")
            cell.border = BORDER_LIGHT
        ws.row_dimensions[row].height = 19

    # Status share table (right lower).
    merge_write(
        ws,
        24,
        10,
        15,
        "توزيع الحالات اليوم",
        font_obj=font(11, True, WHITE),
        fill_obj=fill(PRIMARY_2),
        align_obj=align("right", "center"),
        height=22,
    )
    merge_write(ws, 25, 10, 12, "الحالة", font_obj=font(8, True, WHITE), fill_obj=fill(PRIMARY), align_obj=align("center", "center"), height=18)
    merge_write(ws, 25, 13, 14, "العدد", font_obj=font(8, True, WHITE), fill_obj=fill(PRIMARY), align_obj=align("center", "center"), height=18)
    merge_write(ws, 25, 15, 15, "النسبة", font_obj=font(8, True, WHITE), fill_obj=fill(PRIMARY), align_obj=align("center", "center"), height=18)
    total_people = max(1, len(calcs))
    status_rows = [
        ("حاضر", present, "present"),
        ("في إجازة", leave, "leave"),
        ("تحت التوزيع", unassigned, "unassigned"),
    ]
    for offset, (label, value, key) in enumerate(status_rows):
        row = 26 + offset
        merge_write(ws, row, 10, 12, label, font_obj=font(8, True, status_font_color(key)), fill_obj=fill(status_fill(key)), align_obj=align("right", "center"), height=17)
        merge_write(ws, row, 13, 14, value, font_obj=font(9, True, status_font_color(key)), fill_obj=fill(status_fill(key)), align_obj=align("center", "center"), height=17)
        merge_write(ws, row, 15, 15, value / total_people, font_obj=font(8, False, MUTED), fill_obj=fill(status_fill(key)), align_obj=align("center", "center"), height=17)
        ws.cell(row=row, column=15).number_format = "0%"
    merge_write(
        ws,
        29,
        10,
        15,
        f"مأموريات: {missions} · يومي: {daily}",
        font_obj=font(7.5, False, MUTED),
        fill_obj=fill(PRIMARY_SOFTER),
        align_obj=align("center", "center", True),
        height=26,
    )

    # Lookahead.
    merge_write(
        ws,
        30,
        1,
        7,
        "الأيام القادمة — حركة الإجازات",
        font_obj=font(11, True, WHITE),
        fill_obj=fill(PRIMARY_2),
        align_obj=align("right", "center"),
        height=23,
    )
    headers = ["اليوم", "التاريخ", "حاضر", "إجازة", "بداية", "عودة"]
    for idx, header in enumerate(headers, 1):
        cell = ws.cell(row=31, column=idx, value=header)
        cell.font = font(8, True, WHITE)
        cell.fill = fill(PRIMARY)
        cell.alignment = align("center", "center")
        cell.border = BORDER_LIGHT
    ws.row_dimensions[31].height = 19
    lookahead = []
    for offset in range(7):
        day = add_days(REPORT_DATE, offset)
        day_calcs = [
            calc_employee(
                employee,
                day,
                state["settings"],
                state.get("leaveAdjustments", []),
            )
            for employee in state["employees"]
        ]
        lookahead.append(
            [
                weekday_name(day),
                format_day_month(day),
                sum(1 for item in day_calcs if item["status"] == "present"),
                sum(1 for item in day_calcs if item["status"] == "leave"),
                sum(1 for item in day_calcs if item["status"] == "present" and item["nextLeave"] == day),
                sum(1 for item in day_calcs if item["status"] == "leave" and item["returnDate"] == day),
            ]
        )
    for idx, values in enumerate(lookahead, 32):
        for col, value in enumerate(values, 1):
            cell = ws.cell(row=idx, column=col, value=value)
            cell.font = font(8, False, INK_2)
            cell.alignment = align("center", "center")
            cell.border = BORDER_LIGHT
        ws.row_dimensions[idx].height = 13
        if idx == 32:
            for col in range(1, 7):
                ws.cell(row=idx, column=col).fill = fill(ACCENT_SOFT)

    # Quick sheet links in a single row.
    merge_write(
        ws,
        39,
        1,
        15,
        "أوراق الملف — اضغط على أي ورقة للانتقال إليها",
        font_obj=font(8, True, MUTED),
        fill_obj=fill(PRIMARY_SOFT),
        align_obj=align("right", "center"),
        height=18,
    )
    links = [
        ("الأفراد", "الأفراد!A1", f"{len(calcs)} فردًا"),
        ("الإعدادات", "الإعدادات!A1", "القيم الافتراضية"),
        ("الأذونات", "الأذونات!A1", f"{len(state['permits'])} أذونات"),
        ("اليومية", "اليومية!A1", "حالة اليوم"),
        ("الكشوف", "طباعة المجندين!A1", "3 أقسام"),
    ]
    for idx, (label, target, note) in enumerate(links):
        start = 1 + idx * 3
        merge_write(
            ws,
            40,
            start,
            start + 2,
            f"{label}\n{note}",
            font_obj=font(7.5, True, BLUE),
            fill_obj=fill(PRIMARY_SOFTER),
            align_obj=align("center", "center", True),
            border_obj=BORDER_LIGHT,
            height=30,
        )
        cell = ws.cell(row=40, column=start)
        cell.hyperlink = Hyperlink(ref=cell.coordinate, location=target)

    merge_write(
        ws,
        42,
        1,
        15,
        "تم إنشاء الملف من بيانات التطبيق. الخلايا الملوّنة والجداول قابلة للفرز والتصفية، ويمكن طباعة كشوف المجندين والأذونات والتشغيل مباشرة.",
        font_obj=font(8, False, MUTED),
        fill_obj=fill(PRIMARY_SOFTER),
        align_obj=align("center", "center", True),
        height=26,
    )


# ---------------------------------------------------------------------------
# Employees
# ---------------------------------------------------------------------------


def build_employees(wb: Workbook, state: dict, calcs: list[dict]):
    ws = wb.create_sheet("الأفراد")
    ws.sheet_properties.tabColor = GREEN
    setup_sheet(ws, landscape=True)
    ws.print_area = "A1:S124"
    set_widths(
        ws,
        {
            "A": 4,
            "B": 12,
            "C": 30,
            "D": 20,
            "E": 12,
            "F": 12,
            "G": 10,
            "H": 8,
            "I": 8,
            "J": 22,
            "K": 18,
            "L": 12,
            "M": 12,
            "N": 12,
            "O": 12,
            "P": 12,
            "Q": 11,
            "R": 30,
            "S": 18,
        },
    )
    title_block(
        ws,
        "سجل الأفراد",
        "بيانات الأفراد والخدمات والدفعات والدورات — مرتّب حسب ترتيب الكشف",
        19,
    )
    headers = [
        "م",
        "كود",
        "الاسم",
        "الخدمة / الموقع",
        "الدفعة",
        "بداية الدورة",
        "حالة البداية",
        "أيام العمل",
        "أيام الإجازة",
        "النوع",
        "الإذن اليدوي",
        "بداية الإذن",
        "نهاية الإذن",
        "الحالة اليوم",
        "بداية الإجازة / القادمة",
        "العودة للعمل",
        "المصدر",
        "ملاحظات",
        "آخر تحديث",
    ]
    for idx, header in enumerate(headers, 1):
        ws.cell(row=5, column=idx, value=header)
    style_header_row(ws, 5, 1, len(headers))
    ws.row_dimensions[5].height = 36
    for idx, item in enumerate(calcs, 6):
        employee = item["employee"]
        values = [
            employee["order"],
            employee["id"],
            employee["name"],
            employee["service"] or "تحت التوزيع",
            batch_label(employee["batch"]),
            employee.get("cycleStart") or "",
            employee.get("startState") or "",
            employee.get("workDays") or 0,
            employee.get("leaveDays") or 0,
            employee.get("type") or "",
            employee.get("permitType") or "",
            employee.get("permitStart") or "",
            employee.get("permitEnd") or "",
            item["statusLabel"],
            item["leaveStart"] or "",
            item["returnDate"] or "",
            SOURCE_LABELS.get(item["source"], item["source"]),
            employee.get("notes") or "",
            "—",
        ]
        for col, value in enumerate(values, 1):
            cell = ws.cell(row=idx, column=col, value=value)
            cell.font = font(9, False, INK_2)
            cell.alignment = align("center", "center", True if col in (3, 4, 10, 11, 18) else False)
            cell.border = BORDER_LIGHT
            if col in (6, 12, 13, 15, 16) and value:
                cell.number_format = "dd/mm/yyyy"
        ws.cell(row=idx, column=14).fill = fill(status_fill(item["status"]))
        ws.cell(row=idx, column=14).font = font(9, True, status_font_color(item["status"]))
        ws.row_dimensions[idx].height = 20
    total_row = 6 + len(calcs)
    ws.merge_cells(start_row=total_row, start_column=1, end_row=total_row, end_column=4)
    cell = ws.cell(row=total_row, column=1, value=f"الإجمالي: {len(calcs)} فردًا")
    cell.font = font(9, True, WHITE)
    cell.fill = fill(PRIMARY_2)
    cell.alignment = align("right", "center")
    for col in range(1, 20):
        ws.cell(row=total_row, column=col).border = BORDER_LIGHT
    ws.cell(row=total_row, column=14, value=f"حاضر {sum(1 for i in calcs if i['status'] == 'present')} · إجازة {sum(1 for i in calcs if i['status'] == 'leave')}")
    ws.cell(row=total_row, column=14).font = font(9, True, WHITE)
    ws.cell(row=total_row, column=14).alignment = align("center", "center")
    ws.cell(row=total_row, column=14).fill = fill(PRIMARY_2)
    add_table(ws, f"A5:S{total_row - 1}", "tblEmployees", "TableStyleMedium2")
    ws.freeze_panes = "E6"
    ws.print_title_rows = "5:5"


# ---------------------------------------------------------------------------
# Permits
# ---------------------------------------------------------------------------


def build_permits(wb: Workbook, state: dict):
    ws = wb.create_sheet("الأذونات")
    ws.sheet_properties.tabColor = BLUE
    setup_sheet(ws, landscape=True)
    ws.print_area = "A1:K45"
    set_widths(
        ws,
        {
            "A": 4,
            "B": 7,
            "C": 28,
            "D": 18,
            "E": 20,
            "F": 11,
            "G": 8,
            "H": 11,
            "I": 11,
            "J": 12,
            "K": 30,
        },
    )
    title_block(
        ws,
        "سجل الأذونات",
        "الأذونات المسجلة والأذونات الفردية المرتبطة بالأفراد",
        11,
    )
    headers = ["م", "كود", "الاسم", "الخدمة", "نوع الإذن", "البداية", "الأيام", "العودة", "الحالة", "الارتباط", "ملاحظات"]
    for idx, header in enumerate(headers, 1):
        ws.cell(row=5, column=idx, value=header)
    style_header_row(ws, 5, 1, len(headers))
    row = 6
    for permit in state["permits"]:
        employee = next(
            (
                item
                for item in state["employees"]
                if item["id"] == permit.get("employeeId") or item["name"] == permit["name"]
            ),
            None,
        )
        values = [
            permit["order"],
            permit.get("employeeId") or employee["id"] if employee else "—",
            permit["name"],
            permit["service"],
            permit["type"],
            permit["start"],
            permit["days"],
            permit["returnDate"],
            effective_permit_status(permit, REPORT_DATE),
            "مرتبط" if employee else "غير مرتبط",
            permit.get("note") or "",
        ]
        for col, value in enumerate(values, 1):
            cell = ws.cell(row=row, column=col, value=value)
            cell.font = font(9, False, INK_2)
            cell.alignment = align("center", "center", True if col in (3, 4, 5, 11) else False)
            cell.border = BORDER_LIGHT
            if col in (6, 8):
                cell.number_format = "dd/mm/yyyy"
        status = values[8]
        ws.cell(row=row, column=9).fill = fill(
            GREEN_SOFT if status == "نشط" else SLATE_SOFT if status == "منتهي" else ROSE_SOFT
        )
        ws.cell(row=row, column=9).font = font(9, True, GREEN_DEEP if status == "نشط" else MUTED if status == "منتهي" else ROSE)
        ws.row_dimensions[row].height = 20
        row += 1
    add_table(ws, f"A5:K{row - 1}", "tblPermits", "TableStyleMedium2")

    section_title(ws, row + 1, 11, "أذونات فردية مرتبطة بالأفراد", "أذونات مرتبطة ببطاقات الأفراد")
    header_row = row + 3
    for idx, header in enumerate(["م", "كود", "الاسم", "الخدمة", "نوع الإذن", "البداية", "الأيام", "العودة", "الحالة", "المصدر", "ملاحظات"], 1):
        ws.cell(row=header_row, column=idx, value=header)
    style_header_row(ws, header_row, 1, 11)
    manual_rows = 0
    for employee in sorted(state["employees"], key=lambda item: item["order"]):
        if not (
            employee.get("permitType")
            and employee.get("permitStart")
            and employee.get("permitEnd")
        ):
            continue
        manual_rows += 1
        days = diff_days(employee["permitEnd"], employee["permitStart"])
        values = [
            manual_rows,
            employee["id"],
            employee["name"],
            employee["service"],
            employee["permitType"],
            employee["permitStart"],
            days,
            employee["permitEnd"],
            "نشط",
            "إذن فردي",
            "مرتبط ببطاقة الفرد",
        ]
        row_index = header_row + manual_rows
        for col, value in enumerate(values, 1):
            cell = ws.cell(row=row_index, column=col, value=value)
            cell.font = font(9, False, INK_2)
            cell.alignment = align("center", "center", True if col in (3, 4, 5, 11) else False)
            cell.border = BORDER_LIGHT
            if col in (6, 8):
                cell.number_format = "dd/mm/yyyy"
        ws.cell(row=row_index, column=9).fill = fill(GREEN_SOFT)
        ws.cell(row=row_index, column=9).font = font(9, True, GREEN_DEEP)
    ws.freeze_panes = "A6"
    ws.print_area = f"A1:K{header_row + max(manual_rows, 1)}"


# ---------------------------------------------------------------------------
# Daily sheet
# ---------------------------------------------------------------------------


def build_daily(wb: Workbook, state: dict, calcs: list[dict]):
    ws = wb.create_sheet("اليومية")
    ws.sheet_properties.tabColor = SLATE
    setup_sheet(ws, landscape=True)
    last = 9 + len(calcs)
    ws.print_area = f"A1:I{last + 2}"
    set_widths(
        ws,
        {
            "A": 4,
            "B": 30,
            "C": 20,
            "D": 12,
            "E": 12,
            "F": 13,
            "G": 12,
            "H": 12,
            "I": 28,
        },
    )
    title_block(
        ws,
        "اليومية — حضور وإجازات",
        f"{full_date(REPORT_DATE)} — حالة {len(calcs)} فردًا",
        9,
    )
    counts = Counter(item["status"] for item in calcs)
    merges = [
        (1, 2, f"حاضر {counts['present']}", GREEN_DEEP, GREEN_SOFT),
        (3, 4, f"في إجازة {counts['leave']}", AMBER, AMBER_SOFT),
        (5, 6, f"مأموريات {sum(1 for i in calcs if i['source'] == 'mission')}", BLUE, BLUE_SOFT),
        (7, 8, f"تحت التوزيع {counts['unassigned']}", SLATE, SLATE_SOFT),
    ]
    for start, end, text, color, bg in merges:
        merge_write(
            ws,
            5,
            start,
            end,
            text,
            font_obj=font(10, True, color),
            fill_obj=fill(bg),
            align_obj=align("center", "center"),
            height=25,
        )
    headers = ["م", "الاسم", "الخدمة", "الدفعة", "الحالة", "المصدر", "بداية الإجازة", "العودة", "ملاحظة"]
    for idx, header in enumerate(headers, 1):
        ws.cell(row=7, column=idx, value=header)
    style_header_row(ws, 7, 1, len(headers))
    for idx, item in enumerate(calcs, 8):
        employee = item["employee"]
        values = [
            employee["order"],
            employee["name"],
            employee["service"] or "تحت التوزيع",
            batch_label(employee["batch"]),
            item["statusLabel"],
            SOURCE_LABELS.get(item["source"], item["source"]),
            item["leaveStart"] or "",
            item["returnDate"] or "",
            "استثناء" if item.get("isException") else "",
        ]
        for col, value in enumerate(values, 1):
            cell = ws.cell(row=idx, column=col, value=value)
            cell.font = font(9, False, INK_2)
            cell.alignment = align("center", "center", True if col in (2, 3, 9) else False)
            cell.border = BORDER_LIGHT
            if col in (7, 8) and value:
                cell.number_format = "dd/mm/yyyy"
        ws.cell(row=idx, column=5).fill = fill(status_fill(item["status"]))
        ws.cell(row=idx, column=5).font = font(9, True, status_font_color(item["status"]))
        ws.row_dimensions[idx].height = 19
    add_table(ws, f"A7:I{last}", "tblDaily", "TableStyleMedium2")
    ws.freeze_panes = "A8"
    ws.print_title_rows = "7:7"


# ---------------------------------------------------------------------------
# Print helpers
# ---------------------------------------------------------------------------


def bw_cell(ws, row, col, value="", *, size=10, bold=False, fill_color=None, border=BORDER_DARK, align_obj=None):
    cell = ws.cell(row=row, column=col, value=value)
    cell.font = font(size, bold, "000000", FONT_PRINT)
    cell.alignment = align_obj or align("center", "center", True)
    cell.border = border
    if fill_color:
        cell.fill = fill(fill_color)
    return cell


def print_page_header(ws, row, end_col, title, subtitle=None):
    merge_write(
        ws,
        row,
        1,
        end_col,
        "وزارة الداخلية  —  قطاع الحماية المجتمعية  —  قسم الأمن",
        font_obj=font(10, True, "000000", FONT_PRINT),
        align_obj=align("center", "center"),
        height=17,
    )
    merge_write(
        ws,
        row + 1,
        1,
        end_col,
        title,
        font_obj=font(13, True, "000000", FONT_PRINT),
        align_obj=align("center", "center"),
        height=22,
    )
    if subtitle:
        merge_write(
            ws,
            row + 2,
            1,
            end_col,
            subtitle,
            font_obj=font(10, False, "000000", FONT_PRINT),
            align_obj=align("center", "center"),
            height=17,
        )
        return row + 3
    return row + 2


def bw_header_row(ws, row, headers, end_col=None):
    for col, value in enumerate(headers, 1):
        bw_cell(ws, row, col, value, size=10, bold=True, fill_color=GREY_PRINT)
    if end_col and end_col > len(headers):
        for col in range(len(headers) + 1, end_col + 1):
            bw_cell(ws, row, col, "", size=10, bold=True, fill_color=GREY_PRINT)


def set_print_sheet(ws, end_col, last_row, first_col=1):
    ws.sheet_view.rightToLeft = True
    ws.sheet_view.showGridLines = True
    ws.page_setup.orientation = "portrait"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.print_options.horizontalCentered = True
    ws.print_options.verticalCentered = False
    ws.page_margins = PageMargins(
        left=0.3, right=0.3, top=0.32, bottom=0.32, header=0.1, footer=0.1
    )
    ws.print_area = f"A1:{get_column_letter(end_col)}{last_row}"


def add_page_break(ws, row: int):
    ws.row_breaks.append(Break(id=row))
    ws.print_area = ws.print_area


def page_break_row(ws, row: int):
    ws.row_breaks.append(Break(id=row))


# ---------------------------------------------------------------------------
# Recruits print sheet
# ---------------------------------------------------------------------------


def recruits_groups(state: dict, calcs: list[dict]) -> list[dict]:
    standard = [item for item in calcs if item["source"] != "mission"]
    by_service = lambda services: sorted(
        [item for item in standard if item["employee"]["service"] in services],
        key=lambda item: item["employee"]["order"],
    )
    groups = [
        ("under", "تحت التوزيع", [item for item in standard if is_unassigned(item["employee"])]),
        (
            "daily",
            "يومي",
            [
                item
                for item in standard
                if "يومي" in (item["employee"].get("type") or "")
                or "يومي" in (item["employee"].get("permitType") or "")
            ],
        ),
        ("affairs", "شئون المجندين", by_service(["شئون"])),
        ("office", "مكتب وسائقي الأمن", by_service(["سائقي السيد المشرف", "عساكر السيد المشرف"])),
        ("kitchen", "المطبخ", by_service(["مطبخ"])),
        ("assignment", "تعيين", by_service(["تعيين"])),
        ("gym", "الجيم", by_service(["جيم"])),
        ("trees", "التشجير", by_service(["تشجير"])),
        ("canteen", "الكانتين", by_service(["بوفية"])),
        ("iron", "المكواه", by_service(["مكواة"])),
        ("mosque", "المسجد", by_service(["مسجد"])),
        ("brogy", "بروجي", by_service(["بروجي"])),
        ("protection", "الحماية", by_service(["حماية"])),
        ("services", "الخدمات", by_service(["خدمات"])),
        ("gates", "بوابات", by_service(["بوابة امامية", "بوابة خلفية"])),
        ("inquiries", "استعلامات", by_service(["استعلامات"])),
    ]
    return [{"key": key, "title": title, "calcs": list(items)} for key, title, items in groups if items]


def write_recruits_group(ws, row: int, group: dict) -> int:
    merge_write(
        ws,
        row,
        1,
        7,
        group["title"],
        font_obj=font(11, True, "000000", FONT_PRINT),
        fill_obj=fill(GREY_PRINT),
        align_obj=align("center", "center"),
        border_obj=BORDER_DARK,
        height=18,
    )
    row += 1
    bw_header_row(ws, row, ["الرقم", "الاسم", "حضور", "الاجازات", "من يوم", "حتى يوم", "غياب"], 7)
    ws.row_dimensions[row].height = 17
    row += 1
    for index, item in enumerate(group["calcs"], 1):
        employee = item["employee"]
        values = [
            f"{index}.",
            employee["name"],
            "ح ✓" if item["status"] == "present" else "",
            "أ ✓" if item["status"] == "leave" else "",
            format_day_month(item["leaveStart"]) if item["status"] == "leave" and item["leaveStart"] else "",
            format_day_month(item["returnDate"]) if item["status"] == "leave" and item["returnDate"] else "",
            "",
        ]
        for col, value in enumerate(values, 1):
            cell = bw_cell(ws, row, col, value, size=9.5)
            if col == 2:
                cell.alignment = align("right", "center")
        ws.row_dimensions[row].height = 14.2
        row += 1
    return row


def write_recruits_summary(ws, row: int, calcs: list[dict]) -> int:
    mission_count = sum(1 for item in calcs if item["source"] == "mission")
    mission_ids = {item["employee"]["id"] for item in calcs if item["source"] == "mission"}
    present = sum(1 for item in calcs if item["status"] == "present" and item["employee"]["id"] not in mission_ids)
    leave = sum(1 for item in calcs if item["status"] == "leave" and item["employee"]["id"] not in mission_ids)
    absent = sum(1 for item in calcs if item["status"] in ("unassigned", "unscheduled"))
    headers = ["حضور", "الإجازات", "غياب", "مأموريات", "سجن", "مرضى", "خوارج", "الإجمالي"]
    values = [present, leave, absent, mission_count, 0, 0, 0, len(calcs)]
    for col, header in enumerate(headers, 1):
        bw_cell(ws, row, col, header, size=10, bold=True, fill_color=GREY_PRINT)
    row += 1
    for col, value in enumerate(values, 1):
        bw_cell(ws, row, col, value, size=11, bold=True)
    ws.row_dimensions[row].height = 20
    return row + 1


def build_recruits_print(wb: Workbook, state: dict, calcs: list[dict]):
    ws = wb.create_sheet("طباعة المجندين")
    ws.sheet_properties.tabColor = "7F7F7F"
    set_widths(
        ws,
        {"A": 6.5, "B": 30, "C": 8, "D": 9, "E": 10, "F": 10, "G": 8, "H": 8},
    )
    groups = recruits_groups(state, calcs)
    page_keys = [
        ["under", "daily", "affairs", "office"],
        ["kitchen", "assignment", "gym", "trees", "canteen", "iron", "mosque"],
        ["brogy", "protection", "services"],
        ["gates", "inquiries"],
    ]
    row = 1
    page_starts = []
    for page_index, keys in enumerate(page_keys, 1):
        page_starts.append(row)
        page_groups = [group for group in groups if group["key"] in keys]
        if page_index == 1:
            row = write_recruits_summary(ws, row, calcs)
            merge_write(
                ws,
                row,
                1,
                7,
                f"يومية مجندين قسم الأمن عن يوم {weekday_name(REPORT_DATE)} {format_dashed(REPORT_DATE)}",
                font_obj=font(12, True, "000000", FONT_PRINT),
                align_obj=align("center", "center"),
                height=24,
            )
            row += 1
        for group in page_groups:
            row = write_recruits_group(ws, row, group)
            row += 1
        if page_index == 4:
            missions = sorted(
                [item for item in calcs if item["source"] == "mission"],
                key=lambda item: item["employee"]["order"],
            )
            merge_write(
                ws,
                row,
                1,
                7,
                "مأموريات خارجية",
                font_obj=font(11, True, "000000", FONT_PRINT),
                fill_obj=fill(GREY_PRINT),
                align_obj=align("center", "center"),
                border_obj=BORDER_DARK,
                height=18,
            )
            row += 1
            bw_cell(ws, row, 1, "م", size=9, bold=True, fill_color=GREY_PRINT)
            merge_write(ws, row, 2, 5, "الاسم", font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DARK, height=17)
            merge_write(ws, row, 6, 7, "التشغيل / الملاحظات", font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DARK, height=17)
            row += 1
            for index, item in enumerate(missions, 1):
                employee = item["employee"]
                bw_cell(ws, row, 1, index, size=9.5)
                merge_write(ws, row, 2, 5, employee["name"], font_obj=font(9.5, False, "000000", FONT_PRINT), align_obj=align("right", "center"), border_obj=BORDER_DARK, height=14.2)
                merge_write(ws, row, 6, 7, employee.get("notes") or employee["service"], font_obj=font(9, False, "000000", FONT_PRINT), align_obj=align("right", "center"), border_obj=BORDER_DARK, height=14.2)
                row += 1
        if page_index < 4:
            page_break_row(ws, row)
            row += 1
    set_print_sheet(ws, 8, row, 1)


# ---------------------------------------------------------------------------
# Permits print sheet
# ---------------------------------------------------------------------------


def batch_period_text(group: dict) -> str:
    first = group["calcs"][0]
    if all(item["status"] == "leave" for item in group["calcs"]) and first["leaveStart"] and first["returnDate"]:
        return f"إجازة من {format_day_month(first['leaveStart'])} حتى {format_day_month(add_days(first['returnDate'], -1))}"
    if first["cycleStart"]:
        return f"حاضر من يوم {int(first['cycleStart'][8:10])}"
    return "حاضر"


def batch_rows(group: dict):
    gate = [item for item in group["calcs"] if is_gate(item["employee"]["service"])]
    towers = [item for item in group["calcs"] if not is_gate(item["employee"]["service"])]
    return gate, towers


def build_permits_print(wb: Workbook, state: dict, calcs: list[dict]):
    ws = wb.create_sheet("طباعة الأذونات")
    ws.sheet_properties.tabColor = "7F7F7F"
    set_widths(ws, {"A": 6, "B": 23, "C": 12, "D": 6, "E": 23, "F": 12, "G": 7, "H": 7})
    batch_groups = []
    for batch in ["1", "2", "3"]:
        group = {
            "batch": batch,
            "title": batch_label(batch),
            "calcs": [item for item in calcs if item["employee"]["batch"] == batch],
        }
        if group["calcs"]:
            batch_groups.append(group)
    row = 1
    page_starts = []
    content_end = 1
    for group in batch_groups:
        page_starts.append(row)
        row = print_page_header(
            ws,
            row,
            6,
            f"يوميه تشغيل سريه امن المجندين ({BATCH_PRINT_LABELS[group['batch']]})",
            batch_period_text(group),
        )
        gate, towers = batch_rows(group)
        row_count = max(len(gate), len(towers))
        target_rows = 31 if group["batch"] == "1" else 29 if group["batch"] == "2" else 26
        has_notes = group["batch"] in ("1", "2")
        remaining = max(0, target_rows - 2 - row_count)
        blank_rows = max(0, remaining - (8 if has_notes else 0))
        # table title row
        merge_write(ws, row, 1, 3, "خدمة استعلامات وتشريفه", font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DOUBLE, height=17)
        merge_write(ws, row, 4, 6, "خدمة ابراج", font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DOUBLE, height=17)
        row += 1
        for col, value in enumerate(["م", "الاسم", "التشغيل", "م", "الاسم", "التشغيل"], 1):
            bw_cell(ws, row, col, value, size=9, bold=True, fill_color=GREY_PRINT, border=BORDER_DOUBLE)
        ws.row_dimensions[row].height = 17
        row += 1
        for index in range(row_count):
            left = gate[index] if index < len(gate) else None
            right = towers[index] if index < len(towers) else None
            values = [
                index + 1 if left else "",
                left["employee"]["name"] if left else "",
                left["employee"]["service"] if left else "",
                index + 1 if right else "",
                right["employee"]["name"] if right else "",
                right["employee"]["service"] if right else "",
            ]
            for col, value in enumerate(values, 1):
                cell = bw_cell(ws, row, col, value, size=10, border=BORDER_DOUBLE)
                if col in (2, 5):
                    cell.alignment = align("right", "center")
            ws.row_dimensions[row].height = 17
            row += 1
        for _ in range(blank_rows):
            for col in range(1, 7):
                bw_cell(ws, row, col, "", size=9, border=BORDER_DOUBLE)
            ws.row_dimensions[row].height = 17
            row += 1
        if has_notes:
            merge_write(ws, row, 1, 3, "مجندين الضباط" if group["batch"] == "1" else "", font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DOUBLE, height=16)
            merge_write(ws, row, 4, 6, "ملاحظات", font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DOUBLE, height=16)
            row += 1
            for _ in range(7):
                for col in range(1, 7):
                    bw_cell(ws, row, col, "", size=9, border=BORDER_DOUBLE)
                ws.row_dimensions[row].height = 17
                row += 1
        content_end = row - 1
        page_break_row(ws, row)
        row += 1

    # Department permit tables for support staff.
    permit_tables = []
    support = [item for item in calcs if not item["employee"]["batch"]]
    for service, title in PERMIT_DOC_SERVICES:
        group = sorted(
            [item for item in support if item["employee"]["service"] == service],
            key=lambda item: item["employee"]["order"],
        )
        if not group:
            continue
        count = len(group)
        if count % 2 == 1:
            half = (count - 1) // 2
            first = group[:half]
            second = group[half + 1 :]
            middle = group[half]
        else:
            half = count // 2
            first = group[:half]
            second = group[half:]
            middle = None
        units = 2 + max(len(first), len(second)) + (1 if middle else 0)
        permit_tables.append(
            {"key": service, "title": title, "first": first, "second": second, "middle": middle, "units": units}
        )
    pages = []
    current = []
    used = 0
    for table in permit_tables:
        if current and used + table["units"] > 28:
            pages.append(current)
            current = []
            used = 0
        current.append(table)
        used += table["units"]
    if current:
        pages.append(current)
    for page_index, page in enumerate(pages, 1):
        page_starts.append(row)
        for table in page:
            merge_write(ws, row, 1, 6, table["title"], font_obj=font(13, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DARK, height=22)
            row += 1
            left_header = permit_group_header("الاذن الأول", table["first"])
            right_header = permit_group_header("الاذن الثاني", table["second"])
            merge_write(ws, row, 1, 3, left_header, font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DARK, height=18)
            merge_write(ws, row, 4, 6, right_header, font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DARK, height=18)
            row += 1
            rows = max(len(table["first"]), len(table["second"]))
            for index in range(rows):
                left = table["first"][index] if index < len(table["first"]) else None
                right = table["second"][index] if index < len(table["second"]) else None
                merge_write(ws, row, 1, 3, left["employee"]["name"] if left else "", font_obj=font(10, False, "000000", FONT_PRINT), align_obj=align("right", "center"), border_obj=BORDER_DARK, height=17)
                merge_write(ws, row, 4, 6, right["employee"]["name"] if right else "", font_obj=font(10, False, "000000", FONT_PRINT), align_obj=align("right", "center"), border_obj=BORDER_DARK, height=17)
                row += 1
            if table["middle"]:
                merge_write(ws, row, 1, 6, table["middle"]["employee"]["name"], font_obj=font(10, False, "000000", FONT_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DARK, height=17)
                row += 1
            row += 1
        content_end = row - 1
        if page_index < len(pages):
            page_break_row(ws, row)
            row += 1
    set_print_sheet(ws, 6, content_end, 1)


def permit_group_header(label: str, group: list[dict]) -> str:
    if not group:
        return label
    if all(item["status"] == "leave" and item["leaveStart"] and item["returnDate"] for item in group):
        start = min(item["leaveStart"] for item in group)
        end = max(item["returnDate"] for item in group)
        return f"{label} ({format_day_month(start)} حتى {format_day_month(end)})"
    if any(item["status"] == "present" for item in group):
        return f"{label} (حاضر)"
    return label


# ---------------------------------------------------------------------------
# Operations print sheet
# ---------------------------------------------------------------------------


def build_ops_print(wb: Workbook, state: dict, calcs: list[dict]):
    ws = wb.create_sheet("طباعة التشغيل")
    ws.sheet_properties.tabColor = "7F7F7F"
    set_widths(ws, {"A": 6, "B": 26, "C": 12, "D": 6, "E": 26, "F": 12, "G": 8})
    batch_groups = []
    for batch in ["1", "2", "3"]:
        group = {
            "batch": batch,
            "title": batch_label(batch),
            "calcs": [item for item in calcs if item["employee"]["batch"] == batch],
        }
        if group["calcs"]:
            batch_groups.append(group)
    present_groups = [group for group in batch_groups if any(item["status"] == "present" for item in group["calcs"])]
    ops_groups = (present_groups if present_groups else batch_groups[:2])[:3]
    page_starts = []
    row = 1
    present_count = sum(1 for item in calcs if item["status"] == "present")
    for index, group in enumerate(ops_groups):
        page_starts.append(row)
        row = print_page_header(
            ws,
            row,
            6,
            f"يوميه التشغيل عن يوم {weekday_name(REPORT_DATE)} الموافق {format_short(REPORT_DATE)}",
            f"(الاذن {['الاول', 'الثاني', 'الثالث'][index]})",
        )
        gate, towers = batch_rows(group)
        row_count = max(len(gate), len(towers))
        for col, value in [(1, "م"), (2, "الاسم"), (3, "التشغيل"), (4, "م"), (5, "الاسم"), (6, "التشغيل")]:
            bw_cell(ws, row, col, value, size=9, bold=True, fill_color=GREY_PRINT, border=BORDER_DOUBLE)
        merge_write(ws, row, 1, 3, "خدمة استعلامات وتشريفه", font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DOUBLE)
        merge_write(ws, row, 4, 6, "خدمة أبراج", font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DOUBLE)
        # Overwrite with two-level header: title row then header row.
        row += 1
        for col, value in [(1, "م"), (2, "الاسم"), (3, "التشغيل"), (4, "م"), (5, "الاسم"), (6, "التشغيل")]:
            bw_cell(ws, row, col, value, size=9, bold=True, fill_color=GREY_PRINT, border=BORDER_DOUBLE)
        ws.row_dimensions[row].height = 17
        row += 1
        for idx in range(max(row_count, 11)):
            left = gate[idx] if idx < len(gate) else None
            right = towers[idx] if idx < len(towers) else None
            values = [
                idx + 1 if left else "",
                left["employee"]["name"] if left else "",
                left["employee"]["service"] if left else "",
                idx + 1 if right else "",
                right["employee"]["name"] if right else "",
                right["employee"]["service"] if right else "",
            ]
            for col, value in enumerate(values, 1):
                cell = bw_cell(ws, row, col, value, size=10, border=BORDER_DOUBLE)
                if col in (2, 5):
                    cell.alignment = align("right", "center")
            ws.row_dimensions[row].height = 18
            row += 1
        merge_write(ws, row, 1, 3, f"عدد مجندين قسم الامن اليوم/ {present_count}", font_obj=font(10, True, "000000", FONT_PRINT), align_obj=align("right", "center"), height=18)
        merge_write(ws, row, 4, 6, f"عدد مجندين قسم الأمن/ {len(calcs)}", font_obj=font(10, True, "000000", FONT_PRINT), align_obj=align("center", "center"), height=18)
        row += 1
        page_break_row(ws, row)
        row += 2

    # Support page.
    page_starts.append(row)
    support = [item for item in calcs if not item["employee"]["batch"]]
    officers = sorted(
        [item for item in support if item["employee"]["service"] in OFFICER_SERVICES],
        key=lambda item: item["employee"]["order"],
    )
    for service, title in OPS_SUPPORT_SERVICES:
        present = sorted(
            [item for item in support if item["employee"]["service"] == service and item["status"] == "present"],
            key=lambda item: item["employee"]["order"],
        )
        merge_write(ws, row, 1, 6, title, font_obj=font(10, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DARK, height=15)
        row += 1
        rows = present or [None]
        for idx, item in enumerate(rows, 1):
            bw_cell(ws, row, 1, idx, size=9)
            merge_write(ws, row, 2, 6, item["employee"]["name"] if item else "", font_obj=font(9.5, False, "000000", FONT_PRINT), align_obj=align("right", "center"), border_obj=BORDER_DARK, height=13.5)
            row += 1
    merge_write(ws, row, 1, 6, "مجندين ضباط قسم الامن", font_obj=font(10, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DARK, height=18)
    row += 1
    bw_cell(ws, row, 1, "م", size=9, bold=True, fill_color=GREY_PRINT)
    merge_write(ws, row, 2, 5, "الاسم", font_obj=font(9, True, "000000", FONT_PRINT), fill_obj=fill(GREY_PRINT), align_obj=align("center", "center"), border_obj=BORDER_DARK, height=15)
    bw_cell(ws, row, 6, "التشغيل", size=9, bold=True, fill_color=GREY_PRINT)
    row += 1
    for index, item in enumerate(officers or [None] * 13, 1):
        bw_cell(ws, row, 1, index, size=9)
        merge_write(ws, row, 2, 5, item["employee"]["name"] if item else "", font_obj=font(9.5, False, "000000", FONT_PRINT), align_obj=align("right", "center"), border_obj=BORDER_DARK, height=13.5)
        bw_cell(ws, row, 6, OFFICER_LABELS.get(item["employee"]["service"], item["employee"]["service"]) if item else "", size=9)
        row += 1
    set_print_sheet(ws, 6, row, 1)


# ---------------------------------------------------------------------------
# Settings and guide
# ---------------------------------------------------------------------------


def build_settings(wb: Workbook, state: dict):
    ws = wb.create_sheet("الإعدادات")
    ws.sheet_properties.tabColor = PRIMARY
    setup_sheet(ws, landscape=True)
    ws.print_area = "A1:F80"
    set_widths(ws, {"A": 4, "B": 28, "C": 18, "D": 20, "E": 18, "F": 30})
    title_block(ws, "إعدادات التشغيل", "نفس القيم الافتراضية المستخدمة في التطبيق", 6)
    row = 5
    section_title(ws, row, 6, "بيانات الجهة والدفعات")
    row += 2
    pairs = [
        ("اسم الجهة / السرية", state["settings"]["orgName"]),
        ("بداية دورة الدفعات", state["settings"]["batches"]["start"]),
        ("أيام العمل في الدورة", state["settings"]["batches"]["workDays"]),
        ("أيام الإجازة في الدورة", state["settings"]["batches"]["leaveDays"]),
        ("فاصل بداية الدفعات", state["settings"]["batches"]["offset"]),
        ("عدد الدفعات", state["settings"]["batches"]["count"]),
        ("أيام العمل الافتراضية", state["settings"]["defaults"]["workDays"]),
        ("أيام الإجازة الافتراضية", state["settings"]["defaults"]["leaveDays"]),
        ("أيام النظر للأمام", state["settings"]["defaults"]["lookaheadDays"]),
    ]
    for label, value in pairs:
        ws.cell(row=row, column=2, value=label).font = font(9, True, INK)
        ws.cell(row=row, column=2).fill = fill(PRIMARY_SOFTER)
        ws.cell(row=row, column=2).alignment = align("right", "center")
        ws.cell(row=row, column=2).border = BORDER_LIGHT
        ws.merge_cells(start_row=row, start_column=3, end_row=row, end_column=6)
        ws.cell(row=row, column=3, value=value).font = font(9, False, INK_2)
        ws.cell(row=row, column=3).alignment = align("center", "center")
        for col in range(3, 7):
            ws.cell(row=row, column=col).border = BORDER_LIGHT
        row += 1

    row += 1
    page_break_row(ws, row - 1)
    section_title(ws, row, 6, "أنواع الأذونات", "أيام الإذن الافتراضية")
    row += 2
    for col, header in [(2, "النوع"), (3, "الأيام")]:
        cell = ws.cell(row=row, column=col, value=header)
        cell.font = font(9, True, WHITE)
        cell.fill = fill(PRIMARY)
        cell.alignment = align("center", "center")
        cell.border = BORDER_LIGHT
    merge_write(ws, row, 4, 6, "الاستخدام", font_obj=font(9, True, WHITE), fill_obj=fill(PRIMARY), align_obj=align("center", "center"), border_obj=BORDER_LIGHT, height=20)
    row += 1
    usage = Counter(permit["type"] for permit in state["permits"])
    for permit_type in PERMIT_TYPES:
        values = [permit_type["name"], permit_type["days"]]
        for col, value in enumerate(values, 2):
            cell = ws.cell(row=row, column=col, value=value)
            cell.font = font(9, False, INK_2)
            cell.alignment = align("center", "center")
            cell.border = BORDER_LIGHT
        merge_write(ws, row, 4, 6, usage.get(permit_type["name"], 0), font_obj=font(9, False, INK_2), align_obj=align("center", "center"), border_obj=BORDER_LIGHT, height=18)
        row += 1

    row += 1
    section_title(ws, row, 6, "الخدمات والمواقع", f"{len(state['services'])} خدمة")
    row += 2
    for index, service in enumerate(state["services"], 1):
        col = 2 + (index - 1) % 3
        target_row = row + (index - 1) // 3
        cell = ws.cell(row=target_row, column=col, value=service)
        cell.font = font(9, False, INK_2)
        cell.fill = fill(PRIMARY_SOFTER)
        cell.alignment = align("right", "center")
        cell.border = BORDER_LIGHT
        ws.row_dimensions[target_row].height = 18
    ws.print_area = f"A1:F{row + (len(state['services']) - 1) // 3}"


def build_guide(wb: Workbook, state: dict):
    ws = wb.create_sheet("دليل الاستخدام")
    ws.sheet_properties.tabColor = ACCENT
    setup_sheet(ws, landscape=False)
    ws.print_area = "A1:H60"
    set_widths(ws, {"A": 4, "B": 30, "C": 75, "D": 4, "E": 4, "F": 4, "G": 4, "H": 4})
    title_block(ws, "دليل الاستخدام", "نسخة Excel كاملة من تطبيق متابعة الإجازات والتشغيل", 8)
    lines = [
        ("لوحة التحكم", "ملخص فوري للحضور والإجازات والمأموريات وتغطية الخدمات، مع روابط سريعة لكل ورقة."),
        ("الأفراد", f"بيانات {len(state['employees'])} فردًا: الاسم، الخدمة، الدفعة، الدورة، الإذن اليدوي، الحالة اليومية. الجدول قابل للفرز والتصفية."),
        ("الأذونات", f"سجل الأذونات العام ({len(state['permits'])} أذونات) والأذونات الفردية المرتبطة ببطاقات الأفراد."),
        ("اليومية", "حالة كل فرد في تاريخ اللقطة، مع بداية الإجازة والعودة."),
        ("طباعة المجندين", "كشف من 4 صفحات: الملخص، تحت التوزيع، اليومي، الخدمات، البوابات، الاستعلامات، والمأموريات."),
        ("طباعة الأذونات", "كشوف الأذونات للدفعات الثلاث ثم جداول أذونات الأقسام المساندة."),
        ("طباعة التشغيل", "كشوف التشغيل للدفعات مع صفحة الخدمات المساندة ومجندي الضباط."),
        ("الإعدادات", "نفس إعدادات التطبيق: الدفعات، أنواع الأذونات، والخدمات."),
    ]
    row = 5
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=3)
    cell = ws.cell(row=row, column=1, value="محتوى الملف")
    cell.font = font(12, True, WHITE)
    cell.fill = fill(PRIMARY_2)
    cell.alignment = align("right", "center")
    ws.row_dimensions[row].height = 24
    row += 1
    for title, desc in lines:
        ws.cell(row=row, column=1, value="").fill = fill(PRIMARY_SOFTER)
        ws.cell(row=row, column=1).border = BORDER_LIGHT
        title_cell = ws.cell(row=row, column=2, value=title)
        title_cell.font = font(9, True, INK)
        title_cell.fill = fill(PRIMARY_SOFTER)
        title_cell.alignment = align("right", "center")
        title_cell.border = BORDER_LIGHT
        desc_cell = ws.cell(row=row, column=3, value=desc)
        desc_cell.font = font(9, False, INK_2)
        desc_cell.alignment = align("right", "center", True)
        desc_cell.border = BORDER_LIGHT
        ws.row_dimensions[row].height = 36
        row += 1
    row += 1
    notes = [
        "هذه نسخة ثابتة (لقطة) بتاريخ 1/12/2026. لتحديثها بعد تعديل البيانات استخدم تصدير JSON أو أعد إنشاء الملف من التطبيق.",
        "كل الأوراق مضبوطة على اتجاه من اليمين إلى اليسار ومقاس A4. يمكن طباعة أوراق الكشوف مباشرة من Excel أو تحويلها إلى PDF.",
    ]
    for note in notes:
        ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=3)
        cell = ws.cell(row=row, column=1, value="• " + note)
        cell.font = font(8.5, False, MUTED)
        cell.alignment = align("right", "center", True)
        ws.row_dimensions[row].height = 30
        row += 1
    ws.print_area = f"A1:H{row - 1}"


def main():
    state = build_state()
    calcs = [
        {
            "employee": employee,
            **calc_employee(
                employee,
                REPORT_DATE,
                state["settings"],
                state.get("leaveAdjustments", []),
            ),
        }
        for employee in state["employees"]
    ]

    wb = Workbook()
    wb.calculation.fullCalcOnLoad = True
    wb.calculation.forceFullCalc = True
    wb.calculation.calcMode = "auto"
    wb.properties.title = "نسخة Excel كاملة — متابعة الإجازات والتشغيل"
    wb.properties.subject = "نسخة أوفلاين من تطبيق متابعة الإجازات"
    wb.properties.creator = "تطبيق متابعة الإجازات والتشغيل"
    wb.properties.description = f"بيانات بتاريخ {UPDATED_LABEL}"

    build_dashboard(wb, state, calcs)
    build_employees(wb, state, calcs)
    build_permits(wb, state)
    build_daily(wb, state, calcs)
    build_recruits_print(wb, state, calcs)
    build_permits_print(wb, state, calcs)
    build_ops_print(wb, state, calcs)
    build_settings(wb, state)
    build_guide(wb, state)
    wb.active = wb["لوحة التحكم"]
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT_PATH)
    print(f"saved {OUT_PATH}")
    print(
        "counts:",
        Counter(item["status"] for item in calcs),
        "missions:",
        sum(1 for item in calcs if item["source"] == "mission"),
    )


if __name__ == "__main__":
    main()
