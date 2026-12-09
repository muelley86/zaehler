"""Datei-Exporte der Auswertung: CSV und XLSX aus denselben Zeilen.

Beide Formate tragen dieselben Spalten in derselben Reihenfolge. Die CSV bleibt
das Format fuer externe Importe (reiner Text, deutsches Zahlen-/Datumsformat).
Das XLSX ist fuer das Oeffnen in Excel gedacht: Text bleibt Text — eine
16-stellige Seriennummer liest Excel aus einer CSV als Zahl und nullt alles
jenseits der 15. Stelle —, Zahlen und Daten sind echte Excel-Werte.
"""

from __future__ import annotations

import csv
import io
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

from meters.models import ReportDimension
from meters.schemas.common import csv_guard_formula, format_decimal_de
from meters.services.report_aggregation import METER_TYPE_LABELS, GroupBucketRow
from meters.services.report_meter_readings import MeterColumns

XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

EXPORT_HEADERS: tuple[str, ...] = (
    "Dimension",
    "Gruppe",
    "Gruppen_ID",
    "Seriennummer",
    "Zählerart",
    "Richtung",
    "Einheit",
    "Periode_von",
    "Periode_bis",
    "Wandlerfaktor",
    "Zählerstand_Beginn",
    "Zählerstand_Ende",
    "Verbrauch",
)

DIMENSION_LABELS: dict[ReportDimension, str] = {
    ReportDimension.KOSTENSTELLE: "Kostenstelle",
    ReportDimension.OWNER: "Eigentümer",
    ReportDimension.LOCATION: "Standort",
    ReportDimension.MAIN_LOCATION: "Hauptstandort",
    ReportDimension.METER_TYPE: "Zählerart",
    ReportDimension.MEASURING_POINT: "Messstelle",
}

_XLSX_SHEET_TITLE = "Auswertung"
_XLSX_TEXT_FORMAT = "@"
_XLSX_DATE_FORMAT = "DD.MM.YYYY"
_XLSX_COLUMN_WIDTHS: tuple[int, ...] = (14, 40, 12, 22, 12, 12, 9, 13, 13, 14, 20, 20, 14)


@dataclass(frozen=True, slots=True)
class ExportRow:
    """Eine Exportzeile mit typisierten Werten, in Spaltenreihenfolge."""

    dimension: str
    group: str
    group_id: str
    serial_number: str
    meter_type: str
    direction: str
    unit: str
    period_start: date | None
    period_end: date | None
    transformer_factor: int | None
    start_value: Decimal | None
    end_value: Decimal | None
    consumption: Decimal


def _group_id(row: GroupBucketRow) -> str:
    """ID der Dimension: bei Messstelle die MP-ID (stabiler PK, Match-Key fuer
    externe Import-Blaetter), bei Zaehlerart leer (dort gibt es keinen
    Schluessel). Virtuelle Messstellen bekommen ein V-Praefix — ihr
    Key-Namensraum ist von echten MP-IDs getrennt."""
    if row.group_key is None:
        return ""
    return f"V{row.group_key}" if row.is_virtual else str(row.group_key)


def build_export_rows(
    rows: Sequence[GroupBucketRow],
    meter_cols: Sequence[MeterColumns],
    *,
    dimension: ReportDimension,
    from_date: date | None,
    to_date: date | None,
) -> list[ExportRow]:
    dimension_label = DIMENSION_LABELS[dimension]
    return [
        ExportRow(
            dimension=dimension_label,
            group=r.group_label,
            group_id=_group_id(r),
            serial_number=m.serial_number,
            meter_type=METER_TYPE_LABELS[r.meter_type],
            # Einspeisung (2.8.x) ist eine eigene Zeile, nie mit Bezug summiert.
            direction="Einspeisung" if r.direction == "einspeisung" else "Bezug",
            unit=r.unit,
            # Bucket-Modi tragen die Bucket-Grenzen je Zeile; im Gesamt-Modus
            # (keine Buckets) auf den gewaehlten Zeitraum zurueckfallen, sonst
            # blieben die Perioden-Spalten leer.
            period_start=r.period_start or from_date,
            period_end=r.period_end or to_date,
            # Staende wie am Display; Verbrauch = (Ende - Beginn) x Faktor.
            transformer_factor=m.transformer_factor,
            start_value=m.start_value,
            end_value=m.end_value,
            consumption=r.consumption,
        )
        for r, m in zip(rows, meter_cols, strict=True)
    ]


def _de_date(d: date | None) -> str:
    """Datum als TT.MM.JJJJ fuer das deutsche Excel-CSV; ``None`` -> Leerstring."""
    return d.strftime("%d.%m.%Y") if d else ""


def _de_decimal(value: Decimal | None) -> str:
    """Decimal im deutschen Excel-Format; ``None`` -> Leerstring."""
    return format_decimal_de(value) if value is not None else ""


def csv_content(rows: Sequence[ExportRow]) -> str:
    """Semikolon-Delimiter + Komma-Dezimal + deutsche Daten + UTF-8-BOM: das CSV
    wird in Excel/LibreOffice (DE-Locale) geoeffnet; siehe ``schemas.common``.
    Ohne BOM raet deutsches Excel auf Windows-1252 -> Umlaut-Muell."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";", lineterminator="\n")
    writer.writerow(EXPORT_HEADERS)
    for row in rows:
        writer.writerow(
            [
                row.dimension,
                csv_guard_formula(row.group),
                row.group_id,
                csv_guard_formula(row.serial_number),
                row.meter_type,
                row.direction,
                csv_guard_formula(row.unit),
                _de_date(row.period_start),
                _de_date(row.period_end),
                str(row.transformer_factor) if row.transformer_factor is not None else "",
                _de_decimal(row.start_value),
                _de_decimal(row.end_value),
                format_decimal_de(row.consumption),
            ]
        )
    return "﻿" + buffer.getvalue()


def _write_text(sheet: Worksheet, row: int, column: int, text: str) -> None:
    """Text als Textzelle schreiben. Der Datentyp wird ausdruecklich gesetzt:
    openpyxl wuerde einen Wert mit fuehrendem ``=`` sonst als Formel speichern.
    Das Textformat haelt lange Ziffernfolgen auch beim Bearbeiten als Text."""
    cell = sheet.cell(row=row, column=column)
    cell.value = ILLEGAL_CHARACTERS_RE.sub("", text)
    cell.data_type = "s"
    cell.number_format = _XLSX_TEXT_FORMAT


def _write_date(sheet: Worksheet, row: int, column: int, value: date | None) -> None:
    if value is None:
        return
    sheet.cell(row=row, column=column, value=value).number_format = _XLSX_DATE_FORMAT


def _write_number(sheet: Worksheet, row: int, column: int, value: Decimal | int | None) -> None:
    if value is None:
        return
    sheet.cell(row=row, column=column, value=value)


def _write_xlsx_row(sheet: Worksheet, index: int, row: ExportRow) -> None:
    texts = (
        row.dimension,
        row.group,
        row.group_id,
        row.serial_number,
        row.meter_type,
        row.direction,
        row.unit,
    )
    for column, text in enumerate(texts, start=1):
        _write_text(sheet, index, column, text)
    _write_date(sheet, index, 8, row.period_start)
    _write_date(sheet, index, 9, row.period_end)
    _write_number(sheet, index, 10, row.transformer_factor)
    _write_number(sheet, index, 11, row.start_value)
    _write_number(sheet, index, 12, row.end_value)
    _write_number(sheet, index, 13, row.consumption)


def xlsx_content(rows: Sequence[ExportRow]) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    if sheet is None:  # pragma: no cover - eine neue Mappe hat immer ein Blatt
        raise RuntimeError("Neue Arbeitsmappe ohne aktives Blatt")
    sheet.title = _XLSX_SHEET_TITLE
    header_font = Font(bold=True)
    for column, header in enumerate(EXPORT_HEADERS, start=1):
        sheet.cell(row=1, column=column, value=header).font = header_font
        sheet.column_dimensions[get_column_letter(column)].width = _XLSX_COLUMN_WIDTHS[column - 1]
    sheet.freeze_panes = "A2"
    for index, row in enumerate(rows, start=2):
        _write_xlsx_row(sheet, index, row)
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
