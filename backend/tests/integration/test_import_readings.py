"""Integrationstests für den Zählerstand-Import (xlsx/csv).

Layout: je Zeile eine Messstelle (erste Spalte = Name), je Spalte ein Monat
(Überschrift = Datum), Zellen = Zählerstände. Deckt preview (Parsen +
Auto-Match), commit (Anlegen + idempotentes Überspringen), CSV, Mehr-Register
und admin-only ab.
"""

from __future__ import annotations

import io
from datetime import date
from decimal import Decimal
from typing import Any, cast

from fastapi.testclient import TestClient
from openpyxl import Workbook


def _create_mp(
    client: TestClient,
    *,
    name: str,
    serial: str,
    mtype: str = "water",
    initial: dict[str, str] | None = None,
    bidirectional: bool = False,
) -> dict[str, Any]:
    if initial is None:
        initial = {"water": "0"} if mtype == "water" else {"1.8.0": "0"}
    payload: dict[str, Any] = {
        "name": name,
        "type": mtype,
        "is_bidirectional": bidirectional,
        "has_dual_tariff": False,
        "serial_number": serial,
        "installed_at": "2023-12-01",
        "initial_values": initial,
    }
    resp = client.post("/api/v1/measuring-points", json=payload)
    assert resp.status_code == 201, resp.text
    return cast(dict[str, Any], resp.json())


def _registers(mp: dict[str, Any]) -> dict[str, int]:
    return {r["obis_code"]: r["id"] for r in mp["physical_meters"][0]["registers"]}


def _xlsx(header: list[Any], rows: list[list[Any]]) -> bytes:
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.append(header)
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _upload(client: TestClient, filename: str, content: bytes) -> Any:
    return client.post(
        "/api/v1/imports/readings/preview",
        files={"file": (filename, content, "application/octet-stream")},
    )


def test_preview_xlsx_matches_names_and_parses(admin_client: TestClient) -> None:
    a = _create_mp(admin_client, name="Hauptzähler Wasser", serial="W-1")
    _create_mp(admin_client, name="Garten Wasser", serial="W-2")

    content = _xlsx(
        ["Messstelle", date(2024, 1, 31), date(2024, 2, 29)],
        [
            ["Hauptzähler Wasser", 100, 150],
            ["garten wasser", 10, 12],  # andere Schreibweise -> casefold-Match
            ["Unbekannt", 5, 6],  # kein Match
        ],
    )
    resp = _upload(admin_client, "stände.xlsx", content)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["reading_dates"] == ["2024-01-31", "2024-02-29"]
    by_name = {r["raw_name"]: r for r in body["rows"]}
    assert by_name["Hauptzähler Wasser"]["matched_mp_id"] == a["id"]
    assert by_name["garten wasser"]["matched_mp_id"] is not None
    assert by_name["Unbekannt"]["matched_mp_id"] is None
    cells = by_name["Hauptzähler Wasser"]["cells"]
    assert [c["value"] for c in cells] == ["100", "150"]
    assert [c["reading_date"] for c in cells] == ["2024-01-31", "2024-02-29"]


def test_commit_creates_then_skips_on_reimport(admin_client: TestClient) -> None:
    mp = _create_mp(admin_client, name="Strom Haupt", serial="E-1", mtype="electricity")
    reg = _registers(mp)["1.8.0"]
    rows = {
        "rows": [
            {
                "register_id": reg,
                "cells": [
                    {"reading_date": "2024-01-31", "value": "1000"},
                    {"reading_date": "2024-02-29", "value": "1080"},
                ],
            }
        ],
        "source_filename": "import.xlsx",
    }
    r1 = admin_client.post("/api/v1/imports/readings/commit", json=rows)
    assert r1.status_code == 200, r1.text
    assert r1.json() == {"created": 2, "skipped_existing": 0, "failed": []}

    # Readings sind wirklich angelegt (neben dem Anfangsstand 0 vom MP-Anlegen).
    listing = admin_client.get("/api/v1/readings", params={"register_id": reg})
    values = {float(x["value"]) for x in listing.json()}
    assert {1000.0, 1080.0} <= values

    # Re-Import derselben Datei -> alles übersprungen.
    r2 = admin_client.post("/api/v1/imports/readings/commit", json=rows)
    assert r2.status_code == 200, r2.text
    assert r2.json() == {"created": 0, "skipped_existing": 2, "failed": []}


def test_preview_csv_semicolon_and_comma_decimal(admin_client: TestClient) -> None:
    _create_mp(admin_client, name="Gas Keller", serial="G-1", mtype="electricity")
    csv_text = "Messstelle;31.01.2024;29.02.2024\nGas Keller;1.234,5;1.250,0\n"
    resp = _upload(admin_client, "stände.csv", csv_text.encode("utf-8"))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["reading_dates"] == ["2024-01-31", "2024-02-29"]
    cells = body["rows"][0]["cells"]
    assert [c["value"] for c in cells] == ["1234.5", "1250.0"]


def test_multi_register_mp_commit_into_chosen_register(admin_client: TestClient) -> None:
    mp = _create_mp(
        admin_client,
        name="PV Strom",
        serial="E-PV",
        mtype="electricity",
        bidirectional=True,
        initial={"1.8.0": "0", "2.8.0": "0"},
    )
    regs = _registers(mp)
    assert "1.8.0" in regs and "2.8.0" in regs  # Mehr-Register-MP
    resp = admin_client.post(
        "/api/v1/imports/readings/commit",
        json={
            "rows": [
                {
                    "register_id": regs["1.8.0"],
                    "cells": [{"reading_date": "2024-03-31", "value": "500"}],
                }
            ]
        },
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["created"] == 1
    # Wert landete im gewählten Register (1.8.0), nicht im Einspeise-Register.
    bezug = {
        float(x["value"])
        for x in admin_client.get("/api/v1/readings", params={"register_id": regs["1.8.0"]}).json()
    }
    feed = {
        float(x["value"])
        for x in admin_client.get("/api/v1/readings", params={"register_id": regs["2.8.0"]}).json()
    }
    assert 500.0 in bezug
    assert 500.0 not in feed


def test_preview_flags_unparseable_cell(admin_client: TestClient) -> None:
    _create_mp(admin_client, name="Wasser X", serial="W-X")
    content = _xlsx(
        ["Messstelle", date(2024, 1, 31)],
        [["Wasser X", "kaputt"]],
    )
    resp = _upload(admin_client, "x.xlsx", content)
    assert resp.status_code == 200, resp.text
    cell = resp.json()["rows"][0]["cells"][0]
    assert cell["value"] is None
    assert cell["error"]


def test_commit_reports_invalid_register_without_aborting(admin_client: TestClient) -> None:
    mp = _create_mp(admin_client, name="Wasser Y", serial="W-Y")
    good = _registers(mp)["water"]
    resp = admin_client.post(
        "/api/v1/imports/readings/commit",
        json={
            "rows": [
                {"register_id": good, "cells": [{"reading_date": "2024-01-31", "value": "42"}]},
                {"register_id": 999999, "cells": [{"reading_date": "2024-01-31", "value": "7"}]},
            ]
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["created"] == 1
    assert len(body["failed"]) == 1
    assert body["failed"][0]["register_id"] == 999999


def test_reading_at_is_local_end_of_day() -> None:
    # Historische Monatswerte landen am Tagesende (23:59:59 lokal), nicht 12:00.
    from datetime import UTC, date
    from zoneinfo import ZoneInfo

    from meters.core.config import settings
    from meters.services.consumption import local_date
    from meters.services.import_readings import reading_at_for_date

    dt = reading_at_for_date(date(2024, 1, 31))  # naive UTC
    local = dt.replace(tzinfo=UTC).astimezone(ZoneInfo(settings.timezone))
    assert (local.hour, local.minute, local.second) == (23, 59, 59)
    assert local_date(dt) == date(2024, 1, 31)  # Datum bleibt stabil


def test_import_is_admin_only(recorder_client: TestClient) -> None:
    content = _xlsx(["Messstelle", date(2024, 1, 31)], [["X", 1]])
    assert _upload(recorder_client, "x.xlsx", content).status_code == 403
    commit = recorder_client.post(
        "/api/v1/imports/readings/commit",
        json={
            "rows": [{"register_id": 1, "cells": [{"reading_date": "2024-01-31", "value": "1"}]}]
        },
    )
    assert commit.status_code == 403


def test_mehrdeutiger_tausenderpunkt_wird_gemeldet(admin_client: TestClient) -> None:
    """„12.345" kann 12345 oder 12,345 heissen — im Text lieber nachfragen als raten."""
    _create_mp(admin_client, name="Zähler A", serial="W-9")
    kopf = "Messstelle;31.01.2024;29.02.2024;31.03.2024;30.04.2024;31.05.2024\n"
    zeile = "Zähler A;12.345;12.345,6;1234.5;0.345;1,234.5\n"
    resp = _upload(admin_client, "s.csv", (kopf + zeile).encode())
    assert resp.status_code == 200, resp.text
    cells = resp.json()["rows"][0]["cells"]
    assert [c["value"] for c in cells] == [None, "12345.6", "1234.5", "0.345", None]
    assert "mehrdeutig" in cells[0]["error"]
    assert cells[4]["error"]


def test_excel_zahl_mit_drei_nachkommastellen_ist_eindeutig(admin_client: TestClient) -> None:
    _create_mp(admin_client, name="Zähler A", serial="W-9")
    content = _xlsx(["Messstelle", date(2024, 1, 31)], [["Zähler A", 12.345]])
    cells = _upload(admin_client, "s.xlsx", content).json()["rows"][0]["cells"]
    assert cells[0]["value"] == "12.345"


def test_wahrheitswert_ist_nur_ein_zellenfehler(admin_client: TestClient) -> None:
    content = _xlsx(["MP", date(2025, 1, 31), date(2025, 2, 28)], [["X", True, 5]])
    resp = _upload(admin_client, "s.xlsx", content)
    assert resp.status_code == 200, resp.text
    cells = resp.json()["rows"][0]["cells"]
    assert cells[0]["error"] is not None
    assert cells[1]["error"] is None


# --- Zählerwechsel, Zukunft, Widersprüche, Dateiformate --------------------------------


def _commit(client: TestClient, register_id: int, *cells: tuple[str, str]) -> dict[str, Any]:
    resp = client.post(
        "/api/v1/imports/readings/commit",
        json={
            "rows": [
                {
                    "register_id": register_id,
                    "cells": [{"reading_date": d, "value": v} for d, v in cells],
                }
            ]
        },
    )
    assert resp.status_code == 200, resp.text
    return cast(dict[str, Any], resp.json())


def _swapped_meter(client: TestClient) -> tuple[dict[str, Any], int, int]:
    """Messstelle mit Zählerwechsel am 30.06.2025: (Messstelle, altes, neues Register)."""
    mp = _create_mp(client, name="Tausch", serial="ALT", mtype="electricity")
    resp = client.post(
        f"/api/v1/measuring-points/{mp['id']}/replace-meter",
        json={
            "final_readings": {"1.8.0": "50000"},
            "removed_at": "2025-06-30",
            "new_serial_number": "NEU",
            "installed_at": "2025-06-30",
            "initial_readings": {"1.8.0": "0"},
        },
    )
    assert resp.status_code == 200, resp.text
    by_serial = {
        m["serial_number"]: m["registers"][0]["id"] for m in resp.json()["physical_meters"]
    }
    return mp, by_serial["ALT"], by_serial["NEU"]


def test_import_ordnet_staende_dem_damals_eingebauten_zaehler_zu(admin_client: TestClient) -> None:
    mp, old, new = _swapped_meter(admin_client)

    result = _commit(
        admin_client,
        new,
        ("2023-12-31", "20000"),
        ("2024-12-31", "40000"),
        ("2025-12-31", "600"),
    )

    assert result == {"created": 3, "skipped_existing": 0, "failed": []}
    readings = admin_client.get("/api/v1/readings", params={"measuring_point_id": mp["id"]}).json()
    register_of = {r["value"]: r["register_id"] for r in readings}
    assert (register_of["20000"], register_of["40000"], register_of["600"]) == (old, old, new)
    years = admin_client.get(
        f"/api/v1/measuring-points/{mp['id']}/consumption", params={"granularity": "year"}
    ).json()
    by_year = {p["period_start"][:4]: Decimal(p["consumption"]) for p in years}
    assert by_year["2024"] == 20000
    assert by_year["2025"] == 10600


def test_import_am_tag_des_zaehlerwechsels_wird_gemeldet(admin_client: TestClient) -> None:
    _mp, _old, new = _swapped_meter(admin_client)

    result = _commit(admin_client, new, ("2025-06-30", "50000"))

    assert result["created"] == 0
    assert "Zählerwechsel" in result["failed"][0]["reason"]


def test_import_vor_dem_einbau_des_ersten_zaehlers_bleibt_moeglich(
    admin_client: TestClient,
) -> None:
    mp = _create_mp(admin_client, name="Erst", serial="E", initial={})
    assert _commit(admin_client, _registers(mp)["water"], ("2020-01-31", "1"))["created"] == 1


def test_import_lehnt_zukunft_ab(admin_client: TestClient) -> None:
    mp = _create_mp(admin_client, name="Zukunft", serial="Z")
    result = _commit(admin_client, _registers(mp)["water"], ("2099-12-31", "5"))
    assert result["created"] == 0
    assert "Zukunft" in result["failed"][0]["reason"]

    content = _xlsx(["Messstelle", date(2099, 12, 31)], [["Zukunft", 5]])
    cell = _upload(admin_client, "z.xlsx", content).json()["rows"][0]["cells"][0]
    assert cell["value"] is None
    assert "Zukunft" in cell["error"]


def test_import_meldet_abweichende_werte_statt_sie_still_zu_ueberspringen(
    admin_client: TestClient,
) -> None:
    mp = _create_mp(admin_client, name="Doppelt", serial="D")
    reg = _registers(mp)["water"]

    in_file = _commit(admin_client, reg, ("2025-01-31", "100"), ("2025-01-31", "250"))
    assert (in_file["created"], in_file["skipped_existing"]) == (1, 0)
    assert "100" in in_file["failed"][0]["reason"]

    in_db = _commit(admin_client, reg, ("2025-01-31", "300"))
    assert (in_db["created"], in_db["skipped_existing"]) == (0, 0)
    assert "100" in in_db["failed"][0]["reason"]

    same = _commit(admin_client, reg, ("2025-01-31", "100.0"))
    assert same == {"created": 0, "skipped_existing": 1, "failed": []}


def test_csv_aus_excel_in_windows_1252(admin_client: TestClient) -> None:
    mp = _create_mp(admin_client, name="Hauptzähler", serial="H")
    resp = _upload(admin_client, "s.csv", "Messstelle;31.01.2024\nHauptzähler;100".encode("cp1252"))
    assert resp.status_code == 200, resp.text
    assert resp.json()["rows"][0]["matched_mp_id"] == mp["id"]


def test_ueberschrift_nur_mit_monat_meint_den_monatsletzten(admin_client: TestClient) -> None:
    resp = _upload(admin_client, "m.csv", b"Messstelle;01/2025;2024-02\nX;1;2")
    assert resp.json()["reading_dates"] == ["2025-01-31", "2024-02-29"]


def test_import_meldet_alten_import_am_monatsersten(admin_client: TestClient) -> None:
    """Früher bedeutete die Überschrift 02/2024 den 1. Februar, heute den Monatsletzten."""
    reg = _registers(_create_mp(admin_client, name="Alt", serial="A"))["water"]
    assert _commit(admin_client, reg, ("2024-02-01", "10"))["created"] == 1

    result = _commit(admin_client, reg, ("2024-02-29", "10"))

    assert result["created"] == 0
    assert "01.02.2024" in result["failed"][0]["reason"]


def test_import_meldet_stand_der_noch_am_falschen_zaehler_haengt(
    admin_client: TestClient,
) -> None:
    _mp, _old, new = _swapped_meter(admin_client)
    wrong = admin_client.post(
        "/api/v1/readings",
        json={
            "register_id": new,
            "value": "40000",
            "reading_at": "2024-12-31T22:59:59Z",
            "acknowledge_warnings": True,
        },
    )
    assert wrong.status_code == 201, wrong.text

    result = _commit(admin_client, new, ("2024-12-31", "40000"))

    assert result["created"] == 0
    assert "ALT" in result["failed"][0]["reason"]


def test_import_heizung_verwechselt_gleich_nummerierte_register_nicht(
    admin_client: TestClient,
) -> None:
    def register(label: str) -> dict[str, Any]:
        return {"label": label, "unit": "kWh", "accepts_deliveries": False}

    mp = admin_client.post(
        "/api/v1/measuring-points",
        json={
            "name": "Heizung",
            "type": "heating",
            "heating_source": "gas",
            "serial_number": "ALT",
            "installed_at": "2023-12-01",
            "registers": [register("Heizung"), register("Warmwasser")],
        },
    ).json()
    hot_water = mp["physical_meters"][0]["registers"][1]["id"]
    admin_client.patch(f"/api/v1/registers/{hot_water}", json={"is_active": False})
    swapped = admin_client.post(
        f"/api/v1/measuring-points/{mp['id']}/replace-meter",
        json={
            "final_readings": {"heat.0": "100"},
            "removed_at": "2025-06-30",
            "new_serial_number": "NEU",
            "installed_at": "2025-06-30",
        },
    ).json()
    new_meter = next(m for m in swapped["physical_meters"] if m["removed_at"] is None)
    solar = admin_client.post(
        f"/api/v1/physical-meters/{new_meter['id']}/registers", json=register("Solar")
    ).json()

    result = _commit(admin_client, solar["id"], ("2024-12-31", "777"))

    assert result["created"] == 0
    assert "kein passendes Register" in result["failed"][0]["reason"]


def test_vorschau_weist_unmoeglich_grossen_stand_aus(admin_client: TestClient) -> None:
    resp = _upload(admin_client, "g.csv", b"Messstelle;31.01.2024\nX;4012345678901")
    assert "zu groß" in resp.json()["rows"][0]["cells"][0]["error"]
