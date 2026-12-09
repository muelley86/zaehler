"""Rolle ``reader``: Lesesicht auf alle Messstellen ohne Zuweisung."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from meters.models import (
    AuditAction,
    AuditEntityType,
    AuditLog,
    User,
    UserMeasuringPointAccess,
    UserRole,
)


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
    assert reader_client.get("/api/v1/reports/aggregate.xlsx", params=params).status_code == 200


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


def test_mp_users_lists_reader_with_leftover_grant_once(
    db: Session,
    admin_user: User,
    admin_client: TestClient,
    reader_user: User,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    _grant(db, user=reader_user, mp_id=two_mps[0]["id"], granted_by=admin_user)

    resp = admin_client.get(f"/api/v1/measuring-points/{two_mps[0]['id']}/users")

    assert resp.status_code == 200
    entries = [u for u in resp.json() if u["username"] == reader_user.username]
    assert len(entries) == 1
    assert entries[0]["source"] != "grant"


FORBIDDEN_DETAIL = "Diese Aktion erfordert die Berechtigung zum Erfassen."


class _Ids:
    """Echte Objekte, gegen die die Schreib-Aufrufe des Readers laufen."""

    def __init__(self, mp_id: int, register_id: int, reading_id: int, token: str) -> None:
        self.mp_id = mp_id
        self.register_id = register_id
        self.reading_id = reading_id
        self.token = token


@pytest.fixture
def ids(admin_client: TestClient) -> _Ids:
    mp = _create_water_mp(admin_client, name="W", serial="SN-W")
    reading_id = _add_reading(admin_client, mp, "10", "2025-01-15T12:00:00")
    resp = admin_client.post("/api/v1/qr-tokens", json={"count": 1})
    assert resp.status_code == 201, resp.text
    return _Ids(
        mp_id=mp["id"],
        register_id=mp["physical_meters"][0]["registers"][0]["id"],
        reading_id=reading_id,
        token=resp.json()[0]["token"],
    )


_WriteCall = Callable[[TestClient, _Ids], Response]

WRITE_CALLS: dict[str, _WriteCall] = {
    "create_reading": lambda c, i: c.post(
        "/api/v1/readings",
        json={
            "register_id": i.register_id,
            "value": "11",
            "reading_at": "2025-02-15T12:00:00",
        },
    ),
    "update_reading": lambda c, i: c.patch(f"/api/v1/readings/{i.reading_id}", json={"value": "2"}),
    "delete_reading": lambda c, i: c.delete(f"/api/v1/readings/{i.reading_id}"),
    "bulk_delete_readings": lambda c, i: c.post(
        "/api/v1/readings/bulk-delete", json={"ids": [i.reading_id]}
    ),
    "add_reading_photo": lambda c, i: c.post(
        f"/api/v1/readings/{i.reading_id}/photos",
        files={"photo": ("m.jpg", b"\xff\xd8\xff", "image/jpeg")},
    ),
    "delete_reading_photo": lambda c, i: c.delete(f"/api/v1/readings/{i.reading_id}/photos/1"),
    "create_delivery": lambda c, i: c.post(
        f"/api/v1/registers/{i.register_id}/deliveries",
        json={"delivery_at": "2025-02-01T12:00:00", "amount": "5"},
    ),
    "create_note": lambda c, i: c.post(
        f"/api/v1/measuring-points/{i.mp_id}/notes", json={"text": "Notiz"}
    ),
    "delete_note": lambda c, i: c.delete("/api/v1/measuring-point-notes/1"),
    "assign_qr_token": lambda c, i: c.post(
        f"/api/v1/qr-tokens/{i.token}/assign", json={"measuring_point_id": i.mp_id}
    ),
}


@pytest.mark.parametrize("call_name", sorted(WRITE_CALLS))
def test_reader_write_routes_return_403(
    call_name: str,
    admin_client: TestClient,
    reader_client: TestClient,
    ids: _Ids,
) -> None:
    readings_before = len(admin_client.get("/api/v1/readings").json())

    resp = WRITE_CALLS[call_name](reader_client, ids)

    assert resp.status_code == 403, resp.text
    assert resp.json()["detail"] == FORBIDDEN_DETAIL
    assert len(admin_client.get("/api/v1/readings").json()) == readings_before


def test_reader_with_qr_flag_still_cannot_assign(
    db: Session,
    reader_user: User,
    reader_client: TestClient,
    ids: _Ids,
) -> None:
    reader_user.can_assign_qr_tokens = True
    db.commit()

    resp = WRITE_CALLS["assign_qr_token"](reader_client, ids)

    assert resp.status_code == 403, resp.text
    assert resp.json()["detail"] == FORBIDDEN_DETAIL
    resolved = reader_client.get(f"/api/v1/qr-tokens/{ids.token}/resolve")
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["can_assign"] is False


def test_reader_with_billing_flag_can_use_billing(
    db: Session, reader_user: User, reader_client: TestClient
) -> None:
    reader_user.can_billing = True
    db.commit()

    assert reader_client.get("/api/v1/billing-circles").status_code == 200


def test_reader_can_change_own_password(reader_client: TestClient) -> None:
    resp = reader_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "reader-pass-12345", "new_password": "neues-passwort-1234"},
    )
    assert resp.status_code == 200, resp.text


def test_recorder_write_still_works(
    db: Session,
    admin_user: User,
    recorder_user: User,
    recorder_client: TestClient,
    ids: _Ids,
) -> None:
    _grant(db, user=recorder_user, mp_id=ids.mp_id, granted_by=admin_user)

    resp = WRITE_CALLS["create_reading"](recorder_client, ids)

    assert resp.status_code == 201, resp.text


def test_admin_creates_reader(admin_client: TestClient) -> None:
    resp = admin_client.post(
        "/api/v1/users",
        json={
            "username": "buchhaltung",
            "email": None,
            "role": "reader",
            "initial_password": "test-pass-1234",
        },
    )

    assert resp.status_code == 201, resp.text
    assert resp.json()["role"] == "reader"


def test_last_admin_cannot_be_demoted_to_reader(
    admin_client: TestClient,
    admin_user: User,
    db: Session,
) -> None:
    # Wie im bestehenden Test fuer recorder: der einzige aktive Admin ist der
    # Akteur selbst, die Self-Action-Sperre greift (409) vor dem Last-Admin-Schutz.
    resp = admin_client.patch(f"/api/v1/users/{admin_user.id}", json={"role": "reader"})

    assert resp.status_code == 409
    assert resp.json()["title"] == "Cannot perform action on own account"
    db.expire_all()
    refreshed = db.get(User, admin_user.id)
    assert refreshed is not None
    assert refreshed.role is UserRole.ADMIN


def test_role_change_to_reader_removes_grants(
    db: Session,
    admin_user: User,
    recorder_user: User,
    admin_client: TestClient,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    a, b = two_mps
    _grant(db, user=recorder_user, mp_id=a["id"], granted_by=admin_user)
    _grant(db, user=recorder_user, mp_id=b["id"], granted_by=admin_user)

    resp = admin_client.patch(f"/api/v1/users/{recorder_user.id}", json={"role": "reader"})

    assert resp.status_code == 200, resp.text
    db.expire_all()
    remaining = db.scalars(
        select(UserMeasuringPointAccess).where(UserMeasuringPointAccess.user_id == recorder_user.id)
    ).all()
    assert remaining == []
    entry = db.scalars(
        select(AuditLog)
        .where(AuditLog.entity_type == AuditEntityType.USER)
        .where(AuditLog.entity_id == recorder_user.id)
        .where(AuditLog.action == AuditAction.UPDATE)
        .order_by(AuditLog.id.desc())
    ).first()
    assert entry is not None
    assert entry.diff is not None
    assert entry.diff["role"] == {"from": "recorder", "to": "reader"}
    assert entry.diff["access_revoked"] == sorted([a["id"], b["id"]])


def test_role_change_to_reader_without_grants_has_no_access_revoked(
    db: Session,
    recorder_user: User,
    admin_client: TestClient,
) -> None:
    resp = admin_client.patch(f"/api/v1/users/{recorder_user.id}", json={"role": "reader"})

    assert resp.status_code == 200, resp.text
    db.expire_all()
    entry = db.scalars(
        select(AuditLog)
        .where(AuditLog.entity_type == AuditEntityType.USER)
        .where(AuditLog.entity_id == recorder_user.id)
        .where(AuditLog.action == AuditAction.UPDATE)
    ).one()
    assert entry.diff is not None
    assert "access_revoked" not in entry.diff
    assert "can_assign_qr_tokens" not in entry.diff


def test_get_user_access_for_reader_returns_all(
    admin_client: TestClient,
    reader_user: User,
    two_mps: tuple[dict[str, Any], dict[str, Any]],
) -> None:
    resp = admin_client.get(f"/api/v1/users/{reader_user.id}/measuring-points")

    assert resp.status_code == 200
    assert set(resp.json()["measuring_point_ids"]) == {two_mps[0]["id"], two_mps[1]["id"]}


def test_put_user_access_rejects_reader_target(
    admin_client: TestClient,
    reader_user: User,
) -> None:
    resp = admin_client.put(
        f"/api/v1/users/{reader_user.id}/measuring-points",
        json={"measuring_point_ids": []},
    )

    assert resp.status_code == 422


def _set_qr_flag(db: Session, user: User, value: bool) -> None:
    user.can_assign_qr_tokens = value
    db.add(user)
    db.commit()


def test_role_change_to_reader_clears_qr_flag_and_audits_it(
    db: Session,
    recorder_user: User,
    admin_client: TestClient,
) -> None:
    _set_qr_flag(db, recorder_user, True)

    resp = admin_client.patch(f"/api/v1/users/{recorder_user.id}", json={"role": "reader"})

    assert resp.status_code == 200, resp.text
    assert resp.json()["can_assign_qr_tokens"] is False
    db.expire_all()
    entry = db.scalars(
        select(AuditLog)
        .where(AuditLog.entity_type == AuditEntityType.USER)
        .where(AuditLog.entity_id == recorder_user.id)
        .where(AuditLog.action == AuditAction.UPDATE)
    ).one()
    assert entry.diff is not None
    assert entry.diff["can_assign_qr_tokens"] == {"from": True, "to": False}


def test_qr_flag_does_not_revive_after_round_trip(
    db: Session,
    recorder_user: User,
    admin_client: TestClient,
) -> None:
    _set_qr_flag(db, recorder_user, True)

    admin_client.patch(f"/api/v1/users/{recorder_user.id}", json={"role": "reader"})
    resp = admin_client.patch(f"/api/v1/users/{recorder_user.id}", json={"role": "recorder"})

    assert resp.status_code == 200, resp.text
    assert resp.json()["can_assign_qr_tokens"] is False


def test_role_change_to_reader_wins_over_qr_flag_in_same_patch(
    db: Session,
    recorder_user: User,
    admin_client: TestClient,
) -> None:
    _set_qr_flag(db, recorder_user, True)

    resp = admin_client.patch(
        f"/api/v1/users/{recorder_user.id}",
        json={"role": "reader", "can_assign_qr_tokens": True},
    )

    assert resp.status_code == 200, resp.text
    assert resp.json()["can_assign_qr_tokens"] is False
