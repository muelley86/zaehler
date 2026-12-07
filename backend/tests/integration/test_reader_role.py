"""Rolle ``reader``: Lesesicht auf alle Messstellen ohne Zuweisung."""

from __future__ import annotations

from typing import Any, cast

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from meters.models import User, UserMeasuringPointAccess


def _grant(db: Session, *, user: User, mp_id: int, granted_by: User) -> None:
    db.add(
        UserMeasuringPointAccess(
            user_id=user.id,
            measuring_point_id=mp_id,
            granted_by_user_id=granted_by.id,
        )
    )
    db.commit()


def _create_water_mp(client: TestClient, *, name: str, serial: str) -> dict[str, Any]:
    payload = {
        "name": name,
        "type": "water",
        "is_bidirectional": False,
        "has_dual_tariff": False,
        "serial_number": serial,
        "installed_at": "2024-01-01",
        "initial_values": {"water": "0.0"},
    }
    resp = client.post("/api/v1/measuring-points", json=payload)
    assert resp.status_code == 201, resp.text
    return cast(dict[str, Any], resp.json())


def _add_reading(client: TestClient, mp: dict[str, Any], value: str, at: str) -> int:
    register_id = mp["physical_meters"][0]["registers"][0]["id"]
    resp = client.post(
        "/api/v1/readings",
        json={"register_id": register_id, "value": value, "reading_at": at},
    )
    assert resp.status_code == 201, resp.text
    return cast(int, resp.json()["id"])


@pytest.fixture
def two_mps(admin_client: TestClient) -> tuple[dict[str, Any], dict[str, Any]]:
    a = _create_water_mp(admin_client, name="A", serial="SN-A")
    b = _create_water_mp(admin_client, name="B", serial="SN-B")
    _add_reading(admin_client, a, "10", "2025-01-15T12:00:00")
    _add_reading(admin_client, b, "20", "2025-01-15T12:00:00")
    return a, b


def test_reader_sees_all_mps_without_grants(
    admin_client: TestClient,
    reader_client: TestClient,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    del admin_client
    resp = reader_client.get("/api/v1/measuring-points")
    assert resp.status_code == 200
    ids = {m["id"] for m in resp.json()}
    assert {two_mps[0]["id"], two_mps[1]["id"]} <= ids


def test_reader_ignores_leftover_grants(
    db: Session,
    admin_user: User,
    reader_user: User,
    admin_client: TestClient,
    reader_client: TestClient,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    del admin_client
    a, b = two_mps
    _grant(db, user=reader_user, mp_id=a["id"], granted_by=admin_user)
    resp = reader_client.get("/api/v1/measuring-points")
    assert resp.status_code == 200
    ids = {m["id"] for m in resp.json()}
    assert {a["id"], b["id"]} <= ids


def test_reader_gets_mp_detail_state_and_consumption(
    admin_client: TestClient,
    reader_client: TestClient,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    del admin_client
    mp_id = two_mps[1]["id"]
    for suffix in ("", "/state", "/consumption"):
        resp = reader_client.get(f"/api/v1/measuring-points/{mp_id}{suffix}")
        assert resp.status_code == 200, (suffix, resp.text)


def test_reader_lists_all_readings_and_deliveries(
    admin_client: TestClient,
    reader_client: TestClient,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    del two_mps
    expected = len(admin_client.get("/api/v1/readings").json())
    resp = reader_client.get("/api/v1/readings")
    assert resp.status_code == 200
    assert len(resp.json()) == expected
    assert reader_client.get("/api/v1/deliveries").status_code == 200


def test_reader_export_csv_contains_all_readings(
    admin_client: TestClient,
    reader_client: TestClient,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    del two_mps
    admin_resp = admin_client.get("/api/v1/export/readings.csv")
    reader_resp = reader_client.get("/api/v1/export/readings.csv")
    assert reader_resp.status_code == 200
    assert len(reader_resp.text.splitlines()) == len(admin_resp.text.splitlines())
    assert len(reader_resp.text.splitlines()) > 2


def test_reader_report_is_not_partial(
    reader_client: TestClient,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    del two_mps
    params = {"dimension": "kostenstelle", "granularity": "total"}
    resp = reader_client.get("/api/v1/reports/aggregate", params=params)
    assert resp.status_code == 200, resp.text
    assert resp.json()["partial"] is False
    assert reader_client.get("/api/v1/reports/aggregate.csv", params=params).status_code == 200


def test_reader_dashboard_is_not_partial(
    reader_client: TestClient,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    del two_mps
    resp = reader_client.get("/api/v1/dashboard", params={"granularity": "month"})
    assert resp.status_code == 200, resp.text
    assert resp.json()["partial"] is False


def test_reader_sees_virtual_measuring_points(
    admin_client: TestClient,
    reader_client: TestClient,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    a, b = two_mps
    resp = admin_client.post(
        "/api/v1/virtual-measuring-points",
        json={
            "name": "A plus B",
            "type": "water",
            "components": [
                {"measuring_point_id": a["id"], "direction": "bezug", "sign": 1},
                {"measuring_point_id": b["id"], "direction": "bezug", "sign": 1},
            ],
        },
    )
    assert resp.status_code == 201, resp.text
    vmp_id = resp.json()["id"]
    listing = reader_client.get("/api/v1/virtual-measuring-points")
    assert listing.status_code == 200
    assert vmp_id in {v["id"] for v in listing.json()}


def test_reader_cannot_use_admin_exports(reader_client: TestClient) -> None:
    assert reader_client.get("/api/v1/export/dump.json").status_code == 403
    assert reader_client.get("/api/v1/export/backup.zip").status_code == 403


def test_mp_users_lists_reader_as_role_access(
    admin_client: TestClient,
    reader_user: User,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    resp = admin_client.get(f"/api/v1/measuring-points/{two_mps[0]['id']}/users")
    assert resp.status_code == 200
    by_name = {u["username"]: u for u in resp.json()}
    assert by_name[reader_user.username]["source"] == by_name["admin"]["source"]
    assert by_name[reader_user.username]["source"] != "grant"
