"""Tests für die materialisierte Monats-Statistik (``monthly_consumption``).

Kernzusage: ``recompute_register`` erzeugt exakt dieselben Monatswerte wie die
On-the-fly-Aggregation des consumption-Endpoints (gemeinsame Interpolations-
Logik), und ist idempotent.
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import delete, event, select
from sqlalchemy.orm import Session

from meters.cli import _refresh_monthly_cache
from meters.db import engine
from meters.models import MonthlyConsumption, Reading, User
from meters.services.consumption import aggregate_consumption, consumption_for_measuring_point
from meters.services.monthly_consumption import (
    recompute_all,
    recompute_register,
    recompute_registers,
)


def _setup(admin_client: TestClient) -> tuple[int, int]:
    resp = admin_client.post(
        "/api/v1/measuring-points",
        json={
            "name": "Wasser MC",
            "type": "water",
            "is_bidirectional": False,
            "has_dual_tariff": False,
            "serial_number": "W-MC-1",
            "installed_at": "2024-01-01",
            "initial_values": {"water": "100.000"},
        },
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    return body["id"], body["physical_meters"][0]["registers"][0]["id"]


def _add(admin_client: TestClient, register_id: int, value: str, at: str) -> None:
    resp = admin_client.post(
        "/api/v1/readings",
        json={"register_id": register_id, "value": value, "reading_at": at},
    )
    assert resp.status_code == 201, resp.text


def _table(db: Session, register_id: int) -> dict[date, Decimal]:
    db.expire_all()
    return {
        r.period_end: r.consumption
        for r in db.scalars(
            select(MonthlyConsumption).where(MonthlyConsumption.register_id == register_id)
        )
    }


def test_recompute_matches_endpoint(admin_client: TestClient, db: Session) -> None:
    mp_id, reg_id = _setup(admin_client)
    # Cross-Month: 100->110 @01-15, 110->160 @02-10 (zweites Delta überspannt Grenze).
    _add(admin_client, reg_id, "110.000", "2024-01-15T12:00:00")
    _add(admin_client, reg_id, "160.000", "2024-02-10T12:00:00")

    recompute_register(db, reg_id)
    db.commit()

    endpoint = {
        date.fromisoformat(p["period_end"]): Decimal(p["consumption"])
        for p in admin_client.get(
            f"/api/v1/measuring-points/{mp_id}/consumption", params={"granularity": "month"}
        ).json()
    }
    assert _table(db, reg_id) == endpoint
    assert endpoint  # nicht leer


def test_recompute_is_idempotent(admin_client: TestClient, db: Session) -> None:
    _, reg_id = _setup(admin_client)
    _add(admin_client, reg_id, "110.000", "2024-01-15T12:00:00")
    _add(admin_client, reg_id, "160.000", "2024-02-10T12:00:00")

    recompute_register(db, reg_id)
    db.commit()
    first = _table(db, reg_id)
    recompute_register(db, reg_id)
    db.commit()
    second = _table(db, reg_id)
    assert first == second  # kein Duplikat, kein Drift


def test_recompute_reflects_deleted_reading(admin_client: TestClient, db: Session) -> None:
    _, reg_id = _setup(admin_client)
    _add(admin_client, reg_id, "110.000", "2024-01-15T12:00:00")
    r2 = admin_client.post(
        "/api/v1/readings",
        json={"register_id": reg_id, "value": "160.000", "reading_at": "2024-02-10T12:00:00"},
    ).json()
    recompute_register(db, reg_id)
    db.commit()
    assert date(2024, 2, 29) in _table(db, reg_id)  # Februar-Bucket existiert

    admin_client.delete(f"/api/v1/readings/{r2['id']}")
    recompute_register(db, reg_id)
    db.commit()
    # Ohne das Februar-Reading bleibt nur noch der Januar-Verbrauch.
    table = _table(db, reg_id)
    assert date(2024, 2, 29) not in table


def test_recompute_all_returns_register_count(admin_client: TestClient, db: Session) -> None:
    _setup(admin_client)
    n = recompute_all(db)
    db.commit()
    assert n >= 1


# --- Cache-Invalidierung über den Session-Hook (B2b) ------------------------
# Diese Tests rufen KEIN recompute_register explizit auf — die Tabelle muss
# allein durch den zentralen after_commit-Hook aktuell sein.


def test_hook_keeps_table_in_sync_on_reading_create(admin_client: TestClient, db: Session) -> None:
    mp_id, reg_id = _setup(admin_client)
    _add(admin_client, reg_id, "110.000", "2024-01-15T12:00:00")
    _add(admin_client, reg_id, "160.000", "2024-02-10T12:00:00")

    endpoint = {
        date.fromisoformat(p["period_end"]): Decimal(p["consumption"])
        for p in admin_client.get(
            f"/api/v1/measuring-points/{mp_id}/consumption", params={"granularity": "month"}
        ).json()
    }
    assert _table(db, reg_id) == endpoint  # Hook hat die Tabelle gefüllt
    assert endpoint


def test_consumption_endpoint_reads_from_table(admin_client: TestClient, db: Session) -> None:
    # Beweist B2c: der Monats-Endpoint liest die Tabelle (nicht on-the-fly).
    # Wir verfälschen die materialisierte Zeile -> der Endpoint muss sie liefern.
    mp_id, reg_id = _setup(admin_client)
    _add(admin_client, reg_id, "110.000", "2024-01-31T12:00:00")  # Hook füllt Januar
    db.expire_all()
    row = db.scalar(select(MonthlyConsumption).where(MonthlyConsumption.register_id == reg_id))
    assert row is not None
    row.consumption = Decimal("999")
    db.commit()  # kein Recompute (nur MonthlyConsumption geändert)

    points = admin_client.get(
        f"/api/v1/measuring-points/{mp_id}/consumption", params={"granularity": "month"}
    ).json()
    assert Decimal("999") in {Decimal(p["consumption"]) for p in points}


def test_refresh_monthly_cache_rebuilds_stale_rows(admin_client: TestClient, db: Session) -> None:
    """``_refresh_monthly_cache`` ist der Pfad, den die Repair-CLIs nach ``--apply``
    nutzen — sie laufen ohne ``create_app()``, also OHNE den Session-Hook, der den
    Cache sonst automatisch pflegt. Der Helper muss einen veralteten Monats-Cache
    wieder mit den Roh-Readings in Deckung bringen (Regression: vorher blieb der
    Cache nach einem CLI-Timestamp-Repair stale → falsche Monats-Diagramme)."""
    mp_id, reg_id = _setup(admin_client)
    _add(admin_client, reg_id, "110.000", "2024-01-15T12:00:00")
    _add(admin_client, reg_id, "160.000", "2024-02-10T12:00:00")

    # Cache absichtlich verfälschen: NUR MonthlyConsumption ändern — das ignoriert
    # der Hook, der Cache bleibt also stale (wie nach einem CLI-Repair ohne Hook).
    db.expire_all()
    stale_rows = list(
        db.scalars(select(MonthlyConsumption).where(MonthlyConsumption.register_id == reg_id))
    )
    assert stale_rows
    for r in stale_rows:
        r.consumption = Decimal("999")
    db.commit()
    assert Decimal("999") in _table(db, reg_id).values()  # wirklich stale

    n = _refresh_monthly_cache(db, {reg_id})
    assert n == 1

    # Cache deckt sich wieder mit der unabhängigen On-the-fly-Monatsaggregation.
    raw = consumption_for_measuring_point(db, measuring_point_id=mp_id)
    expected = {
        p.period_end: p.consumption
        for p in aggregate_consumption(raw, granularity="month", from_date=None, to_date=None)
    }
    assert _table(db, reg_id) == expected
    assert Decimal("999") not in _table(db, reg_id).values()


def test_hook_updates_table_on_reading_delete(admin_client: TestClient, db: Session) -> None:
    _, reg_id = _setup(admin_client)
    _add(admin_client, reg_id, "110.000", "2024-01-15T12:00:00")
    r2 = admin_client.post(
        "/api/v1/readings",
        json={"register_id": reg_id, "value": "160.000", "reading_at": "2024-02-10T12:00:00"},
    ).json()
    assert date(2024, 2, 29) in _table(db, reg_id)  # Hook hat Februar-Bucket angelegt

    admin_client.delete(f"/api/v1/readings/{r2['id']}")
    assert date(2024, 2, 29) not in _table(db, reg_id)  # Hook hat ihn wieder entfernt


def test_recompute_registers_rebuilds_cache(admin_client: TestClient, db: Session) -> None:
    """P-7: der Background-Worker ``recompute_registers`` baut den Monats-Cache
    genauso auf wie der synchrone Hook (Muster fuer den deferred Import-Recompute)."""
    _mp, reg = _setup(admin_client)
    _add(admin_client, reg, "110.000", "2024-02-15T12:00:00")
    _add(admin_client, reg, "130.000", "2024-03-15T12:00:00")
    expected = _table(db, reg)
    assert expected  # synchroner Hook hat schon befuellt

    # Cache leeren und ueber den Background-Worker neu aufbauen.
    db.execute(delete(MonthlyConsumption).where(MonthlyConsumption.register_id == reg))
    db.commit()
    assert _table(db, reg) == {}

    recompute_registers([reg])
    assert _table(db, reg) == expected


def test_recompute_sieht_stand_der_waehrenddessen_gespeichert_wird(
    admin_client: TestClient, db: Session
) -> None:
    """Ein Stand, der bis zum Sperren der Monatswerte dazukommt, darf nicht fehlen."""
    _mp_id, register_id = _setup(admin_client)
    user_id = db.scalar(select(User.id))
    eingefuegt = False

    def _paralleler_stand(_conn: object, _cur: object, statement: str, *_rest: object) -> None:
        nonlocal eingefuegt
        if eingefuegt or not statement.startswith("DELETE FROM monthly_consumption"):
            return
        eingefuegt = True
        with engine.begin() as conn:
            conn.execute(
                Reading.__table__.insert().values(  # type: ignore[attr-defined]
                    register_id=register_id,
                    value=Decimal("100000"),
                    reading_at=datetime(2030, 1, 31, 12),
                    created_by_user_id=user_id,
                )
            )

    vorher = sum(_table(db, register_id).values(), start=Decimal("0"))
    event.listen(engine, "before_cursor_execute", _paralleler_stand)
    try:
        recompute_register(db, register_id)
        db.commit()
    finally:
        event.remove(engine, "before_cursor_execute", _paralleler_stand)
    assert eingefuegt
    db.expire_all()
    assert sum(_table(db, register_id).values(), start=Decimal("0")) > vorher + 1000
