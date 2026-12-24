"""Tests für die CSV-, JSON- und SQLite-Backup-Export-Endpoints.

Schützen vor Refactor-Regressionen — z. B. ob neue Spalten in das CSV
aufgenommen oder Decimal-Werte versehentlich zu Floats konvertiert
werden, und ob das Voll-Backup ein gültiges, befülltes SQLite liefert.
"""

from __future__ import annotations

import csv
import io
import json
import sqlite3
import tempfile
import zipfile
from pathlib import Path
from typing import Any, cast

from fastapi.testclient import TestClient


def _create_water_mp(client: TestClient) -> dict[str, Any]:
    payload = {
        "name": "Wasser-Export-MP",
        "type": "water",
        "is_bidirectional": False,
        "has_dual_tariff": False,
        "serial_number": "EXP-W-1",
        "installed_at": "2024-01-01",
        "initial_values": {"water": "100.5"},
    }
    resp = client.post("/api/v1/measuring-points", json=payload)
    assert resp.status_code == 201, resp.text
    return cast(dict[str, Any], resp.json())


def test_csv_export_has_expected_columns(admin_client: TestClient) -> None:
    """CSV-Export muss alle Stammdaten-Spalten und das Decimal-Format als
    String (nicht Float) enthalten."""
    mp = _create_water_mp(admin_client)
    register_id = mp["physical_meters"][0]["registers"][0]["id"]
    admin_client.post(
        "/api/v1/readings",
        json={
            "register_id": register_id,
            "value": "123.456",
            "reading_at": "2024-06-01T08:00:00",
        },
    )

    resp = admin_client.get("/api/v1/export/readings.csv")
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"].startswith("text/csv")
    # Deutsches Excel-CSV: UTF-8-BOM + Semikolon-Delimiter. utf-8-sig entfernt
    # die BOM beim Dekodieren, sonst hieße die erste Spalte "﻿id".
    assert resp.content.startswith(b"\xef\xbb\xbf")
    text = resp.content.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text), delimiter=";")
    rows = list(reader)
    expected_cols = {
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
    }
    assert reader.fieldnames is not None
    assert expected_cols <= set(reader.fieldnames), (
        f"CSV-Header unvollständig — fehlt: {expected_cols - set(reader.fieldnames)}"
    )

    # Mindestens unsere zwei Readings (Anfangsstand + manueller POST)
    assert len(rows) >= 2
    # Wert mit Komma-Dezimal (deutsches Format), nicht Punkt.
    matching = [r for r in rows if r["value"] == "123,456"]
    assert len(matching) == 1, "POST-Reading 123,456 muss exakt einmal im CSV stehen"
    assert matching[0]["unit"] == "m³"
    # Datum im deutschen Format DD.MM.YYYY HH:MM (Anwender öffnen das CSV in
    # Excel/LibreOffice, dort wird ISO 8601 nicht erkannt).
    # 08:00 UTC = 10:00 Ortszeit (Sommerzeit).
    assert matching[0]["reading_at"] == "01.06.2024 10:00", (
        f"reading_at sollte DD.MM.YYYY HH:MM sein, war: {matching[0]['reading_at']!r}"
    )
    # created_at inkludiert Sekunden (Server-generierter Timestamp).
    import re

    assert re.match(r"^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}:\d{2}$", matching[0]["created_at"]), (
        f"created_at sollte DD.MM.YYYY HH:MM:SS sein, war: {matching[0]['created_at']!r}"
    )


def test_csv_export_escapes_formula_injection(admin_client: TestClient) -> None:
    """Notiz, die mit ``=`` beginnt, darf in Excel nicht als Formel laufen —
    sie wird mit Apostroph entschärft. Die Zahl-Spalte bleibt unangetastet."""
    mp = _create_water_mp(admin_client)
    register_id = mp["physical_meters"][0]["registers"][0]["id"]
    admin_client.post(
        "/api/v1/readings",
        json={
            "register_id": register_id,
            "value": "200.5",
            "reading_at": "2024-07-01T08:00:00",
            "note": "=1+2",
        },
    )

    resp = admin_client.get("/api/v1/export/readings.csv")
    assert resp.status_code == 200, resp.text
    reader = csv.DictReader(io.StringIO(resp.content.decode("utf-8-sig")), delimiter=";")
    rows = list(reader)
    matching = [r for r in rows if r["note"] == "'=1+2"]
    assert len(matching) == 1, f"Notiz muss mit Apostroph entschärft sein, Zeilen: {rows}"
    # Zahl-Spalte bleibt unverändert (kein Apostroph-Präfix).
    assert matching[0]["value"] == "200,5"


def test_json_dump_structure(admin_client: TestClient) -> None:
    """JSON-Dump enthält die volle Hierarchie: MeasuringPoints → Meter
    → Register → Readings (kein Subset, kein Datenverlust)."""
    mp = _create_water_mp(admin_client)
    register_id = mp["physical_meters"][0]["registers"][0]["id"]
    admin_client.post(
        "/api/v1/readings",
        json={
            "register_id": register_id,
            "value": "200",
            "reading_at": "2024-07-01T08:00:00",
        },
    )

    resp = admin_client.get("/api/v1/export/dump.json")
    assert resp.status_code == 200, resp.text
    data = resp.json()

    assert "measuring_points" in data
    found = next(p for p in data["measuring_points"] if p["name"] == "Wasser-Export-MP")
    assert found["type"] == "water"
    assert len(found["physical_meters"]) == 1
    meter = found["physical_meters"][0]
    assert meter["serial_number"] == "EXP-W-1"
    register = meter["registers"][0]
    assert register["obis_code"] == "water"
    assert any(r["value"] == "200" for r in register["readings"]), (
        "POST-Reading 200 muss im Dump auftauchen"
    )


def test_json_dump_serializes_location_as_name(admin_client: TestClient) -> None:
    """Regression: ``MeasuringPoint.location`` ist eine Relationship (Location-
    ORM-Objekt), kein String. Früher landete das Objekt direkt im Payload und
    ``json.dumps`` kippte mit TypeError → 500, sobald eine MP einen Standort
    hatte. Der Dump muss 200 liefern und den Standort als Name-String führen."""
    loc = admin_client.post("/api/v1/locations", json={"name": "Heizraum-Export"}).json()
    admin_client.post(
        "/api/v1/measuring-points",
        json={
            "name": "Export-Standort-MP",
            "type": "water",
            "is_bidirectional": False,
            "has_dual_tariff": False,
            "location_id": loc["id"],
            "serial_number": "EXP-LOC-1",
            "installed_at": "2024-01-01",
            "initial_values": {},
        },
    )

    resp = admin_client.get("/api/v1/export/dump.json")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    found = next(p for p in data["measuring_points"] if p["name"] == "Export-Standort-MP")
    assert found["location"] == "Heizraum-Export"


def test_json_dump_location_null_when_unset(admin_client: TestClient) -> None:
    """MP ohne Standort serialisiert ``location`` als ``null`` (nicht als leeres
    ORM-Objekt) — und darf den Dump natürlich nicht zum 500 bringen."""
    _create_water_mp(admin_client)
    data = admin_client.get("/api/v1/export/dump.json").json()
    found = next(p for p in data["measuring_points"] if p["name"] == "Wasser-Export-MP")
    assert found["location"] is None


def test_json_dump_includes_kostenstelle(admin_client: TestClient) -> None:
    admin_client.post(
        "/api/v1/measuring-points",
        json={
            "name": "Export-Kostenstelle-MP",
            "type": "water",
            "is_bidirectional": False,
            "has_dual_tariff": False,
            "serial_number": "EXP-KST-1",
            "installed_at": "2024-01-01",
            "initial_values": {},
            "kostenstelle": 4711,
        },
    )
    data = admin_client.get("/api/v1/export/dump.json").json()
    found = next(p for p in data["measuring_points"] if p["name"] == "Export-Kostenstelle-MP")
    assert found["kostenstelle"] == 4711


def test_backup_zip_contains_db_manifest_and_photos(admin_client: TestClient) -> None:
    """Das Voll-Backup-ZIP enthält den SQLite-Snapshot, eine parsebare
    manifest.json und die Foto-Dateien aus dem Medienverzeichnis."""
    from meters.core.config import settings

    _create_water_mp(admin_client)
    photo = settings.media_dir / "export-test-photo.jpg"
    photo.write_bytes(b"\xff\xd8\xff\xe0fake-jpeg-bytes")
    try:
        resp = admin_client.get("/api/v1/export/backup.zip")
        assert resp.status_code == 200, resp.text
        assert resp.headers["content-type"] == "application/zip"
        assert resp.headers["cache-control"] == "private, no-store"
        disposition = resp.headers["content-disposition"]
        assert "meters-backup-" in disposition and ".zip" in disposition

        with zipfile.ZipFile(io.BytesIO(resp.content)) as archive:
            names = set(archive.namelist())
            assert "meters.db" in names
            assert "manifest.json" in names
            assert "photos/export-test-photo.jpg" in names

            manifest = json.loads(archive.read("manifest.json"))
            assert manifest["format"] == 1
            assert manifest["photo_count"] >= 1
            assert manifest["db_sha256"]
            assert manifest["created_at"]

            raw = archive.read("meters.db")
            assert raw.startswith(b"SQLite format 3\x00")

            # Fotos sind bereits komprimierte JPEGs → nur gespeichert.
            photo_info = archive.getinfo("photos/export-test-photo.jpg")
            assert photo_info.compress_type == zipfile.ZIP_STORED
            assert archive.read("photos/export-test-photo.jpg") == photo.read_bytes()

        # Snapshot in Temp-Datei schreiben und prüfen, dass die eben angelegte
        # Messstelle drin ist (bestätigt den konsistenten Hot-Backup inkl. WAL).
        # Eigener Ordner statt NamedTemporaryFile: Windows kann eine noch offene Temp-Datei nicht
        # ein zweites Mal oeffnen, sqlite3 scheitert dort sonst mit "unable to open database file".
        with tempfile.TemporaryDirectory() as ordner:
            pfad = Path(ordner) / "snapshot.db"
            pfad.write_bytes(raw)
            con = sqlite3.connect(pfad)
            try:
                rows = [r[0] for r in con.execute("SELECT name FROM measuring_point")]
            finally:
                con.close()
        assert "Wasser-Export-MP" in rows
    finally:
        photo.unlink(missing_ok=True)


def test_backup_zip_writes_audit_entry(admin_client: TestClient) -> None:
    from sqlalchemy import select

    from meters.db import SessionLocal
    from meters.models import AuditAction, AuditLog

    resp = admin_client.get("/api/v1/export/backup.zip")
    assert resp.status_code == 200, resp.text
    with SessionLocal() as db:
        entry = db.scalar(select(AuditLog).where(AuditLog.action == AuditAction.BACKUP_DOWNLOADED))
    assert entry is not None, "Backup-Download muss einen Audit-Eintrag schreiben"


def test_backup_zip_forbidden_for_non_admin(recorder_client: TestClient) -> None:
    """Das Voll-Backup enthält Passwort-Hashes/TOTP-Secrets → strikt admin-only."""
    resp = recorder_client.get("/api/v1/export/backup.zip")
    assert resp.status_code == 403, resp.text


def test_backup_db_gz_endpoint_removed(admin_client: TestClient) -> None:
    """Regression: der alte gzip-Endpoint ist durch backup.zip ersetzt."""
    resp = admin_client.get("/api/v1/export/backup.db.gz")
    assert resp.status_code == 404, resp.text


def test_csv_export_zeigt_ortszeit(admin_client: TestClient) -> None:
    """Neujahr 00:30 Ortszeit ist 23:30 UTC am 31.12. — im CSV muss der 01.01. stehen."""
    mp = _create_water_mp(admin_client)
    resp = admin_client.post(
        "/api/v1/readings",
        json={
            "register_id": mp["physical_meters"][0]["registers"][0]["id"],
            "value": "555",
            "reading_at": "2024-12-31T23:30:00Z",
        },
    )
    assert resp.status_code == 201, resp.text
    text = admin_client.get("/api/v1/export/readings.csv").content.decode("utf-8-sig")
    rows = csv.DictReader(io.StringIO(text), delimiter=";")
    assert [r["reading_at"] for r in rows if r["value"] == "555"] == ["01.01.2025 00:30"]
