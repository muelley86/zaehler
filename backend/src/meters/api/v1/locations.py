"""Standorte (Locations) — zentrale Liste, an die Messstellen referenzieren.

Lesen darf jeder eingeloggte User (für die Filter-/Auswahl-UI), Schreiben
nur Admin. Für Recorder ist die Leseliste allerdings auf die Standorte
beschränkt, auf die mindestens eine zugängliche Messstelle zeigt — sonst
wären über diesen Umweg alle Adressen sichtbar, während der Filter für die
Messstellen selbst greift (siehe
``services/access.accessible_location_ids``). Beim Löschen eines Standorts werden referenzierende
MeasuringPoints durch ``ON DELETE SET NULL`` automatisch entkoppelt — die
Messstelle bleibt erhalten, hat danach nur keinen Standort mehr.
"""

from __future__ import annotations

from fastapi import APIRouter, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from meters.api.deps import AdminUser, CurrentUser, DbDep, client_ip
from meters.api.v1.measuring_points import measuring_points_with_state
from meters.core.problem import ProblemError
from meters.models import AuditAction, AuditEntityType, Location, MainLocation, User
from meters.schemas import (
    LocationCreate,
    LocationRead,
    LocationUpdate,
    MeasuringPointWithStateRead,
)
from meters.services.access import accessible_location_ids
from meters.services.audit import record
from meters.services.location_queries import select_measuring_points_for_location


def _to_read(loc: Location) -> LocationRead:
    data = LocationRead.model_validate(loc)
    data.main_location_id = loc.main_location.id if loc.main_location else None
    data.main_location_name = loc.main_location.name if loc.main_location else None
    return data


def _ensure_main_location(db: Session, main_location_id: int | None) -> None:
    if main_location_id is None:
        return
    if db.get(MainLocation, main_location_id) is None:
        raise ProblemError(status_code=404, title="MainLocation not found")


router = APIRouter(prefix="/locations", tags=["locations"])


@router.get("", response_model=list[LocationRead])
def list_locations(db: DbDep, user: CurrentUser) -> list[LocationRead]:
    stmt = select(Location).order_by(Location.name)
    allowed = accessible_location_ids(db, user)
    if allowed is not None:
        if not allowed:
            return []
        stmt = stmt.where(Location.id.in_(allowed))
    rows = list(db.scalars(stmt))
    return [_to_read(r) for r in rows]


def _assert_location_visible(db: Session, user: User, location_id: int) -> Location:
    """Laedt den Standort oder wirft 404 — auch bei fehlendem Zugriff.

    404 statt 403 wie ueberall im Per-Recorder-Modell: der Statuscode darf
    die Existenz fremder Standorte nicht verraten.
    """
    loc = db.get(Location, location_id)
    if loc is None:
        raise ProblemError(status_code=404, title="Location not found")
    allowed = accessible_location_ids(db, user)
    if allowed is not None and location_id not in allowed:
        raise ProblemError(status_code=404, title="Location not found")
    return loc


@router.get("/{location_id}", response_model=LocationRead)
def get_location(location_id: int, db: DbDep, user: CurrentUser) -> LocationRead:
    return _to_read(_assert_location_visible(db, user, location_id))


@router.get(
    "/{location_id}/measuring-points",
    response_model=list[MeasuringPointWithStateRead],
)
def list_location_measuring_points(
    location_id: int, db: DbDep, user: CurrentUser
) -> list[MeasuringPointWithStateRead]:
    """Diesem Zaehlerstandort zugeordnete Messstellen, mit aktuellem Stand.

    Quelle der Zaehlerstandort-Detailseite. Recorder sehen via ``restrict_mp_query``
    nur ihre zugaenglichen MPs.
    """
    _assert_location_visible(db, user, location_id)
    return measuring_points_with_state(db, select_measuring_points_for_location(location_id), user)


@router.post("", response_model=LocationRead, status_code=status.HTTP_201_CREATED)
def create_location(
    payload: LocationCreate,
    request: Request,
    db: DbDep,
    admin: AdminUser,
) -> LocationRead:
    _ensure_main_location(db, payload.main_location_id)
    location = Location(
        name=payload.name,
        note=payload.note,
        latitude=payload.latitude,
        longitude=payload.longitude,
        address_street=payload.address_street,
        address_postcode=payload.address_postcode,
        address_city=payload.address_city,
        main_location_id=payload.main_location_id,
    )
    db.add(location)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise ProblemError(status_code=409, title="Location name already exists") from exc
    record(
        db,
        user_id=admin.id,
        action=AuditAction.CREATE,
        entity_type=AuditEntityType.LOCATION,
        entity_id=location.id,
        diff={"name": location.name},
        ip_address=client_ip(request),
    )
    db.commit()
    db.refresh(location)
    return _to_read(location)


@router.patch("/{location_id}", response_model=LocationRead)
def update_location(
    location_id: int,
    payload: LocationUpdate,
    request: Request,
    db: DbDep,
    admin: AdminUser,
) -> LocationRead:
    location = db.get(Location, location_id)
    if location is None:
        raise ProblemError(status_code=404, title="Location not found")
    diff: dict[str, object] = {}
    if payload.name is not None and payload.name != location.name:
        diff["name"] = {"from": location.name, "to": payload.name}
        location.name = payload.name
    if "note" in payload.model_fields_set and payload.note != location.note:
        diff["note"] = {"from": location.note, "to": payload.note}
        location.note = payload.note
    if payload.clear_coordinates:
        if location.latitude is not None or location.longitude is not None:
            diff["coordinates"] = {
                "from": [location.latitude, location.longitude],
                "to": None,
            }
        location.latitude = None
        location.longitude = None
    else:
        if payload.latitude is not None and payload.latitude != location.latitude:
            diff["latitude"] = {"from": location.latitude, "to": payload.latitude}
            location.latitude = payload.latitude
        if payload.longitude is not None and payload.longitude != location.longitude:
            diff["longitude"] = {"from": location.longitude, "to": payload.longitude}
            location.longitude = payload.longitude
    # Adress-Felder: ``None`` im Payload = nicht aendern; leerer String = auf
    # NULL setzen; sonst = Wert uebernehmen.
    for addr_field in ("address_street", "address_postcode", "address_city"):
        new_raw = getattr(payload, addr_field)
        if new_raw is None:
            continue
        target = new_raw.strip() or None
        if target != getattr(location, addr_field):
            diff[addr_field] = {"from": getattr(location, addr_field), "to": target}
            setattr(location, addr_field, target)
    # Hauptstandort: ``clear_main_location`` ueberschreibt jede gesetzte ID;
    # sonst greift nur, wenn explizit ein neuer Wert uebergeben wurde.
    if payload.clear_main_location:
        if location.main_location_id is not None:
            diff["main_location_id"] = {"from": location.main_location_id, "to": None}
        location.main_location_id = None
    elif (
        payload.main_location_id is not None
        and payload.main_location_id != location.main_location_id
    ):
        _ensure_main_location(db, payload.main_location_id)
        diff["main_location_id"] = {
            "from": location.main_location_id,
            "to": payload.main_location_id,
        }
        location.main_location_id = payload.main_location_id
    if diff:
        record(
            db,
            user_id=admin.id,
            action=AuditAction.UPDATE,
            entity_type=AuditEntityType.LOCATION,
            entity_id=location.id,
            diff=diff,
            ip_address=client_ip(request),
        )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ProblemError(status_code=409, title="Location name already exists") from exc
    db.refresh(location)
    return _to_read(location)


@router.delete("/{location_id}", status_code=204)
def delete_location(
    location_id: int,
    request: Request,
    db: DbDep,
    admin: AdminUser,
) -> None:
    location = db.get(Location, location_id)
    if location is None:
        raise ProblemError(status_code=404, title="Location not found")
    record(
        db,
        user_id=admin.id,
        action=AuditAction.DELETE,
        entity_type=AuditEntityType.LOCATION,
        entity_id=location.id,
        diff={"name": location.name},
        ip_address=client_ip(request),
    )
    db.delete(location)
    db.commit()
