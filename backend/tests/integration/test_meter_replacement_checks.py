"""Zählertausch: Plausibilität von Endstand und Datum, Übernahme der Register."""

from __future__ import annotations

from typing import Any, cast

from fastapi.testclient import TestClient
from httpx import Response

B = "/api/v1"


def _strom(client: TestClient) -> dict[str, Any]:
    resp = client.post(
        f"{B}/measuring-points",
        json={
            "name": "Tausch",
            "type": "electricity",
            "serial_number": "ALT",
            "installed_at": "2024-01-01",
            "initial_values": {"1.8.0": "100"},
        },
    )
    assert resp.status_code == 201, resp.text
    return cast(dict[str, Any], resp.json())


def _stand(client: TestClient, mp: dict[str, Any], value: str, at: str) -> None:
    register_id = mp["physical_meters"][0]["registers"][0]["id"]
    resp = client.post(
        f"{B}/readings", json={"register_id": register_id, "value": value, "reading_at": at}
    )
    assert resp.status_code == 201, resp.text


def _tausch(client: TestClient, mp: dict[str, Any], **extra: Any) -> Response:
    body = {
        "final_readings": {"1.8.0": "900"},
        "removed_at": "2024-03-01",
        "new_serial_number": "NEU",
        "installed_at": "2024-03-01",
        "initial_readings": {"1.8.0": "0"},
        **extra,
    }
    resp: Response = client.post(f"{B}/measuring-points/{mp['id']}/replace-meter", json=body)
    return resp


def _aktive_seriennummer(client: TestClient, mp: dict[str, Any]) -> str:
    meters = client.get(f"{B}/measuring-points/{mp['id']}").json()["physical_meters"]
    return cast(str, next(m for m in meters if m["removed_at"] is None)["serial_number"])


def test_endstand_unter_letztem_stand_warnt_und_ist_bestaetigbar(admin_client: TestClient) -> None:
    mp = _strom(admin_client)
    _stand(admin_client, mp, "1000", "2024-02-01T12:00:00Z")

    resp = _tausch(admin_client, mp)
    assert resp.status_code == 400, resp.text
    assert resp.json()["acknowledge_field"] == "acknowledge_warnings"
    assert "1000" in resp.json()["detail"]
    assert _aktive_seriennummer(admin_client, mp) == "ALT"

    assert _tausch(admin_client, mp, acknowledge_warnings=True).status_code == 200
    assert _aktive_seriennummer(admin_client, mp) == "NEU"


def test_erfassung_nach_dem_ausbau_warnt(admin_client: TestClient) -> None:
    mp = _strom(admin_client)
    _stand(admin_client, mp, "1000", "2024-04-01T12:00:00Z")

    resp = _tausch(admin_client, mp)
    assert resp.status_code == 400, resp.text
    assert resp.json()["acknowledge_field"] == "acknowledge_warnings"
    assert "nach dem Ausbau" in resp.json()["detail"]


def test_ausbau_vor_einbau_wird_auch_mit_bestaetigung_abgelehnt(admin_client: TestClient) -> None:
    mp = _strom(admin_client)
    resp = _tausch(
        admin_client,
        mp,
        removed_at="2023-12-31",
        installed_at="2024-01-05",
        acknowledge_warnings=True,
    )
    assert resp.status_code == 400, resp.text
    assert "acknowledge_field" not in resp.json()
    assert _aktive_seriennummer(admin_client, mp) == "ALT"


def test_tausch_uebernimmt_nur_aktive_register_samt_maximalwert(admin_client: TestClient) -> None:
    resp = admin_client.post(
        f"{B}/measuring-points",
        json={
            "name": "Heizung",
            "type": "heating",
            "heating_source": "oil",
            "serial_number": "ALT",
            "installed_at": "2024-01-01",
            "registers": [
                {"label": "Tank", "unit": "L", "accepts_deliveries": True},
                {"label": "Stillgelegt", "unit": "kWh"},
                {"label": "Stunden", "unit": "h", "max_value": "9999"},
            ],
        },
    )
    assert resp.status_code == 201, resp.text
    mp = resp.json()
    stillgelegt = mp["physical_meters"][0]["registers"][1]["id"]
    aus = admin_client.patch(f"{B}/registers/{stillgelegt}", json={"is_active": False})
    assert aus.status_code == 200, aus.text

    resp = _tausch(
        admin_client,
        mp,
        final_readings={"heat.0": "500", "heat.2": "10"},
        initial_readings={"heat.0": "500", "heat.2": "0"},
    )
    assert resp.status_code == 200, resp.text
    neu = next(m for m in resp.json()["physical_meters"] if m["serial_number"] == "NEU")
    assert [(r["label"], r["max_value"]) for r in neu["registers"]] == [
        ("Tank", "99999.9"),
        ("Stunden", "9999"),
    ]


def test_alten_zaehler_wieder_aktivieren_ergibt_409(admin_client: TestClient) -> None:
    mp = _strom(admin_client)
    assert _tausch(admin_client, mp).status_code == 200
    alt = mp["physical_meters"][0]["id"]
    resp = admin_client.patch(f"{B}/physical-meters/{alt}", json={"clear_removed_at": True})
    assert resp.status_code == 409, resp.text
    assert "aktiven Zähler" in resp.json()["detail"]


def test_erfassung_zum_selben_zeitpunkt_wird_benannt(admin_client: TestClient) -> None:
    """Der Endstand liegt um 23:59 Ortszeit; dort ist schon ein Stand erfasst."""
    mp = _strom(admin_client)
    _stand(admin_client, mp, "900", "2024-03-01T22:59:00Z")
    resp = _tausch(admin_client, mp)
    assert resp.status_code == 409, resp.text
    assert "paralleler Tausch" not in resp.json()["detail"]
    assert "23:59" in resp.json()["detail"]


def test_negativer_endstand_wird_abgelehnt(admin_client: TestClient) -> None:
    mp = _strom(admin_client)
    resp = _tausch(admin_client, mp, final_readings={"1.8.0": "-1"}, acknowledge_warnings=True)
    assert resp.status_code == 400, resp.text
    assert "negativ" in resp.json()["detail"]


def test_stand_vom_ausbautag_gilt_nicht_als_spaetere_erfassung(admin_client: TestClient) -> None:
    """Monatswerte liegen auf 23:59:59, der Endstand auf 23:59:00 desselben Tages."""
    mp = _strom(admin_client)
    _stand(admin_client, mp, "800", "2024-03-01T22:59:59Z")
    resp = _tausch(admin_client, mp)
    assert resp.status_code == 400, resp.text
    assert "nach dem Ausbau" not in resp.json()["detail"]
    assert "800" in resp.json()["detail"]


def test_anfangsstand_fuer_unbekanntes_register_wird_abgelehnt(admin_client: TestClient) -> None:
    """Nach dem Umschalten auf Doppeltarif hat der neue Zähler 1.8.1 und 1.8.2 statt 1.8.0."""
    mp = _strom(admin_client)
    url = f"{B}/measuring-points/{mp['id']}"
    assert admin_client.patch(url, json={"has_dual_tariff": True}).status_code == 200
    body = {
        "final_readings": {"1.8.0": "5000"},
        "removed_at": "2026-06-30",
        "new_serial_number": "NEU",
        "installed_at": "2026-06-30",
    }

    rejected = admin_client.post(
        f"{url}/replace-meter", json={**body, "initial_readings": {"1.8.0": "1000"}}
    )
    assert rejected.status_code == 400, rejected.text
    assert "1.8.1" in rejected.json()["detail"]

    accepted = admin_client.post(
        f"{url}/replace-meter",
        json={**body, "initial_readings": {"1.8.1": "1000", "1.8.2": "500"}},
    )
    assert accepted.status_code == 200, accepted.text
