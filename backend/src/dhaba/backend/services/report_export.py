"""Build downloadable PDF and Excel files from the same approved report data."""

from datetime import date
from io import BytesIO
from xml.etree.ElementTree import Element, SubElement, tostring
from zipfile import ZIP_DEFLATED, ZipFile


def report_rows(report: dict):
    yield ["Dhaba Express sales report"]
    yield ["Start date", report["period_start"] or "All dates", "End date", report["period_end"] or "All dates"]
    yield ["Completed orders", report["total_orders"], "Revenue (PKR minor units)", report["total_revenue_cents"]]
    for title, keys, fields in (
        ("Sales by day", ("date", "orders", "revenue_cents"), ("Date", "Orders", "Revenue (minor units)")),
        ("Best sellers", ("food_id", "count"), ("Food ID", "Quantity")),
        ("Ingredient consumption", ("ingredient_id", "quantity"), ("Ingredient ID", "Quantity")),
        ("Inventory", ("name", "unit", "current_stock", "minimum_stock"), ("Ingredient", "Unit", "Current", "Minimum")),
        ("Cash payments", ("method", "status", "count", "total_cents"), ("Method", "Status", "Count", "Amount (minor units)")),
    ):
        group = {
            "Sales by day": "sales_trend", "Best sellers": "best_selling_items",
            "Ingredient consumption": "ingredient_consumption", "Inventory": "inventory_status",
            "Cash payments": "payment_reports",
        }[title]
        yield []
        yield [title]
        yield list(fields)
        yield from ([record[key] for key in keys] for record in report[group])


def to_excel(report: dict) -> bytes:
    """Create an Office Open XML workbook. Text cells never become formulas."""
    sheet = Element("worksheet", xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main")
    columns = SubElement(sheet, "cols")
    SubElement(columns, "col", min="1", max="1", width="42", customWidth="1")
    SubElement(columns, "col", min="2", max="4", width="24", customWidth="1")
    data = SubElement(sheet, "sheetData")
    for index, values in enumerate(report_rows(report), start=1):
        row = SubElement(data, "row", r=str(index))
        for column, value in zip("ABCD", values, strict=False):
            address = f"{column}{index}"
            if isinstance(value, int):
                SubElement(SubElement(row, "c", r=address), "v").text = str(value)
            else:
                cell = SubElement(row, "c", r=address, t="inlineStr")
                value = "".join(ch for ch in str(value) if ch >= " " and ch not in "\ufffe\uffff")
                SubElement(SubElement(cell, "is"), "t").text = value
    spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    office_rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    package_rel = "http://schemas.openxmlformats.org/package/2006/relationships"
    output = BytesIO()
    with ZipFile(output, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml",
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '</Types>')
        archive.writestr("_rels/.rels",
            f'<Relationships xmlns="{package_rel}"><Relationship Id="rId1" Type="{office_rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        archive.writestr("xl/workbook.xml",
            f'<workbook xmlns="{spreadsheet}" xmlns:r="{office_rel}"><sheets><sheet name="Sales" sheetId="1" r:id="rId1"/></sheets></workbook>')
        archive.writestr("xl/_rels/workbook.xml.rels",
            f'<Relationships xmlns="{package_rel}"><Relationship Id="rId1" Type="{office_rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
        archive.writestr("xl/worksheets/sheet1.xml", tostring(sheet, encoding="utf-8"))
    return output.getvalue()


_PAGE_WIDTH, _PAGE_HEIGHT = 612, 792
_MARGIN = 40
_CONTENT_WIDTH = _PAGE_WIDTH - 2 * _MARGIN
_CONTENT_BOTTOM = 738
_INK = "202721"
_MUTED = "4e574e"
_GREEN = "174334"
_GREEN_SOFT = "e8f0e9"
_TERRACOTTA = "b95736"
_PAPER = "f7f4ec"
_LINE = "e6dfd2"
_DANGER = "a83232"
_DANGER_SOFT = "fdeeec"
_WHITE = "ffffff"

# Standard Helvetica widths for printable ASCII, in thousandths of an em.
_HELVETICA_WIDTHS = (
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
)


def _pdf_width(value: str, size: int) -> float:
    return size * sum(
        _HELVETICA_WIDTHS[code - 32] if 32 <= code <= 126 else 1000
        for code in value.encode("cp1252", errors="replace")
    ) / 1000


def _pdf_wrap(value: str, width: int) -> list[str]:
    remaining = " ".join(value.split())
    lines = []
    while _pdf_width(remaining, 10) > width:
        end = 1
        while _pdf_width(remaining[:end + 1], 10) <= width:
            end += 1
        space = remaining.rfind(" ", 0, end + 1)
        if space > 0:
            end = space
        lines.append(remaining[:end])
        remaining = remaining[end:].lstrip()
    return [*lines, remaining]


def _pdf_color(color: str) -> str:
    return " ".join(f"{channel / 255:.3f}" for channel in bytes.fromhex(color))


class _PdfPage:
    def __init__(self):
        self.commands: list[str] = []

    def fill(self, x: int, top: int, width: int, height: int, color: str) -> None:
        self.commands.append(
            f"{_pdf_color(color)} rg {x} {_PAGE_HEIGHT - top - height} {width} {height} re f"
        )

    def text(
        self, x: int, baseline: int, value: str, *, size: int = 10,
        color: str = _INK, bold: bool = False, right: bool = False,
        max_width: int | None = None,
    ) -> None:
        width = _pdf_width(value, size)
        position = x - width if right else x
        scale = min(100, 100 * max_width / width) if max_width and width else 100
        value = value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        font = "F2" if bold else "F1"
        self.commands.append(
            f"BT /{font} {size} Tf {scale:.2f} Tz {_pdf_color(color)} rg "
            f"1 0 0 1 {position:.2f} {_PAGE_HEIGHT - baseline} Tm ({value}) Tj ET"
        )


def _pdf_money(cents: int) -> str:
    rupees, paisa = divmod(abs(cents), 100)
    sign = "-" if cents < 0 else ""
    return f"{sign}{rupees:,}.{paisa:02d}"


def _pdf_date(value: str) -> str:
    return date.fromisoformat(value).strftime("%d %b %Y").lstrip("0")


def _pdf_period(start: str | None, end: str | None) -> str:
    if start and end:
        return _pdf_date(start) if start == end else f"{_pdf_date(start)} – {_pdf_date(end)}"
    if start:
        return f"From {_pdf_date(start)}"
    if end:
        return f"Through {_pdf_date(end)}"
    return "All dates"


def to_pdf(report: dict) -> bytes:
    """Lay out the sales summary and paginated detail tables on letter-size pages."""
    inventory = report["inventory_status"]
    ingredients = {row["id"]: row for row in inventory if "id" in row}
    low_stock = {
        index for index, row in enumerate(inventory)
        if row.get("is_low_stock", row["current_stock"] <= row["minimum_stock"])
    }
    period = _pdf_period(report["period_start"], report["period_end"])
    page = _PdfPage()
    pages = [page]
    page.fill(_MARGIN, 34, _CONTENT_WIDTH, 128, _GREEN)
    page.fill(_MARGIN, 158, _CONTENT_WIDTH, 4, _TERRACOTTA)
    page.text(60, 64, "DHABA EXPRESS", size=11, color=_WHITE, bold=True)
    page.text(60, 106, "Sales report", size=32, color=_WHITE, bold=True)
    page.text(60, 136, period, size=12, color=_GREEN_SOFT)

    for index, (label, value) in enumerate((
        ("COMPLETED ORDERS", f'{report["total_orders"]:,}'),
        ("REVENUE (PKR)", _pdf_money(report["total_revenue_cents"])),
        ("LOW-STOCK INGREDIENTS", f"{len(low_stock):,}"),
    )):
        x = _MARGIN + index * 180
        alert = index == 2 and bool(low_stock)
        page.fill(x, 176, 172, 65, _DANGER_SOFT if alert else _PAPER)
        page.text(x + 12, 197, label, size=9, color=_DANGER if alert else _MUTED, bold=True)
        page.text(x + 12, 225, value, size=21, color=_DANGER if alert else _GREEN,
                  bold=True, max_width=146)

    top = 260

    def next_page() -> None:
        nonlocal page, top
        page = _PdfPage()
        pages.append(page)
        page.text(_MARGIN, 50, "Dhaba Express Sales report", size=16, color=_GREEN, bold=True)
        page.text(_MARGIN, 70, period, color=_MUTED)
        page.fill(_MARGIN, 82, _CONTENT_WIDTH, 2, _TERRACOTTA)
        top = 100

    def table(
        title: str, columns: tuple[tuple[str, int, bool], ...], rows: list[tuple[str, ...]],
        empty: str, highlighted: set[int] | None = None,
    ) -> None:
        nonlocal top

        def heading(continued: bool = False) -> None:
            nonlocal top
            page.text(_MARGIN, top + 13, f"{title} (continued)" if continued else title,
                      size=14, color=_GREEN, bold=True)
            top += 20
            if rows:
                page.fill(_MARGIN, top, _CONTENT_WIDTH, 21, _GREEN_SOFT)
                x = _MARGIN
                for label, width, right in columns:
                    page.text(x + width - 10 if right else x + 10, top + 14, label,
                              size=9, color=_GREEN, right=right)
                    x += width
                top += 21

        if not rows:
            if top + 46 > _CONTENT_BOTTOM:
                next_page()
            heading()
            page.fill(_MARGIN, top, _CONTENT_WIDTH, 26, _PAPER)
            page.text(_MARGIN + 10, top + 17, empty, color=_MUTED)
            top += 38
            return

        for index, row in enumerate(rows):
            cells = [
                _pdf_wrap(value, width - 20) for value, (_, width, _) in zip(row, columns, strict=True)
            ]
            height = 21 + 13 * (max(map(len, cells)) - 1)
            if top + height + (41 if index == 0 else 0) > _CONTENT_BOTTOM:
                next_page()
                heading(continued=index > 0)
            elif index == 0:
                heading()
            alert = highlighted is not None and index in highlighted
            page.fill(_MARGIN, top, _CONTENT_WIDTH, height,
                      _DANGER_SOFT if alert else (_PAPER if index % 2 else _WHITE))
            page.fill(_MARGIN, top + height - 1, _CONTENT_WIDTH, 1, _LINE)
            x = _MARGIN
            for lines, (label, width, right) in zip(cells, columns, strict=True):
                color = _DANGER if alert and label == "Status" else _INK
                for line_index, line in enumerate(lines):
                    page.text(x + width - 10 if right else x + 10, top + 14 + line_index * 13,
                              line, color=color, right=right)
                x += width
            top += height
        top += 12

    table(
        "Sales by day", (("Date", 262, False), ("Orders", 90, True), ("Revenue (PKR)", 180, True)),
        [(_pdf_date(row["date"]), f'{row["orders"]:,}', _pdf_money(row["revenue_cents"]))
         for row in report["sales_trend"]],
        "No completed orders in this period.",
    )
    table(
        "Best sellers", (("Food ID", 412, False), ("Units sold", 120, True)),
        [(row["food_id"], f'{row["count"]:,}') for row in report["best_selling_items"]],
        "No dishes sold in this period.",
    )
    consumption = []
    for row in report["ingredient_consumption"]:
        ingredient = ingredients.get(row["ingredient_id"])
        name, unit = (ingredient["name"], ingredient["unit"]) if ingredient else (row["ingredient_id"], "—")
        consumption.append((name, unit, f'{row["quantity"]:,}'))
    table(
        "Ingredient consumption", (("Ingredient", 310, False), ("Unit", 102, False), ("Used", 120, True)),
        consumption, "No ingredients used in this period.",
    )
    table(
        "Inventory", (("Ingredient", 203, False), ("Unit", 63, False), ("Current", 90, True),
                      ("Minimum", 90, True), ("Status", 86, False)),
        [(row["name"], row["unit"], f'{row["current_stock"]:,}', f'{row["minimum_stock"]:,}',
          "Low stock" if index in low_stock else "In stock") for index, row in enumerate(inventory)],
        "No active ingredients.", low_stock,
    )
    methods = {"advance_deposit": "Advance deposit", "cod": "Cash on delivery", "pickup": "Pickup"}
    table(
        "Cash payments", (("Method", 196, False), ("Status", 106, False), ("Payments", 75, True),
                          ("Amount (PKR)", 155, True)),
        [(methods.get(row["method"], row["method"]), row["status"].capitalize(), f'{row["count"]:,}',
          _pdf_money(row["total_cents"])) for row in report["payment_reports"]],
        "No cash payments recorded in this period.",
    )

    references = " ".join(f"{5 + 2 * index} 0 R" for index in range(len(pages)))
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Count {len(pages)} /Kids [{references}] >>".encode("ascii"),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    ]
    for index, page in enumerate(pages):
        page.fill(_MARGIN, 750, _CONTENT_WIDTH, 1, _LINE)
        page.text(_MARGIN, 769, "Dhaba Express", size=9, color=_MUTED)
        page.text(_PAGE_WIDTH - _MARGIN, 769, f"Page {index + 1} of {len(pages)}",
                  size=9, color=_MUTED, right=True)
        stream_id = 6 + index * 2
        objects.append((
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {_PAGE_WIDTH} {_PAGE_HEIGHT}] "
            f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {stream_id} 0 R >>"
        ).encode("ascii"))
        body = "\n".join(page.commands).encode("cp1252", errors="replace")
        objects.append(f"<< /Length {len(body)} >>\nstream\n".encode("ascii") + body + b"\nendstream")
    output = BytesIO()
    output.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for index, item in enumerate(objects, start=1):
        offsets.append(output.tell())
        output.write(f"{index} 0 obj\n".encode("ascii") + item + b"\nendobj\n")
    xref = output.tell()
    output.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for offset in offsets:
        output.write(f"{offset:010d} 00000 n \n".encode("ascii"))
    output.write(f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode("ascii"))
    return output.getvalue()
