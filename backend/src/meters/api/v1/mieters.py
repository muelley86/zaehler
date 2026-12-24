"""Mieter — zentraler Stammdatensatz fuer (optionale) Messstellen-Mieter.

Lesen UND Schreiben nur Admin: Mieter-Stammdaten sind personenbezogene Daten
(Klarname, Privatadresse, E-Mail, Telefon). Recorder brauchen sie nicht — die
Filter-/Auswahl-UI speist sich aus den MP-Feldern ``current_mieter_name`` (pro
MP zugriffsgefiltert), nicht aus diesem Endpoint.
Mieter sind natuerliche Personen (Vorname optional, Nachname Pflicht) oder
Firmen (``is_company``, Firmenname in ``last_name``, kein Vorname) und
duerfen namensgleich sein — daher kein UNIQUE. Beim Loeschen werden
``mieter_assignment``-Eintraege via DB-Cascade ``SET NULL`` entkoppelt; die
historischen Mieter-Perioden bleiben erhalten, zeigen aber „unbekannt".
"""

from __future__ import annotations

from fastapi import APIRouter, Request, status
from sqlalchemy import select

from meters.api.deps import AdminUser, CurrentUser, DbDep, client_ip
from meters.api.v1.measuring_points import measuring_points_with_state
from meters.core.problem import ProblemError
from meters.models import AuditAction, AuditEntityType, Mieter
from meters.schemas import (
    MeasuringPointWithStateRead,
    MieterCreate,
    MieterRead,
    MieterUpdate,
)
from meters.services.audit import record
from meters.services.mieter_assignment import select_measuring_points_for_mieter

router = APIRouter(prefix="/mieters", tags=["mieters"])

_REQUIRED_FIELDS = ("last_name", "is_company")

# Stammdaten-Felder fuer Anlegen/Aendern (Reihenfolge = Audit-Diff-Reihenfolge).
_MIETER_FIELDS = (
    "is_company",
    "first_name",
    "last_name",
    "address_street",
    "address_postcode",
    "address_city",
    "email",
    "phone",
    "note",
)


@router.get("", response_model=list[MieterRead])
def list_mieters(db: DbDep, _admin: AdminUser) -> list[MieterRead]:
    rows = list(db.scalars(select(Mieter).order_by(Mieter.last_name, Mieter.first_name)))
    return [MieterRead.model_validate(r) for r in rows]


@router.get("/{mieter_id}", response_model=MieterRead)
def get_mieter(mieter_id: int, db: DbDep, _admin: AdminUser) -> MieterRead:
    obj = db.get(Mieter, mieter_id)
    if obj is None:
        raise ProblemError(status_code=404, title="Mieter not found")
    return MieterRead.model_validate(obj)


@router.get("/{mieter_id}/measuring-points", response_model=list[MeasuringPointWithStateRead])
def list_mieter_measuring_points(
    mieter_id: int, db: DbDep, user: CurrentUser
) -> list[MeasuringPointWithStateRead]:
    """Aktuell diesem Mieter zugeordnete Messstellen, mit aktuellem Stand.

    Quelle der Mieter-Detailseite. Liefert nur MP-Daten (keine Mieter-PII),
    daher — anders als die Stammdaten-Liste/-Detail — auch fuer Recorder offen;
    ``restrict_mp_query`` blendet nicht zugaengliche MPs aus.
    """
    if db.get(Mieter, mieter_id) is None:
        raise ProblemError(status_code=404, title="Mieter not found")
    return measuring_points_with_state(db, select_measuring_points_for_mieter(mieter_id), user)


@router.post("", response_model=MieterRead, status_code=status.HTTP_201_CREATED)
def create_mieter(
    payload: MieterCreate,
    request: Request,
    db: DbDep,
    admin: AdminUser,
) -> MieterRead:
    obj = Mieter(**payload.model_dump())
    db.add(obj)
    db.flush()
    record(
        db,
        user_id=admin.id,
        action=AuditAction.CREATE,
        entity_type=AuditEntityType.MIETER,
        entity_id=obj.id,
        diff={
            "last_name": obj.last_name,
            "first_name": obj.first_name,
            "is_company": obj.is_company,
        },
        ip_address=client_ip(request),
    )
    db.commit()
    db.refresh(obj)
    return MieterRead.model_validate(obj)


@router.patch("/{mieter_id}", response_model=MieterRead)
def update_mieter(
    mieter_id: int,
    payload: MieterUpdate,
    request: Request,
    db: DbDep,
    admin: AdminUser,
) -> MieterRead:
    obj = db.get(Mieter, mieter_id)
    if obj is None:
        raise ProblemError(status_code=404, title="Mieter not found")
    diff: dict[str, object] = {}
    for field_name in _MIETER_FIELDS:
        new_value = getattr(payload, field_name)
        # Ausdruecklich gesendetes null leert ein Feld; Pflichtfelder bleiben unveraendert.
        clears = field_name in payload.model_fields_set and field_name not in _REQUIRED_FIELDS
        if (new_value is not None or clears) and new_value != getattr(obj, field_name):
            diff[field_name] = {"from": getattr(obj, field_name), "to": new_value}
            setattr(obj, field_name, new_value)
    if obj.is_company and obj.first_name is not None:
        # Firma traegt keinen Vornamen — auch nicht aus der Zeit als Person.
        diff["first_name"] = {"from": obj.first_name, "to": None}
        obj.first_name = None
    if diff:
        record(
            db,
            user_id=admin.id,
            action=AuditAction.UPDATE,
            entity_type=AuditEntityType.MIETER,
            entity_id=obj.id,
            diff=diff,
            ip_address=client_ip(request),
        )
    db.commit()
    db.refresh(obj)
    return MieterRead.model_validate(obj)


@router.delete("/{mieter_id}", status_code=204)
def delete_mieter(
    mieter_id: int,
    request: Request,
    db: DbDep,
    admin: AdminUser,
) -> None:
    obj = db.get(Mieter, mieter_id)
    if obj is None:
        raise ProblemError(status_code=404, title="Mieter not found")
    record(
        db,
        user_id=admin.id,
        action=AuditAction.DELETE,
        entity_type=AuditEntityType.MIETER,
        entity_id=obj.id,
        diff={
            "last_name": obj.last_name,
            "first_name": obj.first_name,
            "is_company": obj.is_company,
        },
        ip_address=client_ip(request),
    )
    db.delete(obj)
    db.commit()
