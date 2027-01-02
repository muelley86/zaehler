"""Grenzen für Datum und Zählerstand: Tippfehler werden abgelehnt, nie ein Serverfehler."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

B = "/api/v1"


def _water(client: TestClient, **extra: Any) -> dict[str, Any]:
    resp = client.post(
        f"{B}/measuring-points",
        json={
            "name": "Grenzen",
            "type": "water",
            "serial_number": "G",
            "installed_at": "2024-01-01",
            "initial_values": {"water": "0"},
            **extra,
        },
    )
    assert resp.status_code == 201, resp.text
    result: dict[str, Any] = resp.json()
    return result


def _register(mp: dict[str, Any]) -> int:
    register_id: int = mp["physical_meters"][0]["registers"][0]["id"]
    return register_id


@pytest.mark.parametrize(
    "reading_at",
    [
        "0026-05-01T12:00:00Z",
        "0001-01-01T00:00:00Z",
        "0001-01-01T00:00:00+05:00",
        "9999-12-31T23:59:59Z",
        "2099-01-01T00:00:00Z",
    ],
)
def test_unmoeglicher_zeitpunkt_ergibt_422(admin_client: TestClient, reading_at: str) -> None:
    register_id = _register(_water(admin_client))
    resp = admin_client.post(
        f"{B}/readings", json={"register_id": register_id, "value": "1", "reading_at": reading_at}
    )
    assert resp.status_code == 422, resp.text


@pytest.mark.parametrize("value", ["1e400", "1000000000000"])
def test_unmoeglich_grosser_stand_ergibt_422(admin_client: TestClient, value: str) -> None:
    register_id = _register(_water(admin_client))
    resp = admin_client.post(
        f"{B}/readings",
        json={"register_id": register_id, "value": value, "reading_at": "2024-05-01T12:00:00Z"},
    )
    assert resp.status_code == 422, resp.text


@pytest.mark.parametrize(
    "path",
    [
        "/dashboard?granularity=month",
        "/reports/aggregate?dimension=owner&granularity=month",
        "/reports/aggregate.csv?dimension=owner&granularity=month",
        "/reports/aggregate.xlsx?dimension=owner&granularity=month",
        "/measuring-points/{mp}/consumption?granularity=month",
    ],
)
@pytest.mark.parametrize(
    ("from_at", "to_at"), [("0202-01-01", "2026-12-31"), ("2026-01-01", "9999-12-31")]
)
def test_zeitraum_ausserhalb_der_grenzen_ergibt_422(
    admin_client: TestClient, path: str, from_at: str, to_at: str
) -> None:
    mp = _water(admin_client)
    url = f"{B}{path.format(mp=mp['id'])}&from_at={from_at}&to_at={to_at}"
    assert admin_client.get(url).status_code == 422


def _tomorrow() -> str:
    return (date.today() + timedelta(days=2)).isoformat()


@pytest.mark.parametrize("installed_at", ["0026-01-01", _tomorrow()])
def test_einbau_ausserhalb_der_grenzen_ergibt_422(
    admin_client: TestClient, installed_at: str
) -> None:
    resp = admin_client.post(
        f"{B}/measuring-points",
        json={
            "name": "X",
            "type": "water",
            "serial_number": "X",
            "installed_at": installed_at,
        },
    )
    assert resp.status_code == 422, resp.text


@pytest.mark.parametrize("field", ["removed_at", "installed_at"])
def test_zaehlertausch_in_der_zukunft_ergibt_422(admin_client: TestClient, field: str) -> None:
    mp = _water(admin_client)
    body = {
        "final_readings": {"water": "5"},
        "removed_at": "2024-06-30",
        "new_serial_number": "N",
        "installed_at": "2024-06-30",
        field: _tomorrow(),
    }
    resp = admin_client.post(f"{B}/measuring-points/{mp['id']}/replace-meter", json=body)
    assert resp.status_code == 422, resp.text


def test_marktlokation_wird_auch_beim_bearbeiten_geprueft(admin_client: TestClient) -> None:
    mp = _water(admin_client, type="electricity", initial_values={})
    url = f"{B}/measuring-points/{mp['id']}"
    assert admin_client.patch(url, json={"market_location": "abc"}).status_code == 422
    assert admin_client.patch(url, json={"market_location": "12345678901"}).status_code == 200


def test_plausibilitaetswarnung_nennt_die_ortszeit(admin_client: TestClient) -> None:
    register_id = _register(_water(admin_client))
    for reading_at, value, status in (
        ("2026-06-30T22:30:00Z", "100", 201),  # 01.07. 00:30 Ortszeit
        ("2026-08-01T10:00:00Z", "50", 400),
    ):
        resp = admin_client.post(
            f"{B}/readings",
            json={"register_id": register_id, "value": value, "reading_at": reading_at},
        )
        assert resp.status_code == status, resp.text
    assert "01.07.2026 00:30" in resp.json()["detail"]


def test_unmoeglich_grosser_stand_beim_anlegen_und_tauschen_ergibt_422(
    admin_client: TestClient,
) -> None:
    created = admin_client.post(
        f"{B}/measuring-points",
        json={
            "name": "Z",
            "type": "water",
            "serial_number": "Z",
            "installed_at": "2024-01-01",
            "initial_values": {"water": "1e400"},
        },
    )
    assert created.status_code == 422, created.text
    mp = _water(admin_client)
    for field in ("final_readings", "initial_readings"):
        body: dict[str, Any] = {
            "final_readings": {"water": "5"},
            "initial_readings": {"water": "0"},
            "removed_at": "2024-06-30",
            "new_serial_number": "N",
            "installed_at": "2024-06-30",
        }
        body[field] = {"water": "1e20"}
        resp = admin_client.post(f"{B}/measuring-points/{mp['id']}/replace-meter", json=body)
        assert resp.status_code == 422, resp.text


def test_zaehlertausch_ohne_aktives_heizungsregister(admin_client: TestClient) -> None:
    mp = _water(
        admin_client,
        type="heating",
        heating_source="gas",
        initial_values={},
        registers=[{"label": "Heizung", "unit": "kWh", "accepts_deliveries": False}],
    )
    admin_client.patch(f"{B}/registers/{_register(mp)}", json={"is_active": False})
    resp = admin_client.post(
        f"{B}/measuring-points/{mp['id']}/replace-meter",
        json={
            "final_readings": {},
            "removed_at": "2024-06-30",
            "new_serial_number": "N",
            "installed_at": "2024-06-30",
        },
    )
    assert resp.status_code == 200, resp.text
