"""„Wechseln" darf keine Periode erzeugen, die eine bestehende überlappt."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

B = "/api/v1"

FAELLE = [
    ("owner", {"name": "X"}),
    ("supplier", {"name": "X"}),
    ("mieter", {"last_name": "X"}),
]


def _anlegen(client: TestClient, art: str, felder: dict[str, str]) -> tuple[int, list[int]]:
    mp = client.post(
        f"{B}/measuring-points",
        json={
            "name": art,
            "type": "electricity",
            "serial_number": "A1",
            "installed_at": "2024-01-01",
            "initial_values": {"1.8.0": "0"},
        },
    )
    assert mp.status_code == 201, mp.text
    ids = []
    for nr in ("1", "2"):
        resp = client.post(f"{B}/{art}s", json={k: v + nr for k, v in felder.items()})
        assert resp.status_code == 201, resp.text
        ids.append(resp.json()["id"])
    return mp.json()["id"], ids


def _verlauf(client: TestClient, mp_id: int, art: str) -> list[dict[str, Any]]:
    rows = client.get(f"{B}/measuring-points/{mp_id}/{art}s").json()
    return sorted(rows, key=lambda r: r["valid_from"])


@pytest.mark.parametrize(("art", "felder"), FAELLE)
def test_wechsel_in_geschlossene_periode_wird_abgelehnt(
    admin_client: TestClient, art: str, felder: dict[str, str]
) -> None:
    mp_id, (erster, zweiter) = _anlegen(admin_client, art, felder)
    resp = admin_client.post(
        f"{B}/measuring-points/{mp_id}/{art}s",
        json={f"{art}_id": erster, "valid_from": "2024-01-01", "valid_to": "2025-01-01"},
    )
    assert resp.status_code == 201, resp.text

    resp = admin_client.post(
        f"{B}/measuring-points/{mp_id}/change-{art}",
        json={f"{art}_id": zweiter, "valid_from": "2024-06-01"},
    )
    assert resp.status_code == 422, resp.text
    assert len(_verlauf(admin_client, mp_id, art)) == 1


@pytest.mark.parametrize(("art", "felder"), FAELLE)
def test_wechsel_schliesst_die_offene_periode(
    admin_client: TestClient, art: str, felder: dict[str, str]
) -> None:
    mp_id, (erster, zweiter) = _anlegen(admin_client, art, felder)
    for ziel, ab in ((erster, "2024-01-01"), (zweiter, "2024-06-01")):
        resp = admin_client.post(
            f"{B}/measuring-points/{mp_id}/change-{art}",
            json={f"{art}_id": ziel, "valid_from": ab},
        )
        assert resp.status_code in (200, 201), resp.text
    assert [(r["valid_from"], r["valid_to"]) for r in _verlauf(admin_client, mp_id, art)] == [
        ("2024-01-01", "2024-06-01"),
        ("2024-06-01", None),
    ]
