"""PATCH mit ``note: null`` leert die Notiz; ein fehlendes Feld lässt sie stehen."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient

B = "/api/v1"


def _post(client: TestClient, pfad: str, body: dict[str, Any]) -> Any:
    resp = client.post(f"{B}{pfad}", json=body)
    assert resp.status_code == 201, resp.text
    return resp.json()


def _mp(client: TestClient, **extra: Any) -> Any:
    body = {
        "name": "MP",
        "type": "electricity",
        "serial_number": "A1",
        "installed_at": "2024-01-01",
        "initial_values": {"1.8.0": "0"},
        **extra,
    }
    return _post(client, "/measuring-points", body)


def _register_id(mp: Any) -> int:
    return int(mp["physical_meters"][0]["registers"][0]["id"])


def _reading(c: TestClient) -> Any:
    return _post(
        c,
        "/readings",
        {
            "register_id": _register_id(_mp(c)),
            "value": "5",
            "reading_at": "2024-02-01T12:00:00Z",
            "note": "n",
        },
    )


def _delivery(c: TestClient) -> Any:
    mp = _mp(
        c,
        type="heating",
        heating_source="oil",
        initial_values={},
        registers=[{"label": "Tank", "unit": "L", "accepts_deliveries": True}],
    )
    return _post(
        c,
        f"/registers/{_register_id(mp)}/deliveries",
        {"delivery_at": "2024-02-01T10:00:00Z", "amount": "1", "note": "n"},
    )


def _virtual(c: TestClient) -> Any:
    komponente = {"measuring_point_id": _mp(c)["id"], "direction": "bezug", "sign": 1}
    return _post(
        c,
        "/virtual-measuring-points",
        {"name": "V", "note": "n", "type": "electricity", "components": [komponente]},
    )


ANLEGEN: dict[str, Callable[[TestClient], Any]] = {
    "readings": _reading,
    "deliveries": _delivery,
    "virtual-measuring-points": _virtual,
    "locations": lambda c: _post(c, "/locations", {"name": "L", "note": "n"}),
    "main-locations": lambda c: _post(c, "/main-locations", {"name": "L", "note": "n"}),
    "owners": lambda c: _post(c, "/owners", {"name": "O", "note": "n"}),
    "suppliers": lambda c: _post(c, "/suppliers", {"name": "S", "note": "n"}),
    "mieters": lambda c: _post(c, "/mieters", {"last_name": "M", "note": "n"}),
}


@pytest.mark.parametrize("ressource", ANLEGEN)
def test_note_null_leert_und_fehlendes_feld_behaelt(
    admin_client: TestClient, ressource: str
) -> None:
    obj = ANLEGEN[ressource](admin_client)
    url = f"{B}/{ressource}/{obj['id']}"

    unveraendert = admin_client.patch(url, json={})
    assert unveraendert.status_code == 200, unveraendert.text
    assert unveraendert.json()["note"] == "n"

    geleert = admin_client.patch(url, json={"note": None})
    assert geleert.status_code == 200, geleert.text
    assert geleert.json()["note"] is None
