"""Lieferungen (Heizöl-Befüllungen).

Eine Lieferung ist eine zugekaufte Füllmenge an einem nachfüllbaren Register
(``register.accepts_deliveries=True``, in der Praxis: oil.tank). Listen und
Erfassen darf jeder eingeloggte User; Bearbeiten/Löschen nur Admin.
"""

from __future__ import annotations

from datetime import date, datetime, time

from fastapi import APIRouter, Query, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from meters.api.deps import AdminUser, CurrentUser, DbDep, RecorderUser, client_ip
from meters.core.problem import ProblemError
from meters.models import (
    AuditAction,
    AuditEntityType,
    Delivery,
    PhysicalMeter,
    Register,
)
from meters.schemas import (
    BulkDeleteRequest,
    BulkDeleteResult,
    BulkDeleteSkipped,
    DeliveryCreate,
    DeliveryRead,
    DeliveryUpdate,
)
from meters.schemas.common import to_utc_iso
from meters.services.access import (
    assert_can_access_register,
    restrict_mp_query,
    sees_all_measuring_points,
)
from meters.services.audit import record

router = APIRouter(tags=["deliveries"])


def _duplicate_delivery() -> ProblemError:
    return ProblemError(
        status_code=409,
        title="Delivery already exists at this timestamp",
        detail="Für dieses Register gibt es zu diesem Zeitpunkt bereits eine Lieferung.",
    )


def _to_read(d: Delivery) -> DeliveryRead:
    return DeliveryRead(
        id=d.id,
        register_id=d.register_id,
        delivery_at=d.delivery_at,
        amount=d.amount,
        note=d.note,
        created_at=d.created_at,
        created_by_user_id=d.created_by_user_id,
        created_by_username=d.created_by.username if d.created_by else None,
    )


@router.get("/registers/{register_id}/deliveries", response_model=list[DeliveryRead])
def list_deliveries(
    register_id: int,
    db: DbDep,
    user: CurrentUser,
) -> list[DeliveryRead]:
    register = db.get(Register, register_id)
    if register is None:
        raise ProblemError(status_code=404, title="Register not found")
    # Gleicher Titel in beiden Faellen: sonst verraet die Antwort, ob das
    # Register existiert und nur zu einer fremden Messstelle gehoert.
    assert_can_access_register(db, user, register_id, not_found_title="Register not found")
    rows = list(
        db.scalars(
            select(Delivery)
            .options(selectinload(Delivery.created_by))
            .where(Delivery.register_id == register_id)
            .order_by(Delivery.delivery_at.desc(), Delivery.id.desc())
        )
    )
    return [_to_read(d) for d in rows]


@router.get("/deliveries", response_model=list[DeliveryRead])
def list_all_deliveries(
    db: DbDep,
    user: CurrentUser,
    register_id: int | None = Query(None),
    measuring_point_id: int | None = Query(None),
    from_date: date | None = Query(None),
    to_date: date | None = Query(None),
    limit: int = Query(500, ge=1, le=5000),
    offset: int = Query(0, ge=0),
) -> list[DeliveryRead]:
    stmt = (
        select(Delivery)
        .options(selectinload(Delivery.created_by))
        .order_by(Delivery.delivery_at.desc(), Delivery.id.desc())
    )
    # Recorder: immer per Join filtern, damit nur Lieferungen auf
    # zugänglichen MPs zurückkommen. Admin: Join nur bei expliziten Filter.
    needs_mp_join = not sees_all_measuring_points(user) or measuring_point_id is not None
    if needs_mp_join:
        stmt = stmt.join(Delivery.register).join(Register.physical_meter)
    if register_id is not None:
        stmt = stmt.where(Delivery.register_id == register_id)
    if measuring_point_id is not None:
        stmt = stmt.where(PhysicalMeter.measuring_point_id == measuring_point_id)
    stmt = restrict_mp_query(stmt, user, mp_id_column=PhysicalMeter.measuring_point_id)
    if from_date is not None:
        stmt = stmt.where(Delivery.delivery_at >= datetime.combine(from_date, time.min))
    if to_date is not None:
        stmt = stmt.where(Delivery.delivery_at <= datetime.combine(to_date, time.max))
    stmt = stmt.limit(limit).offset(offset)
    rows = list(db.scalars(stmt))
    return [_to_read(d) for d in rows]


@router.post(
    "/registers/{register_id}/deliveries",
    response_model=DeliveryRead,
    status_code=status.HTTP_201_CREATED,
)
def create_delivery(
    register_id: int,
    payload: DeliveryCreate,
    request: Request,
    db: DbDep,
    user: RecorderUser,
) -> DeliveryRead:
    register = db.get(Register, register_id)
    if register is None:
        raise ProblemError(status_code=404, title="Register not found")
    # Gleicher Titel in beiden Faellen: sonst verraet die Antwort, ob das
    # Register existiert und nur zu einer fremden Messstelle gehoert.
    assert_can_access_register(db, user, register_id, not_found_title="Register not found")
    if not register.accepts_deliveries:
        raise ProblemError(
            status_code=400,
            title="Register does not accept deliveries",
            detail="Lieferungen können nur für nachfüllbare Register erfasst werden.",
        )
    delivery = Delivery(
        register_id=register.id,
        delivery_at=payload.delivery_at,
        amount=payload.amount,
        note=payload.note,
        created_by_user_id=user.id,
    )
    db.add(delivery)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise _duplicate_delivery() from exc
    record(
        db,
        user_id=user.id,
        action=AuditAction.CREATE,
        entity_type=AuditEntityType.DELIVERY,
        entity_id=delivery.id,
        diff={
            "register_id": register.id,
            "delivery_at": to_utc_iso(payload.delivery_at),
            "amount": format(payload.amount, "f"),
        },
        ip_address=client_ip(request),
    )
    db.commit()
    db.refresh(delivery)
    return _to_read(delivery)


@router.patch("/deliveries/{delivery_id}", response_model=DeliveryRead)
def update_delivery(
    delivery_id: int,
    payload: DeliveryUpdate,
    request: Request,
    db: DbDep,
    admin: AdminUser,
) -> DeliveryRead:
    delivery = db.get(Delivery, delivery_id)
    if delivery is None:
        raise ProblemError(status_code=404, title="Delivery not found")
    diff: dict[str, object] = {}
    if payload.delivery_at is not None and payload.delivery_at != delivery.delivery_at:
        diff["delivery_at"] = {
            "from": to_utc_iso(delivery.delivery_at),
            "to": to_utc_iso(payload.delivery_at),
        }
        delivery.delivery_at = payload.delivery_at
    if payload.amount is not None and payload.amount != delivery.amount:
        diff["amount"] = {
            "from": format(delivery.amount, "f"),
            "to": format(payload.amount, "f"),
        }
        delivery.amount = payload.amount
    if "note" in payload.model_fields_set and payload.note != delivery.note:
        diff["note"] = {"from": delivery.note, "to": payload.note}
        delivery.note = payload.note
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise _duplicate_delivery() from exc
    if diff:
        record(
            db,
            user_id=admin.id,
            action=AuditAction.UPDATE,
            entity_type=AuditEntityType.DELIVERY,
            entity_id=delivery.id,
            diff=diff,
            ip_address=client_ip(request),
        )
    db.commit()
    db.refresh(delivery)
    return _to_read(delivery)


@router.delete("/deliveries/{delivery_id}", status_code=204)
def delete_delivery(
    delivery_id: int,
    request: Request,
    db: DbDep,
    admin: AdminUser,
) -> None:
    delivery = db.get(Delivery, delivery_id)
    if delivery is None:
        raise ProblemError(status_code=404, title="Delivery not found")
    record(
        db,
        user_id=admin.id,
        action=AuditAction.DELETE,
        entity_type=AuditEntityType.DELIVERY,
        entity_id=delivery.id,
        diff={
            "register_id": delivery.register_id,
            "delivery_at": to_utc_iso(delivery.delivery_at),
            "amount": format(delivery.amount, "f"),
        },
        ip_address=client_ip(request),
    )
    db.delete(delivery)
    db.commit()


@router.post("/deliveries/bulk-delete", response_model=BulkDeleteResult)
def bulk_delete_deliveries(
    payload: BulkDeleteRequest,
    request: Request,
    db: DbDep,
    admin: AdminUser,
) -> BulkDeleteResult:
    """Sammel-Löschung mehrerer Lieferungen (admin-only, Best-Effort).

    Nicht gefundene IDs werden übersprungen und gemeldet statt den Batch
    abzubrechen. Pro gelöschter Lieferung entsteht ein Audit-``DELETE``.
    """
    ip = client_ip(request)
    skipped: list[BulkDeleteSkipped] = []
    deleted = 0
    for delivery_id in dict.fromkeys(payload.ids):
        delivery = db.get(Delivery, delivery_id)
        if delivery is None:
            skipped.append(BulkDeleteSkipped(id=delivery_id, reason="not_found"))
            continue
        record(
            db,
            user_id=admin.id,
            action=AuditAction.DELETE,
            entity_type=AuditEntityType.DELIVERY,
            entity_id=delivery.id,
            diff={
                "register_id": delivery.register_id,
                "delivery_at": to_utc_iso(delivery.delivery_at),
                "amount": format(delivery.amount, "f"),
            },
            ip_address=ip,
        )
        db.delete(delivery)
        deleted += 1
    db.commit()
    return BulkDeleteResult(deleted=deleted, skipped=skipped)
