"""Parsen und Anlegen historischer Zählerstände aus Excel/CSV.

Erwartetes Tabellen-Layout (mit Nutzer geklärt): je **Zeile** eine Messstelle,
erste Spalte = MP-Name; je **Spalte** ein Monat, Spaltenüberschrift = konkretes
Ablese-Datum; jede Zelle = Zählerstand.

``build_preview`` parst die Datei und matcht MP-Namen automatisch (der Admin
korrigiert/ergänzt im Frontend). ``commit_readings`` legt die Readings für das
aufgelöste Mapping an — idempotent (bestehende ``(register_id, reading_at)``
mit gleichem Wert werden übersprungen, abweichende gemeldet), Plausibilität wird
nicht hart geblockt. Stände von vor einem Zählerwechsel gehen an den alten Zähler.
"""

from __future__ import annotations

import calendar
import csv
import io
import re
import zipfile
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

from openpyxl import load_workbook
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from meters.core.config import settings
from meters.models import (
    AuditAction,
    AuditEntityType,
    MeasuringPoint,
    MeterType,
    PhysicalMeter,
    Reading,
    Register,
)
from meters.schemas.common import (
    EARLIEST_DATE,
    MAX_METER_VALUE,
    format_decimal_de,
    today_local,
)
from meters.schemas.import_readings import (
    ImportCell,
    ImportCommitResponse,
    ImportCommitRow,
    ImportFailure,
    ImportPreviewResponse,
    ImportRow,
)
from meters.services.audit import record

_DATE_FORMATS = ("%d.%m.%Y", "%Y-%m-%d", "%d.%m.%y", "%d/%m/%Y", "%m/%Y", "%Y-%m")
# Nur ein Monat in der Überschrift meint den Stand am Monatsende.
_MONTH_FORMATS = ("%m/%Y", "%Y-%m")

# Obergrenzen fuer die Grid-Groesse. Das Upload-Limit in ``api/v1/imports.py``
# gilt fuer das *komprimierte* xlsx — eine ``sheet1.xml`` aus repetitivem XML
# komprimiert um Faktor 1000+, und ``iter_rows`` paddet jede Zeile auf die in
# ``<dimension>`` deklarierte Spaltenzahl (bis XFD = 16384). Ein 5-MB-Upload
# kann den Prozess so ins OOM treiben; in einem LXC mit einem uvicorn-Prozess
# heisst das: App tot. Darum zusaetzlich hier deckeln. Die Werte liegen weit
# ueber jedem realen Monats-Import (eine Zeile je Messstelle, eine Spalte je
# Monat), ohne dass ein Angreifer den Speicher sprengen kann.
_MAX_IMPORT_ROWS = 5_000
_MAX_IMPORT_COLS = 500
# Deckel fuer die Summe der *entpackten* Bytes im xlsx (Decompression Bomb).
# Anders als in ``services/restore.py`` reicht hier der Header-Wert: er ist
# zwar vom Ersteller frei waehlbar, aber ``zipfile`` behandelt ihn als harte
# *Obergrenze* (``ZipExtFile`` schneidet bei ``file_size`` ab und meldet
# danach einen CRC-Fehler). Ein gelogener Wert liefert also weniger Daten,
# nie mehr — die Summe ist damit eine belastbare Schranke.
_MAX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024


def _parse_text_date(text: str) -> date | None:
    text = text.strip()
    for fmt in _DATE_FORMATS:
        try:
            parsed = datetime.strptime(text, fmt).date()
        except ValueError:
            continue
        if fmt in _MONTH_FORMATS:
            last_day = calendar.monthrange(parsed.year, parsed.month)[1]
            return parsed.replace(day=last_day)
        return parsed
    return None


def _coerce_header_date(value: object) -> date | None:
    """Spaltenüberschrift -> Datum. Excel liefert echte ``datetime``-Zellen;
    CSV/Text wird über gängige Formate geparst."""
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        return _parse_text_date(value)
    return None


# "12.345" kann 12345 (Tausenderpunkt) oder 12,345 (Dezimalpunkt) bedeuten.
_AMBIGUOUS_RE = re.compile(r"-?[1-9]\d{0,2}\.\d{3}")
_GERMAN_GROUPED_RE = re.compile(r"-?\d{1,3}(\.\d{3})+,\d+")


def _parse_decimal(raw: str) -> Decimal:
    """Zahl aus Zelltext. Akzeptiert deutsches (1.234,5) und internationales
    (1234.5) Format. Wirft ``ValueError`` bei nicht-parsebarem und mehrdeutigem Text."""
    s = raw.strip().replace(" ", "")
    if not s:
        raise ValueError("leer")
    if _AMBIGUOUS_RE.fullmatch(s):
        ohne_punkt = s.replace(".", "")
        raise ValueError(
            f"mehrdeutig: {raw!r} — bitte als {ohne_punkt} oder {s.replace('.', ',')}0 schreiben"
        )
    if "," in s and "." in s:
        # Punkt = Tausender, Komma = Dezimal (deutsches Format).
        if not _GERMAN_GROUPED_RE.fullmatch(s):
            raise ValueError(f"keine Zahl im deutschen Format: {raw!r}")
        s = s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        value = Decimal(s)
    except InvalidOperation as exc:
        raise ValueError(f"keine Zahl: {raw!r}") from exc
    if not value.is_finite():
        raise ValueError(f"keine Zahl: {raw!r}")
    return value


def _cell_raw(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, float):
        # Excel liefert Zahlen als float; ganze Zahlen ohne ".0" anzeigen.
        return str(int(value)) if value.is_integer() else repr(value)
    return str(value)


def _assert_no_zip_bomb(content: bytes) -> None:
    """Entpackte Gesamtgroesse pruefen, bevor openpyxl die Datei anfasst."""
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            total = sum(info.file_size for info in zf.infolist())
    except zipfile.BadZipFile as exc:
        raise ValueError("Die Datei ist kein gültiges .xlsx.") from exc
    if total > _MAX_UNCOMPRESSED_BYTES:
        raise ValueError(
            "Die Datei ist entpackt zu groß "
            f"({total // (1024 * 1024)} MB, erlaubt sind "
            f"{_MAX_UNCOMPRESSED_BYTES // (1024 * 1024)} MB)."
        )


def _rows_from_xlsx(content: bytes) -> list[list[object]]:
    _assert_no_zip_bomb(content)
    wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    try:
        ws = wb.active
        if ws is None:
            return []
        rows: list[list[object]] = []
        # ``max_row``/``max_col`` begrenzen, was openpyxl ueberhaupt
        # materialisiert; je eine Einheit mehr anfordern, um ein
        # Ueberschreiten zu *erkennen* statt still abzuschneiden. Stilles
        # Abschneiden waere hier besonders unangenehm: es gingen
        # Zaehlerstaende verloren, ohne dass es jemandem auffiele.
        for row in ws.iter_rows(
            max_row=_MAX_IMPORT_ROWS + 1,
            max_col=_MAX_IMPORT_COLS + 1,
            values_only=True,
        ):
            if len(rows) >= _MAX_IMPORT_ROWS:
                raise ValueError(f"Die Datei hat mehr als {_MAX_IMPORT_ROWS} Zeilen.")
            if len(row) > _MAX_IMPORT_COLS and row[_MAX_IMPORT_COLS] is not None:
                raise ValueError(f"Die Datei hat mehr als {_MAX_IMPORT_COLS} Spalten.")
            rows.append(list(row[:_MAX_IMPORT_COLS]))
        return rows
    finally:
        wb.close()


def _rows_from_csv(content: bytes) -> list[list[object]]:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        # Excel unter Windows speichert „CSV (Trennzeichen-getrennt)“ so.
        text = content.decode("cp1252", errors="replace")
    sample = text[:4096]
    delimiter = ";" if sample.count(";") >= sample.count(",") else ","
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    rows: list[list[object]] = []
    for row in reader:
        if len(rows) >= _MAX_IMPORT_ROWS:
            raise ValueError(f"Die Datei hat mehr als {_MAX_IMPORT_ROWS} Zeilen.")
        if len(row) > _MAX_IMPORT_COLS:
            raise ValueError(f"Die Datei hat mehr als {_MAX_IMPORT_COLS} Spalten.")
        rows.append(list(row))
    return rows


def _read_grid(filename: str, content: bytes) -> list[list[object]]:
    if filename.lower().endswith(".csv"):
        return _rows_from_csv(content)
    return _rows_from_xlsx(content)


def _name_lookup(db: Session) -> dict[str, int]:
    """case-insensitiv getrimmtes Name->MP-ID-Mapping. Doppelte Namen werden
    NICHT auto-gematcht (Eintrag entfernt), damit der Admin manuell entscheidet."""
    lookup: dict[str, int] = {}
    duplicates: set[str] = set()
    for mp in db.scalars(select(MeasuringPoint)):
        key = mp.name.strip().casefold()
        if key in lookup:
            duplicates.add(key)
        else:
            lookup[key] = mp.id
    for key in duplicates:
        lookup.pop(key, None)
    return lookup


def _date_problem(reading_date: date) -> str | None:
    if reading_date > today_local():
        return "Datum liegt in der Zukunft"
    if reading_date < EARLIEST_DATE:
        return "Kein plausibles Jahr"
    return None


def build_preview(db: Session, *, filename: str, content: bytes) -> ImportPreviewResponse:
    grid = _read_grid(filename, content)
    if not grid:
        return ImportPreviewResponse(reading_dates=[], rows=[], ignored_columns=[])

    header = grid[0]
    # Spalte 0 = MP-Name; ab Spalte 1 Datums-Spalten.
    date_cols: list[tuple[int, date]] = []
    ignored: list[str] = []
    for col_idx in range(1, len(header)):
        parsed = _coerce_header_date(header[col_idx])
        if parsed is None:
            label = _cell_raw(header[col_idx])
            if label:
                ignored.append(label)
        else:
            date_cols.append((col_idx, parsed))

    lookup = _name_lookup(db)
    rows: list[ImportRow] = []
    for row_idx, raw_row in enumerate(grid[1:], start=1):
        raw_name = _cell_raw(raw_row[0] if raw_row else "").strip()
        if not raw_name:
            continue  # Leerzeile überspringen
        matched = lookup.get(raw_name.casefold())
        cells: list[ImportCell] = []
        for col_idx, col_date in date_cols:
            raw_value = raw_row[col_idx] if col_idx < len(raw_row) else None
            raw_text = _cell_raw(raw_value)
            if not raw_text.strip():
                continue  # leere Zelle -> kein Wert, kein Fehler
            try:
                # Echte Excel-Zahlen sind eindeutig, nur Text muss gedeutet werden.
                is_number = isinstance(raw_value, int | float) and not isinstance(raw_value, bool)
                value = Decimal(raw_text) if is_number else _parse_decimal(raw_text)
                if value < 0:
                    raise ValueError(f"negativer Stand: {raw_text!r}")
                if value >= MAX_METER_VALUE:
                    raise ValueError(f"Stand zu groß: {raw_text!r}")
                if (problem := _date_problem(col_date)) is not None:
                    raise ValueError(problem)
                cells.append(ImportCell(reading_date=col_date, raw=raw_text, value=value))
            except ValueError as exc:
                cells.append(ImportCell(reading_date=col_date, raw=raw_text, error=str(exc)))
        rows.append(ImportRow(index=row_idx, raw_name=raw_name, matched_mp_id=matched, cells=cells))

    return ImportPreviewResponse(
        reading_dates=[d for _, d in date_cols], rows=rows, ignored_columns=ignored
    )


def reading_at_for_date(reading_date: date) -> datetime:
    """Historischer Monatswert -> Zeitstempel am **Tagesende** (23:59:59 lokal),
    als naive UTC gespeichert (wie alle Readings). Einheitlich mit dem Erfassen-
    Toggle „Historischer Monatswert" und der App-„Periodenende"-Konvention. Nicht
    Mitternacht -> kein Mitternacht-Shift; das lokale Kalenderdatum bleibt über
    consumption.local_date stabil."""
    local_eod = datetime.combine(reading_date, time(23, 59, 59), tzinfo=ZoneInfo(settings.timezone))
    return local_eod.astimezone(UTC).replace(tzinfo=None)


def _same_kind(old: Register, new: Register) -> bool:
    """Bei Heizungen ist der Code nur eine laufende Nummer, dort zaehlt auch der Name."""
    if (old.obis_code, old.unit) != (new.obis_code, new.unit):
        return False
    is_heating = new.physical_meter.measuring_point.type is MeterType.HEATING
    return not is_heating or old.label.casefold() == new.label.casefold()


def _register_at(register: Register, reading_date: date) -> Register | str:
    """Register des am Ablesetag eingebauten Zaehlers oder der Grund, warum es keins gibt.

    Gewaehlt wird immer ein Register des heutigen Zaehlers. Ein Stand von vor dem
    Zaehlerwechsel gehoert zum Vorgaenger, sonst gaelte der Ruecksprung als Ueberlauf."""
    meters = sorted(
        register.physical_meter.measuring_point.physical_meters, key=lambda m: m.installed_at
    )
    if any(m.removed_at == reading_date for m in meters) or any(
        m.installed_at == reading_date for m in meters[1:]
    ):
        return "Tag eines Zählerwechsels: nicht eindeutig, bitte von Hand erfassen"
    # Vor dem ersten Einbau gilt der erste Zaehler: Historie wird oft nachgetragen.
    meter = next((m for m in reversed(meters) if m.installed_at <= reading_date), meters[0])
    if meter.removed_at is not None and meter.removed_at < reading_date:
        return "An diesem Tag war kein Zähler eingebaut"
    if meter.id == register.physical_meter_id:
        return register
    for candidate in meter.registers:
        if _same_kind(candidate, register):
            return candidate
    return f"Der damalige Zähler {meter.serial_number} hat kein passendes Register"


def _target_register(register: Register | None, reading_date: date) -> Register | str:
    if register is None or not register.is_active:
        return "Register nicht gefunden oder inaktiv"
    return _date_problem(reading_date) or _register_at(register, reading_date)


def _existing_values(
    db: Session, intended: list[tuple[int, int, date, Decimal]]
) -> dict[tuple[int, datetime], Decimal]:
    """Schon gespeicherte Staende zu den Tagen der Datei und deren Monatsersten, am
    gewaehlten wie am Zielregister (siehe ``_legacy_problem``)."""
    register_ids = {i for chosen, target, _, _ in intended for i in (chosen, target)}
    days = {d for _, _, day, _ in intended for d in (day, day.replace(day=1))}
    rows = db.execute(
        select(Reading.register_id, Reading.reading_at, Reading.value).where(
            Reading.register_id.in_(register_ids),
            Reading.reading_at.in_({reading_at_for_date(d) for d in days}),
        )
    )
    return {(r.register_id, r.reading_at): r.value for r in rows}


def _legacy_problem(
    stored: dict[tuple[int, datetime], Decimal],
    *,
    chosen: Register,
    target_id: int,
    day: date,
    value: Decimal,
) -> str | None:
    """Reste frueherer Importe, neben denen derselbe Stand doppelt zaehlte: am heutigen
    statt am damaligen Zaehler, oder am Monatsersten statt am Monatsletzten."""
    if chosen.id != target_id and (chosen.id, reading_at_for_date(day)) in stored:
        meters = chosen.physical_meter.measuring_point.physical_meters
        owner = next(m for m in meters if any(r.id == target_id for r in m.registers))
        return (
            f"Für diesen Tag hängt schon ein Stand am Zähler "
            f"{chosen.physical_meter.serial_number}, er gehört aber zu {owner.serial_number}. "
            "Bitte den falschen Stand löschen und erneut importieren"
        )
    first = day.replace(day=1)
    is_month_end = (day + timedelta(days=1)).day == 1
    if is_month_end and stored.get((target_id, reading_at_for_date(first))) == value:
        return (
            f"Derselbe Stand liegt schon am {first:%d.%m.%Y}, wohl aus einem früheren Import. "
            "Bitte dort löschen und erneut importieren"
        )
    return None


def commit_readings(
    db: Session,
    *,
    rows: list[ImportCommitRow],
    user_id: int,
    ip_address: str | None,
    source_filename: str | None,
) -> ImportCommitResponse:
    registers = {
        r.id: r
        for r in db.scalars(
            select(Register)
            .where(Register.id.in_({row.register_id for row in rows}))
            .options(
                selectinload(Register.physical_meter)
                .selectinload(PhysicalMeter.measuring_point)
                .selectinload(MeasuringPoint.physical_meters)
                .selectinload(PhysicalMeter.registers)
            )
        )
    }

    failed: list[ImportFailure] = []
    # (gewaehltes Register, Zielregister, Ablesetag, Stand)
    intended: list[tuple[int, int, date, Decimal]] = []
    for row in rows:
        for cell in row.cells:
            target = _target_register(registers.get(row.register_id), cell.reading_date)
            if isinstance(target, str):
                failed.append(
                    ImportFailure(
                        register_id=row.register_id,
                        reading_date=cell.reading_date,
                        reason=target,
                    )
                )
            else:
                intended.append((row.register_id, target.id, cell.reading_date, cell.value))

    # Gleicher Stand schon da (DB oder Datei): überspringen. Abweichender Stand: melden.
    stored = _existing_values(db, intended) if intended else {}
    known = dict(stored)
    skipped = 0
    to_add: list[Reading] = []
    for chosen_id, register_id, day, value in intended:
        key = (register_id, reading_at_for_date(day))
        present = known.get(key)
        problem = (
            _legacy_problem(
                stored,
                chosen=registers[chosen_id],
                target_id=register_id,
                day=day,
                value=value,
            )
            if present is None
            else None
        )
        if problem is not None:
            failed.append(ImportFailure(register_id=chosen_id, reading_date=day, reason=problem))
        elif present is None:
            known[key] = value
            to_add.append(
                Reading(
                    register_id=register_id,
                    value=value,
                    reading_at=key[1],
                    created_by_user_id=user_id,
                )
            )
        elif present == value:
            skipped += 1
        else:
            failed.append(
                ImportFailure(
                    register_id=chosen_id,
                    reading_date=day,
                    reason=(
                        f"Abweichender Stand {format_decimal_de(present)} ist schon vorhanden, "
                        f"{format_decimal_de(value)} nicht übernommen"
                    ),
                )
            )
    db.add_all(to_add)
    db.flush()

    record(
        db,
        user_id=user_id,
        action=AuditAction.CREATE,
        entity_type=AuditEntityType.READING,
        entity_id=None,
        diff={
            "import": True,
            "created": len(to_add),
            "skipped_existing": skipped,
            "failed": len(failed),
            "source_filename": source_filename,
        },
        ip_address=ip_address,
    )
    return ImportCommitResponse(created=len(to_add), skipped_existing=skipped, failed=failed)
