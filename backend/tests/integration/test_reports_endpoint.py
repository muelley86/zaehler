"""Integrationstests für den Auswertungen-Aggregations-Endpoint.

Testet ``GET /reports/aggregate`` (+ ``/aggregate.csv``) end-to-end über die
HTTP-API: Gruppierung je Dimension, Einheiten-/Typ-Trennung, NULL-Buckets,
Einspeisung als eigene Zeilen, Gesamt vs. Monat, Recorder-Filter/partial und CSV.
"""

from __future__ import annotations

import csv
import io
from datetime import datetime
from decimal import Decimal
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from openpyxl.cell.cell import Cell, MergedCell
from openpyxl.worksheet.worksheet import Worksheet
from sqlalchemy.orm import Session

from meters.models import User, UserMeasuringPointAccess


def _grant(db: Session, *, user: User, mp_id: int, granted_by: User) -> None:
    db.add(
        UserMeasuringPointAccess(
            user_id=user.id, measuring_point_id=mp_id, granted_by_user_id=granted_by.id
        )
    )
    db.commit()


def _create_mp(
    client: TestClient,
    *,
    name: str,
    serial: str,
    mtype: str = "water",
    initial: dict[str, str] | None = None,
    bidirectional: bool = False,
    **extra: Any,
) -> dict[str, Any]:
    if initial is None:
        initial = {"water": "0"} if mtype == "water" else {"1.8.0": "0"}
    payload: dict[str, Any] = {
        "name": name,
        "type": mtype,
        "is_bidirectional": bidirectional,
        "has_dual_tariff": False,
        "serial_number": serial,
        "installed_at": "2024-01-01",
        "initial_values": initial,
        **extra,
    }
    resp = client.post("/api/v1/measuring-points", json=payload)
    assert resp.status_code == 201, resp.text
    return cast(dict[str, Any], resp.json())


def _registers(mp: dict[str, Any]) -> dict[str, int]:
    return {r["obis_code"]: r["id"] for r in mp["physical_meters"][0]["registers"]}


def _add(client: TestClient, register_id: int, value: str, at: str) -> None:
    resp = client.post(
        "/api/v1/readings",
        json={"register_id": register_id, "value": value, "reading_at": at},
    )
    assert resp.status_code == 201, resp.text


def _agg(client: TestClient, **params: Any) -> dict[str, Any]:
    resp = client.get("/api/v1/reports/aggregate", params=params)
    assert resp.status_code == 200, resp.text
    return cast(dict[str, Any], resp.json())


_CSV_HEADER = (
    "Dimension;Gruppe;Gruppen_ID;Seriennummer;Zählerart;Richtung;Einheit;"
    "Periode_von;Periode_bis;Wandlerfaktor;Zählerstand_Beginn;Zählerstand_Ende;Verbrauch"
)


def _csv_rows(client: TestClient, **params: Any) -> list[dict[str, str]]:
    resp = client.get("/api/v1/reports/aggregate.csv", params=params)
    assert resp.status_code == 200, resp.text
    return list(csv.DictReader(io.StringIO(resp.text.lstrip("﻿")), delimiter=";"))


def _de(value: str) -> Decimal:
    return Decimal(value.replace(",", "."))


def test_total_sum_by_kostenstelle(admin_client: TestClient) -> None:
    a = _create_mp(admin_client, name="A", serial="SN-A", kostenstelle=10001)
    b = _create_mp(admin_client, name="B", serial="SN-B", kostenstelle=10001)
    c = _create_mp(admin_client, name="C", serial="SN-C", kostenstelle=20002)
    _add(admin_client, _registers(a)["water"], "100", "2024-06-15T12:00:00Z")
    _add(admin_client, _registers(b)["water"], "50", "2024-06-15T12:00:00Z")
    _add(admin_client, _registers(c)["water"], "30", "2024-06-15T12:00:00Z")

    body = _agg(admin_client, dimension="kostenstelle", granularity="total")
    assert body["partial"] is False
    by_group = {r["group_label"]: r for r in body["rows"]}
    assert float(by_group["10001"]["consumption"]) == 150.0
    assert by_group["10001"]["unit"] == "m³"
    assert by_group["10001"]["period_start"] is None  # Gesamt-Modus
    assert float(by_group["20002"]["consumption"]) == 30.0


def test_units_are_not_mixed(admin_client: TestClient) -> None:
    # Eine Kostenstelle mit Strom (kWh) + Wasser (m³) -> zwei getrennte Zeilen.
    strom = _create_mp(
        admin_client, name="Strom", serial="E-1", mtype="electricity", kostenstelle=30003
    )
    wasser = _create_mp(admin_client, name="Wasser", serial="W-1", kostenstelle=30003)
    _add(admin_client, _registers(strom)["1.8.0"], "200", "2024-06-15T12:00:00Z")
    _add(admin_client, _registers(wasser)["water"], "40", "2024-06-15T12:00:00Z")

    body = _agg(admin_client, dimension="kostenstelle", granularity="total")
    rows = [r for r in body["rows"] if r["group_label"] == "30003"]
    units = {r["unit"]: float(r["consumption"]) for r in rows}
    assert units == {"kWh": 200.0, "m³": 40.0}


def test_null_kostenstelle_bucket(admin_client: TestClient) -> None:
    a = _create_mp(admin_client, name="A", serial="SN-A")  # keine Kostenstelle
    _add(admin_client, _registers(a)["water"], "10", "2024-06-15T12:00:00Z")
    body = _agg(admin_client, dimension="kostenstelle", granularity="total")
    row = next(r for r in body["rows"] if r["group_label"] == "ohne Kostenstelle")
    assert row["group_key"] is None
    assert float(row["consumption"]) == 10.0


def test_total_equals_month_sum(admin_client: TestClient) -> None:
    a = _create_mp(admin_client, name="A", serial="SN-A", kostenstelle=40004)
    reg = _registers(a)["water"]
    _add(admin_client, reg, "10", "2024-01-15T12:00:00Z")
    _add(admin_client, reg, "30", "2024-02-15T12:00:00Z")
    _add(admin_client, reg, "60", "2024-03-15T12:00:00Z")

    total = _agg(admin_client, dimension="kostenstelle", granularity="total")
    total_val = next(r for r in total["rows"] if r["group_label"] == "40004")["consumption"]

    month = _agg(admin_client, dimension="kostenstelle", granularity="month")
    month_sum = sum(float(r["consumption"]) for r in month["rows"] if r["group_label"] == "40004")
    assert float(total_val) == month_sum == 60.0


def test_feed_in_is_separate_row(admin_client: TestClient) -> None:
    mp = _create_mp(
        admin_client,
        name="PV",
        serial="E-PV",
        mtype="electricity",
        bidirectional=True,
        initial={"1.8.0": "0", "2.8.0": "0"},
        kostenstelle=50005,
    )
    regs = _registers(mp)
    _add(admin_client, regs["1.8.0"], "100", "2024-06-15T12:00:00Z")  # Bezug
    _add(admin_client, regs["2.8.0"], "30", "2024-06-15T12:00:00Z")  # Einspeisung

    body = _agg(admin_client, dimension="kostenstelle", granularity="total")
    rows = [r for r in body["rows"] if r["group_label"] == "50005"]
    # Einspeisung (2.8.0) erscheint als eigene Zeile und wird NIE mit dem
    # Bezug summiert (100 + 30 wäre fachlich sinnlos, 30 verschweigen auch).
    by_direction = {r["direction"]: float(r["consumption"]) for r in rows}
    assert by_direction == {"bezug": 100.0, "einspeisung": 30.0}


def test_dimension_meter_type(admin_client: TestClient) -> None:
    strom = _create_mp(admin_client, name="S", serial="E-1", mtype="electricity")
    wasser = _create_mp(admin_client, name="W", serial="W-1")
    _add(admin_client, _registers(strom)["1.8.0"], "70", "2024-06-15T12:00:00Z")
    _add(admin_client, _registers(wasser)["water"], "20", "2024-06-15T12:00:00Z")
    body = _agg(admin_client, dimension="meter_type", granularity="total")
    by_label = {r["group_label"]: r for r in body["rows"]}
    assert float(by_label["Strom"]["consumption"]) == 70.0
    assert float(by_label["Wasser"]["consumption"]) == 20.0


def test_dimension_measuring_point(admin_client: TestClient) -> None:
    # Je Zähler eine Zeile: group_label = MP-Name, group_key = MP-ID, Summe im Zeitraum.
    a = _create_mp(admin_client, name="Halle Nord", serial="W-N")
    b = _create_mp(admin_client, name="Halle Süd", serial="W-S")
    _add(admin_client, _registers(a)["water"], "90", "2024-06-15T12:00:00Z")
    _add(admin_client, _registers(b)["water"], "40", "2024-06-15T12:00:00Z")

    body = _agg(admin_client, dimension="measuring_point", granularity="total")
    by_label = {r["group_label"]: r for r in body["rows"]}
    assert set(by_label) == {"Halle Nord", "Halle Süd"}
    assert by_label["Halle Nord"]["group_key"] == a["id"]
    assert float(by_label["Halle Nord"]["consumption"]) == 90.0
    assert float(by_label["Halle Süd"]["consumption"]) == 40.0


def test_dimension_owner(admin_client: TestClient) -> None:
    owner = admin_client.post("/api/v1/owners", json={"name": "Mustermann GmbH"})
    assert owner.status_code == 201, owner.text
    owner_id = owner.json()["id"]
    a = _create_mp(
        admin_client, name="A", serial="SN-A", owner_id=owner_id, owner_valid_from="2024-01-01"
    )
    _add(admin_client, _registers(a)["water"], "15", "2024-06-15T12:00:00Z")
    body = _agg(admin_client, dimension="owner", granularity="total")
    by_label = {r["group_label"]: r for r in body["rows"]}
    assert float(by_label["Mustermann GmbH"]["consumption"]) == 15.0
    assert by_label["Mustermann GmbH"]["group_key"] == owner_id


def test_recorder_partial_and_filtered(
    admin_client: TestClient,
    recorder_client: TestClient,
    db: Session,
    admin_user: User,
    recorder_user: User,
) -> None:
    a = _create_mp(admin_client, name="A", serial="SN-A", kostenstelle=60006)
    b = _create_mp(admin_client, name="B", serial="SN-B", kostenstelle=60006)
    _add(admin_client, _registers(a)["water"], "100", "2024-06-15T12:00:00Z")
    _add(admin_client, _registers(b)["water"], "100", "2024-06-15T12:00:00Z")
    _grant(db, user=recorder_user, mp_id=a["id"], granted_by=admin_user)  # nur A

    body = _agg(recorder_client, dimension="kostenstelle", granularity="total")
    assert body["partial"] is True
    row = next(r for r in body["rows"] if r["group_label"] == "60006")
    # Recorder sieht nur A -> Summe 100, nicht 200.
    assert float(row["consumption"]) == 100.0


def test_recorder_without_access_sees_empty(
    admin_client: TestClient, recorder_client: TestClient
) -> None:
    a = _create_mp(admin_client, name="A", serial="SN-A", kostenstelle=70007)
    _add(admin_client, _registers(a)["water"], "100", "2024-06-15T12:00:00Z")
    body = _agg(recorder_client, dimension="kostenstelle", granularity="total")
    assert body["partial"] is True
    assert body["rows"] == []


def test_invalid_dimension_422(admin_client: TestClient) -> None:
    resp = admin_client.get(
        "/api/v1/reports/aggregate", params={"dimension": "nonsense", "granularity": "total"}
    )
    assert resp.status_code == 422


def test_csv_export(admin_client: TestClient) -> None:
    a = _create_mp(admin_client, name="A", serial="SN-A", kostenstelle=80008)
    _add(admin_client, _registers(a)["water"], "42", "2024-06-15T12:00:00Z")
    resp = admin_client.get(
        "/api/v1/reports/aggregate.csv",
        params={"dimension": "kostenstelle", "granularity": "total"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"].startswith("text/csv")
    text = resp.text
    # Deutsches Excel-CSV: Semikolon-Delimiter + UTF-8-BOM.
    assert text.startswith("﻿")
    assert text.splitlines()[0] == "﻿" + _CSV_HEADER
    # Zeile: Kostenstelle;80008;80008;;Wasser;Bezug;m³;;;;;;42 (Gesamt-Modus ->
    # keine Perioden; group_key der Kostenstelle == die Kostenstellen-Nummer;
    # Seriennummer/Zaehlerstaende nur bei Dimension Messstelle).
    assert "Kostenstelle;80008;80008;;Wasser;Bezug;m³;;;;;;" in text
    data_line = next(line for line in text.splitlines() if line.startswith("Kostenstelle;80008"))
    assert float(data_line.rsplit(";", 1)[1]) == 42.0


def test_csv_export_dimension_measuring_point(admin_client: TestClient) -> None:
    # Regression: Dimension "Messstelle" hatte kein CSV-Label -> KeyError -> 500.
    a = _create_mp(admin_client, name="Halle Nord", serial="W-N")
    _add(admin_client, _registers(a)["water"], "42", "2024-06-15T12:00:00Z")
    resp = admin_client.get(
        "/api/v1/reports/aggregate.csv",
        params={"dimension": "measuring_point", "granularity": "total"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"].startswith("text/csv")
    # Gruppen_ID-Spalte traegt bei Dimension Messstelle die MP-ID (stabiler
    # Match-Key fuer externe Import-Blaetter), zwischen Name und Seriennummer.
    assert f"Messstelle;Halle Nord;{a['id']};W-N;Wasser;Bezug;m³;;;" in resp.text


def test_csv_export_total_with_range_fills_period(admin_client: TestClient) -> None:
    # Gesamt-Modus mit gewähltem Zeitraum (z. B. „letzter Monat"): die Spalten
    # Periode_von/Periode_bis sollen das gewählte Fenster (from_at/to_at) zeigen,
    # auch wenn es keine Bucket-Grenzen gibt. Vorher waren sie leer (;;).
    a = _create_mp(admin_client, name="Halle Nord", serial="W-N")
    reg = _registers(a)["water"]
    _add(admin_client, reg, "10", "2024-05-15T12:00:00Z")
    _add(admin_client, reg, "20", "2024-06-15T12:00:00Z")
    resp = admin_client.get(
        "/api/v1/reports/aggregate.csv",
        params={
            "dimension": "measuring_point",
            "granularity": "total",
            "from_at": "2024-05-01",
            "to_at": "2024-05-31",
        },
    )
    assert resp.status_code == 200, resp.text
    prefix = f"Messstelle;Halle Nord;{a['id']}"
    data_line = next(line for line in resp.text.splitlines() if line.startswith(prefix))
    cols = data_line.split(";")
    # Spalten: Dimension;Gruppe;Gruppen_ID;Seriennummer;Zählerart;Richtung;Einheit;
    #          Periode_von;Periode_bis;...
    assert cols[7] == "01.05.2024", cols  # Periode_von = from_at
    assert cols[8] == "31.05.2024", cols  # Periode_bis = to_at


def test_csv_export_german_number_and_date_format(admin_client: TestClient) -> None:
    # Deutsches Excel-Format: ; -Trennung, Komma-Dezimal, Perioden als TT.MM.JJJJ.
    a = _create_mp(admin_client, name="A", serial="SN-A", kostenstelle=90009)
    reg = _registers(a)["water"]
    # Monatsgrenz-genaue Stände, damit der Februar-Verbrauch ungeteilt 2,5 ist
    # (die Tages-Interpolation würde ein über die Grenze reichendes Intervall
    # sonst anteilig aufteilen).
    _add(admin_client, reg, "10", "2024-01-31T12:00:00Z")
    _add(admin_client, reg, "12.5", "2024-02-29T12:00:00Z")  # Verbrauch 2,5 (ganz im Februar)

    resp = admin_client.get(
        "/api/v1/reports/aggregate.csv",
        params={"dimension": "kostenstelle", "granularity": "month"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.text.startswith("﻿")
    # Zwei Monats-Buckets: Januar (10) und Februar (2,5). Den Februar-Bucket
    # gezielt prüfen: Komma-Dezimal + Periode_bis als TT.MM.JJJJ (29.02.2024).
    feb = next(
        line
        for line in resp.text.splitlines()
        if line.startswith("Kostenstelle;90009") and line.endswith(";2,5")
    )
    cols = feb.split(";")
    assert cols[-1] == "2,5"  # Komma-Dezimal, kein Punkt
    # Spalten: Dimension;Gruppe;Gruppen_ID;Seriennummer;Zählerart;Richtung;Einheit;
    #          Periode_von;Periode_bis;...
    assert cols[8] == "29.02.2024", cols  # Periode_bis


def test_csv_export_escapes_formula_injection(admin_client: TestClient) -> None:
    # MP-Name, der mit "=" beginnt, darf in Excel nicht als Formel laufen ->
    # group_label wird mit Apostroph entschärft.
    a = _create_mp(admin_client, name="=Tricky", serial="W-T")
    _add(admin_client, _registers(a)["water"], "5", "2024-06-15T12:00:00Z")
    resp = admin_client.get(
        "/api/v1/reports/aggregate.csv",
        params={"dimension": "measuring_point", "granularity": "total"},
    )
    assert resp.status_code == 200, resp.text
    assert f"Messstelle;'=Tricky;{a['id']};W-T;Wasser;Bezug;m³;;;" in resp.text


def test_csv_meter_readings_month_by_measuring_point(admin_client: TestClient) -> None:
    # Monatsend-Staende liegen genau auf der Periodengrenze -> echte Ablesewerte,
    # Ende - Beginn = Verbrauch.
    a = _create_mp(admin_client, name="Halle Nord", serial="W-N")
    reg = _registers(a)["water"]
    _add(admin_client, reg, "10", "2024-01-31T12:00:00Z")
    _add(admin_client, reg, "12.5", "2024-02-29T12:00:00Z")

    rows = _csv_rows(
        admin_client,
        dimension="measuring_point",
        granularity="month",
        from_at="2024-02-01",
        to_at="2024-02-29",
    )
    assert len(rows) == 1
    row = rows[0]
    assert row["Gruppen_ID"] == str(a["id"])
    assert row["Seriennummer"] == "W-N"
    assert row["Wandlerfaktor"] == ""
    assert row["Zählerstand_Beginn"] == "10"
    assert row["Zählerstand_Ende"] == "12,5"
    assert row["Verbrauch"] == "2,5"


def test_csv_meter_readings_interpolated_add_up_to_consumption(admin_client: TestClient) -> None:
    # Ablesungen mitten im Monat: Staende werden taggenau auf die Grenzen
    # interpoliert, damit Ende - Beginn exakt den (geclippten) Verbrauch ergibt.
    a = _create_mp(admin_client, name="Clip", serial="W-C", initial={})
    reg = _registers(a)["water"]
    _add(admin_client, reg, "10", "2024-01-15T12:00:00Z")
    _add(admin_client, reg, "31", "2024-02-15T12:00:00Z")
    _add(admin_client, reg, "60", "2024-04-10T12:00:00Z")

    rows = _csv_rows(
        admin_client,
        dimension="measuring_point",
        granularity="total",
        from_at="2024-02-01",
        to_at="2024-02-29",
    )
    row = next(r for r in rows if r["Gruppe"] == "Clip")
    start, end = _de(row["Zählerstand_Beginn"]), _de(row["Zählerstand_Ende"])
    # Beginn = Stand Ende 31.01.: 10 + 21 * 16/31 = 20,84 (Tagesrate 21/31).
    assert abs(start - Decimal("20.8387")) < Decimal("0.001")
    assert abs((end - start) - _de(row["Verbrauch"])) < Decimal("0.000001")


def test_csv_meter_readings_transformer_factor_raw_values(admin_client: TestClient) -> None:
    mp = _create_mp(
        admin_client,
        name="Wandler",
        serial="E-W",
        mtype="electricity",
        transformer_factor=40,
    )
    reg = _registers(mp)["1.8.0"]
    _add(admin_client, reg, "10", "2024-01-31T12:00:00Z")
    _add(admin_client, reg, "12", "2024-02-29T12:00:00Z")

    rows = _csv_rows(
        admin_client,
        dimension="measuring_point",
        granularity="month",
        from_at="2024-02-01",
        to_at="2024-02-29",
    )
    row = rows[0]
    # Staende wie am Display, Verbrauch = (Ende - Beginn) x Wandlerfaktor.
    assert row["Wandlerfaktor"] == "40"
    assert (row["Zählerstand_Beginn"], row["Zählerstand_Ende"]) == ("10", "12")
    assert row["Verbrauch"] == "80"


def test_csv_meter_readings_feed_in_uses_own_register(admin_client: TestClient) -> None:
    mp = _create_mp(
        admin_client,
        name="PV",
        serial="E-PV",
        mtype="electricity",
        bidirectional=True,
        initial={"1.8.0": "0", "2.8.0": "0"},
    )
    regs = _registers(mp)
    _add(admin_client, regs["1.8.0"], "100", "2024-01-31T12:00:00Z")
    _add(admin_client, regs["2.8.0"], "30", "2024-01-31T12:00:00Z")
    _add(admin_client, regs["1.8.0"], "150", "2024-02-29T12:00:00Z")
    _add(admin_client, regs["2.8.0"], "45", "2024-02-29T12:00:00Z")

    rows = _csv_rows(
        admin_client,
        dimension="measuring_point",
        granularity="month",
        from_at="2024-02-01",
        to_at="2024-02-29",
    )
    by_dir = {r["Richtung"]: r for r in rows}
    assert (by_dir["Bezug"]["Zählerstand_Beginn"], by_dir["Bezug"]["Zählerstand_Ende"]) == (
        "100",
        "150",
    )
    assert (
        by_dir["Einspeisung"]["Zählerstand_Beginn"],
        by_dir["Einspeisung"]["Zählerstand_Ende"],
    ) == ("30", "45")


def test_csv_meter_readings_across_meter_change(admin_client: TestClient) -> None:
    a = _create_mp(admin_client, name="Tausch", serial="W-ALT")
    reg = _registers(a)["water"]
    _add(admin_client, reg, "400", "2024-05-31T12:00:00Z")
    resp = admin_client.post(
        f"/api/v1/measuring-points/{a['id']}/replace-meter",
        json={
            "final_readings": {"water": "500"},
            "removed_at": "2024-06-20",
            "new_serial_number": "W-NEU",
            "installed_at": "2024-06-20",
            "initial_readings": {"water": "0"},
        },
    )
    assert resp.status_code == 200, resp.text
    new_reg = next(
        r["id"]
        for pm in resp.json()["physical_meters"]
        if pm["serial_number"] == "W-NEU"
        for r in pm["registers"]
    )
    _add(admin_client, new_reg, "30", "2024-06-30T12:00:00Z")

    rows = _csv_rows(
        admin_client,
        dimension="measuring_point",
        granularity="month",
        from_at="2024-06-01",
        to_at="2024-06-30",
    )
    row = rows[0]
    # Beide Geraete haben im Juni beigetragen: Beginn vom alten, Ende vom neuen.
    assert row["Seriennummer"] == "W-ALT / W-NEU"
    assert (row["Zählerstand_Beginn"], row["Zählerstand_Ende"]) == ("400", "30")
    assert row["Verbrauch"] == "130"


def test_csv_meter_columns_empty_for_other_dimensions(admin_client: TestClient) -> None:
    a = _create_mp(admin_client, name="A", serial="SN-A", kostenstelle=11011)
    reg = _registers(a)["water"]
    _add(admin_client, reg, "10", "2024-01-31T12:00:00Z")
    _add(admin_client, reg, "12", "2024-02-29T12:00:00Z")

    rows = _csv_rows(admin_client, dimension="kostenstelle", granularity="month")
    assert rows
    for row in rows:
        # Eine Gruppe summiert mehrere Zaehler -> kein ablesbarer Stand.
        assert row["Seriennummer"] == ""
        assert row["Wandlerfaktor"] == ""
        assert row["Zählerstand_Beginn"] == ""
        assert row["Zählerstand_Ende"] == ""


def test_all_dimensions_have_csv_label() -> None:
    # Wächter: jede ReportDimension braucht ein CSV-Label, sonst 500 beim Export.
    from meters.models import ReportDimension
    from meters.services.report_export import DIMENSION_LABELS

    assert set(DIMENSION_LABELS) == set(ReportDimension)


def test_historical_values_before_installed_at_appear(admin_client: TestClient) -> None:
    # Regression: rückdatiert erfasste/importierte Historien (reading_at VOR dem
    # bei der Anlage gesetzten installed_at) müssen in der Auswertung erscheinen.
    a = _create_mp(admin_client, name="Nachtrag", serial="W-H", initial={})
    reg = _registers(a)["water"]  # installed_at = 2024-01-01 (siehe _create_mp)
    _add(admin_client, reg, "100", "2023-01-15T12:00:00Z")
    _add(admin_client, reg, "160", "2023-07-15T12:00:00Z")
    _add(admin_client, reg, "200", "2024-01-15T12:00:00Z")

    body = _agg(admin_client, dimension="measuring_point", granularity="total")
    row = next(r for r in body["rows"] if r["group_label"] == "Nachtrag")
    assert float(row["consumption"]) == 100.0  # 200 - 100, inkl. 2023er-Historie

    year = _agg(admin_client, dimension="measuring_point", granularity="year")
    by_year = {
        r["period_end"]: float(r["consumption"])
        for r in year["rows"]
        if r["group_label"] == "Nachtrag"
    }
    assert "2023-12-31" in by_year  # Historie vor installed_at sichtbar


def test_total_clips_partial_range_to_month_sum(admin_client: TestClient) -> None:
    # Regression: der Gesamt-Modus zählte ein Intervall bisher ganz oder gar
    # nicht (period_end-Filter). Jetzt wird taggenau geclippt -> Gesamt ==
    # Summe der Monats-Buckets desselben Zeitraums.
    a = _create_mp(admin_client, name="Clip", serial="W-C", initial={})
    reg = _registers(a)["water"]
    _add(admin_client, reg, "10", "2024-01-15T12:00:00Z")
    _add(admin_client, reg, "31", "2024-02-15T12:00:00Z")
    _add(admin_client, reg, "60", "2024-04-10T12:00:00Z")

    params = {"from_at": "2024-02-01", "to_at": "2024-02-29"}
    total = _agg(admin_client, dimension="measuring_point", granularity="total", **params)
    total_val = float(next(r for r in total["rows"] if r["group_label"] == "Clip")["consumption"])

    month = _agg(admin_client, dimension="measuring_point", granularity="month", **params)
    month_sum = sum(float(r["consumption"]) for r in month["rows"] if r["group_label"] == "Clip")
    assert abs(total_val - month_sum) < 1e-9
    # Plausibilität: Februar-Anteil = 15 Tage des 31-Tage-Intervalls (01-15..02-15)
    # + 14 Tage des 55-Tage-Intervalls (02-15..04-10) — deutlich unter 50.
    assert 0 < total_val < 50


def test_measuring_point_id_filters_aggregate_and_csv(admin_client: TestClient) -> None:
    a = _create_mp(admin_client, name="Filter-A", serial="SN-FA")
    b = _create_mp(admin_client, name="Filter-B", serial="SN-FB")
    c = _create_mp(admin_client, name="Filter-C", serial="SN-FC")
    for mp, v in ((a, "10"), (b, "20"), (c, "30")):
        reg = _registers(mp)["water"]
        _add(admin_client, reg, "0", "2024-01-01T00:00:00Z")
        _add(admin_client, reg, v, "2024-02-01T00:00:00Z")

    data = _agg(
        admin_client,
        dimension="measuring_point",
        granularity="total",
        measuring_point_id=[a["id"], c["id"]],
    )
    labels = sorted(r["group_label"] for r in data["rows"])
    assert labels == ["Filter-A", "Filter-C"]

    # Der Filter greift unabhaengig von der Dimension: Summe nur ueber A + C.
    by_type = _agg(
        admin_client,
        dimension="meter_type",
        granularity="total",
        measuring_point_id=[a["id"], c["id"]],
    )
    assert [Decimal(r["consumption"]) for r in by_type["rows"]] == [Decimal("40")]

    csv_resp = admin_client.get(
        "/api/v1/reports/aggregate.csv",
        params={
            "dimension": "measuring_point",
            "granularity": "total",
            "measuring_point_id": [b["id"]],
        },
    )
    assert csv_resp.status_code == 200
    assert "Filter-B" in csv_resp.text
    assert "Filter-A" not in csv_resp.text


_XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _xlsx_sheet(client: TestClient, **params: Any) -> Worksheet:
    resp = client.get("/api/v1/reports/aggregate.xlsx", params=params)
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"] == _XLSX_MEDIA_TYPE
    assert resp.headers["content-disposition"] == 'attachment; filename="auswertung.xlsx"'
    sheet = load_workbook(io.BytesIO(resp.content)).active
    assert sheet is not None
    return sheet


def _xlsx_row(sheet: Worksheet, row: int) -> dict[str, Cell | MergedCell]:
    headers = [str(c.value) for c in sheet[1]]
    return dict(zip(headers, sheet[row], strict=True))


def test_xlsx_export_keeps_long_numeric_serial_as_text(admin_client: TestClient) -> None:
    # Regression: Excel liest eine 16-stellige Seriennummer aus der CSV als Zahl
    # und nullt die letzte Stelle (15 signifikante Stellen). Im XLSX ist sie Text.
    serial = "1038110015568395"
    a = _create_mp(admin_client, name="Halle Nord", serial=serial)
    _add(admin_client, _registers(a)["water"], "42", "2024-06-15T12:00:00Z")

    sheet = _xlsx_sheet(admin_client, dimension="measuring_point", granularity="total")

    cell = _xlsx_row(sheet, 2)["Seriennummer"]
    assert cell.value == serial
    assert cell.data_type == "s"
    assert cell.number_format == "@"


def test_xlsx_export_has_csv_columns_with_typed_values(admin_client: TestClient) -> None:
    # Anfangsstand am Einbautag (01.01.) und ein Stand am Periodenende: beide
    # Grenzen liegen auf echten Staenden, nichts wird interpoliert.
    a = _create_mp(admin_client, name="Halle Nord", serial="W-N", initial={"water": "10.5"})
    _add(admin_client, _registers(a)["water"], "20.75", "2024-05-31T12:00:00Z")

    sheet = _xlsx_sheet(
        admin_client,
        dimension="measuring_point",
        granularity="total",
        from_at="2024-01-01",
        to_at="2024-05-31",
    )

    assert ";".join(str(c.value) for c in sheet[1]) == _CSV_HEADER
    row = _xlsx_row(sheet, 2)
    assert row["Dimension"].value == "Messstelle"
    assert row["Gruppe"].value == "Halle Nord"
    assert row["Gruppen_ID"].value == str(a["id"])
    assert row["Zählerart"].value == "Wasser"
    assert row["Richtung"].value == "Bezug"
    assert row["Einheit"].value == "m³"
    # Datum und Zahlen als echte Excel-Werte, nicht als Text.
    assert row["Periode_von"].value == datetime(2024, 1, 1)
    assert row["Periode_bis"].value == datetime(2024, 5, 31)
    assert row["Periode_von"].number_format == "DD.MM.YYYY"
    assert row["Zählerstand_Beginn"].value == 10.5
    assert row["Zählerstand_Ende"].value == 20.75
    assert row["Verbrauch"].value == 10.25
    assert row["Wandlerfaktor"].value is None


def test_xlsx_export_matches_csv_export(admin_client: TestClient) -> None:
    a = _create_mp(admin_client, name="A", serial="SN-A", kostenstelle=10001)
    b = _create_mp(admin_client, name="B", serial="SN-B", kostenstelle=20002)
    _add(admin_client, _registers(a)["water"], "100", "2024-06-15T12:00:00Z")
    _add(admin_client, _registers(b)["water"], "30", "2024-06-15T12:00:00Z")
    params = {"dimension": "kostenstelle", "granularity": "month"}

    csv_rows = _csv_rows(admin_client, **params)
    sheet = _xlsx_sheet(admin_client, **params)

    assert sheet.max_row == len(csv_rows) + 1
    for index, csv_row in enumerate(csv_rows, start=2):
        xlsx_row = _xlsx_row(sheet, index)
        assert xlsx_row["Gruppe"].value == csv_row["Gruppe"]
        assert xlsx_row["Gruppen_ID"].value == csv_row["Gruppen_ID"]
        # Excel speichert Zahlen als Gleitkomma (15 signifikante Stellen).
        assert xlsx_row["Verbrauch"].value == pytest.approx(float(_de(csv_row["Verbrauch"])))


def test_xlsx_export_stores_formula_like_text_as_text(admin_client: TestClient) -> None:
    # Ein Name wie "=1+1" darf in Excel keine Formel werden.
    a = _create_mp(admin_client, name="=1+1", serial="=2+2")
    _add(admin_client, _registers(a)["water"], "42", "2024-06-15T12:00:00Z")

    sheet = _xlsx_sheet(admin_client, dimension="measuring_point", granularity="total")

    row = _xlsx_row(sheet, 2)
    assert row["Gruppe"].value == "=1+1"
    assert row["Gruppe"].data_type == "s"
    assert row["Seriennummer"].value == "=2+2"
    assert row["Seriennummer"].data_type == "s"


def test_xlsx_export_invalid_dimension_422(admin_client: TestClient) -> None:
    resp = admin_client.get(
        "/api/v1/reports/aggregate.xlsx", params={"dimension": "nonsense", "granularity": "total"}
    )
    assert resp.status_code == 422


@pytest.mark.parametrize("granularity", ["day", "week", "month", "year"])
def test_partial_range_buckets_add_up_to_total(admin_client: TestClient, granularity: str) -> None:
    mp = _create_mp(admin_client, name="Teil", serial="W-T", initial={})
    reg = _registers(mp)["water"]
    _add(admin_client, reg, "0", "2024-01-31T12:00:00Z")
    _add(admin_client, reg, "60", "2024-03-31T12:00:00Z")
    created = admin_client.post(
        "/api/v1/virtual-measuring-points",
        json={
            "name": "Teil verrechnet",
            "type": "water",
            "components": [{"measuring_point_id": mp["id"], "direction": "bezug", "sign": 1}],
        },
    )
    assert created.status_code == 201, created.text

    params = {"from_at": "2024-02-10", "to_at": "2024-02-20", "dimension": "measuring_point"}
    rows = _agg(admin_client, granularity=granularity, **params)["rows"]

    for label in ("Teil", "Teil verrechnet"):
        own = [r for r in rows if r["group_label"] == label]
        assert sum(Decimal(r["consumption"]) for r in own) == pytest.approx(Decimal("11"))
        assert own[0]["period_start"] == "2024-02-10"
        assert own[-1]["period_end"] == "2024-02-20"


def test_partial_month_csv_meter_readings_match_consumption(admin_client: TestClient) -> None:
    mp = _create_mp(admin_client, name="Teil", serial="W-T", initial={})
    reg = _registers(mp)["water"]
    _add(admin_client, reg, "0", "2024-01-31T12:00:00Z")
    _add(admin_client, reg, "60", "2024-03-31T12:00:00Z")

    (row,) = _csv_rows(
        admin_client,
        dimension="measuring_point",
        granularity="month",
        from_at="2024-02-10",
        to_at="2024-02-20",
    )

    assert (row["Periode_von"], row["Periode_bis"]) == ("10.02.2024", "20.02.2024")
    assert _de(row["Zählerstand_Ende"]) - _de(row["Zählerstand_Beginn"]) == _de(row["Verbrauch"])
