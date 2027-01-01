"""Datenexport: CSV-Liste aller Erfassungen und ein vollständiger JSON-Dump.

Die JSON-Variante ist als Komplett-Backup gedacht (z. B. wenn man das Tool
mal woanders aufsetzen will) — die DB-Datei selbst bleibt aber das primäre
Backup-Artefakt (siehe ``deploy/lxc/backup.sh``).
"""

from __future__ import annotations

import csv
import io
import json
import shutil
import tempfile
import time
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse, Response, StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from starlette.background import BackgroundTask

from meters.api.deps import AdminUser, CurrentUser, DbDep, client_ip
from meters.core.config import settings
from meters.core.problem import ProblemError
from meters.core.timeutil import to_local
from meters.db import engine
from meters.models import (
    AuditAction,
    AuditEntityType,
    MeasuringPoint,
    PhysicalMeter,
    Reading,
    Register,
)
from meters.schemas.common import csv_guard_formula, format_decimal_de, to_utc_iso
from meters.services import audit
from meters.services import backup as backup_service
from meters.services.access import restrict_mp_query, sees_all_measuring_points

router = APIRouter(prefix="/export", tags=["export"])


def _format_de(dt: datetime, *, with_seconds: bool = False) -> str:
    """Datums-/Zeit-Anzeige in Ortszeit, deutsches Format DD.MM.YYYY HH:MM[:SS].

    CSV-Exports werden überwiegend in Excel/LibreOffice gesichtet — dort
    erwarten Anwender deutsche Schreibweise. JSON-Dumps bleiben bewusst
    ISO-8601 (siehe :func:`full_dump`), das ist Maschinen-Format.
    """
    fmt = "%d.%m.%Y %H:%M:%S" if with_seconds else "%d.%m.%Y %H:%M"
    return to_local(dt, settings.timezone).strftime(fmt)


@router.get("/readings.csv")
def readings_csv(db: DbDep, user: CurrentUser) -> StreamingResponse:
    stmt = (
        select(Reading)
        .options(
            selectinload(Reading.register).selectinload(Register.physical_meter),
            selectinload(Reading.created_by),
        )
        .order_by(Reading.reading_at, Reading.id)
    )
    # Recorder bekommt nur Readings auf zugänglichen MPs — über Join.
    if not sees_all_measuring_points(user):
        stmt = stmt.join(Reading.register).join(Register.physical_meter)
        stmt = restrict_mp_query(stmt, user, mp_id_column=PhysicalMeter.measuring_point_id)
    rows = list(db.scalars(stmt))

    buffer = io.StringIO()
    # Semikolon-Delimiter + Komma-Dezimal + UTF-8-BOM für Excel (DE-Locale);
    # Datum ist via _format_de bereits deutsch.
    writer = csv.writer(buffer, delimiter=";", lineterminator="\n")
    writer.writerow(
        [
            "id",
            "reading_at",
            "value",
            "unit",
            "obis_code",
            "register_id",
            "physical_meter_id",
            "serial_number",
            "measuring_point_id",
            "note",
            "created_at",
            "created_by",
        ]
    )
    for r in rows:
        register = r.register
        meter = register.physical_meter
        writer.writerow(
            [
                r.id,
                _format_de(r.reading_at),
                format_decimal_de(r.value),
                csv_guard_formula(register.unit),
                csv_guard_formula(register.obis_code),
                register.id,
                meter.id,
                csv_guard_formula(meter.serial_number),
                meter.measuring_point_id,
                csv_guard_formula(r.note or ""),
                _format_de(r.created_at, with_seconds=True),
                csv_guard_formula(r.created_by.username if r.created_by else ""),
            ]
        )

    return StreamingResponse(
        iter(["﻿" + buffer.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="readings.csv"'},
    )


def _serialize(value: object) -> object:
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, datetime):
        return to_utc_iso(value)
    return value


@router.get("/dump.json")
def full_dump(db: DbDep, _admin: AdminUser) -> Response:
    # Voll-Backup ist admin-only. Recorder-Filter wäre zwar machbar, aber
    # ein "halber Dump" ist als Backup-Artefakt nutzlos und semantisch
    # missverständlich. Wer Recorder-spezifische Daten exportieren will,
    # nimmt /export/readings.csv.
    points = list(
        db.scalars(
            select(MeasuringPoint).options(
                selectinload(MeasuringPoint.location),
                selectinload(MeasuringPoint.physical_meters)
                .selectinload(PhysicalMeter.registers)
                .selectinload(Register.readings),
            )
        )
    )

    payload = {
        "exported_at": to_utc_iso(datetime.now(UTC)),
        "measuring_points": [
            {
                "id": mp.id,
                "name": mp.name,
                "type": mp.type.value,
                # ``location`` ist seit dem Locations-Feature eine Relationship
                # (Location-ORM-Objekt), kein String mehr — den Namen
                # serialisieren, sonst kippt json.dumps mit TypeError (500).
                "location": mp.location.name if mp.location else None,
                "is_bidirectional": mp.is_bidirectional,
                "has_dual_tariff": mp.has_dual_tariff,
                "kostenstelle": mp.kostenstelle,
                "physical_meters": [
                    {
                        "id": m.id,
                        "serial_number": m.serial_number,
                        "installed_at": m.installed_at.isoformat(),
                        "removed_at": m.removed_at.isoformat() if m.removed_at else None,
                        "initial_values": m.initial_values,
                        "registers": [
                            {
                                "id": r.id,
                                "obis_code": r.obis_code,
                                "label": r.label,
                                "unit": r.unit,
                                "is_active": r.is_active,
                                "max_value": format(r.max_value, "f"),
                                "readings": [
                                    {
                                        "id": rd.id,
                                        "value": format(rd.value, "f"),
                                        "reading_at": to_utc_iso(rd.reading_at),
                                        "note": rd.note,
                                        "created_at": _serialize(rd.created_at),
                                        "created_by_user_id": rd.created_by_user_id,
                                    }
                                    for rd in r.readings
                                ],
                            }
                            for r in m.registers
                        ],
                    }
                    for m in mp.physical_meters
                ],
            }
            for mp in points
        ],
    }

    body = json.dumps(payload, ensure_ascii=False, indent=2)
    return Response(
        content=body,
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="meters-dump.json"'},
    )


_BACKUP_TMP_PREFIX = "meters-backup-"
_BACKUP_TMP_MAX_AGE_SECONDS = 60 * 60


def _sweep_stale_backup_dirs() -> None:
    """Loescht Backup-Temp-Verzeichnisse, die aelter als eine Stunde sind.

    Ein laufender Download ist nach einer Stunde sicher durch (oder tot),
    darum ist das Alter ein verlaesslicheres Kriterium als ein Lock.
    Fehler werden geschluckt: das Aufraeumen darf den Download nie
    verhindern.
    """
    now = time.time()
    try:
        entries = list(Path(tempfile.gettempdir()).glob(f"{_BACKUP_TMP_PREFIX}*"))
    except OSError:
        return
    for entry in entries:
        try:
            if not entry.is_dir():
                continue
            if now - entry.stat().st_mtime < _BACKUP_TMP_MAX_AGE_SECONDS:
                continue
        except OSError:
            continue
        shutil.rmtree(entry, ignore_errors=True)


@router.get("/backup.zip")
def full_backup_zip(request: Request, db: DbDep, admin: AdminUser) -> FileResponse:
    """Voll-Backup als ZIP: SQLite-Snapshot + alle Ablese-Fotos + Manifest (admin-only).

    Im Gegensatz zu :func:`full_dump` (menschenlesbarer Teil-Export als JSON) ist
    dies das echte, **verlustfreie** Voll-Backup — die SQLite-Datei inkl.
    User/Sessions/Audit/Eigentümer/Standorte/Lieferungen/Monats-Cache, dazu
    sämtliche Foto-Dateien aus ``media_dir`` und eine ``manifest.json``
    (App-Version, Alembic-Revision, Prüfsumme). Der Snapshot entsteht über
    SQLites Online-Backup-API (wie ``deploy/lxc/backup.sh``): WAL-sicher,
    blockiert keine laufenden Schreibvorgänge.

    Enthält bcrypt-Hashes und TOTP-Secrets → niemals an Nicht-Admins,
    ``Cache-Control: no-store``. Wiederherstellen: Admin ▸ System ▸
    Wiederherstellung (``POST /api/v1/restore/...``).
    """
    db_path = engine.url.database
    if engine.dialect.name != "sqlite" or not db_path:
        raise ProblemError(
            status_code=409,
            title="Backup nur für SQLite-Datenbanken verfügbar",
        )
    src_path = Path(db_path)
    if not src_path.is_file():
        raise ProblemError(status_code=404, title="Datenbankdatei nicht gefunden")

    # Der BackgroundTask unten laeuft nur bei durchgehender Response; ein
    # abgebrochener Download liesse sonst eine komplette DB-Kopie liegen.
    _sweep_stale_backup_dirs()

    tmp_dir = Path(tempfile.mkdtemp(prefix=_BACKUP_TMP_PREFIX))
    try:
        zip_path = backup_service.build_backup_zip(src_path, tmp_dir)
    except Exception:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        raise

    audit.record(
        db,
        user_id=admin.id,
        action=AuditAction.BACKUP_DOWNLOADED,
        entity_type=AuditEntityType.SYSTEM,
        entity_id=None,
        ip_address=client_ip(request),
    )
    db.commit()

    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")

    def _cleanup() -> None:
        # Temp-Verzeichnis samt ZIP nach dem Senden wegräumen.
        shutil.rmtree(tmp_dir, ignore_errors=True)

    return FileResponse(
        zip_path,
        media_type="application/zip",
        filename=f"meters-backup-{stamp}.zip",
        headers={"Cache-Control": "private, no-store"},
        background=BackgroundTask(_cleanup),
    )
