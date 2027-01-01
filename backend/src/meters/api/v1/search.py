"""Globale Suche ueber Messstellen, Zaehlernummern, Standorte, Notizen.

Use-Case: bei einer Rechnungskontrolle hat der User eine Zaehlernummer in der
Hand und sucht die zugehoerige Messstelle. Wir erlauben Substring-Match auf:

- ``MeasuringPoint.name``
- ``PhysicalMeter.serial_number`` (aktiv und historisch)
- ``Location.name`` / ``Location.note``
- ``MainLocation.name`` / ``MainLocation.note``

Pro MP wird die *hoechste* Prioritaet zurueckgegeben (SERIAL > NAME >
MAIN_LOCATION > LOCATION > MAIN_LOCATION_NOTE > LOCATION_NOTE). Recorder
sehen nur Messstellen, auf die sie via ``UserMeasuringPointAccess`` Zugriff
haben — ``restrict_mp_query`` wendet das automatisch an. Notizen zu Eigentuemern
durchsucht nur der Admin: fuer alle anderen ist ``/owners`` gesperrt, ein Treffer
wuerde den Inhalt Zeichen fuer Zeichen verraten.
"""

from __future__ import annotations

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from meters.api.deps import CurrentUser, DbDep
from meters.models import (
    Location,
    MainLocation,
    MeasuringPoint,
    Owner,
    OwnerAssignment,
    PhysicalMeter,
    UserRole,
)
from meters.schemas import SearchHit, SearchMatchKind
from meters.schemas.search import match_priority
from meters.services.access import restrict_mp_query

router = APIRouter(prefix="/search", tags=["search"])

MIN_QUERY_LEN = 2
DEFAULT_LIMIT = 50
MAX_LIMIT = 200
# Harte SQL-Obergrenze VOR der Python-Klassifizierung/-Sortierung: ein kurzer
# Substring (MIN_QUERY_LEN=2) kann bei großem Bestand einen Großteil der Tabelle
# matchen — jeder Treffer würde sonst voll eager-geladen. Deutlich über
# MAX_LIMIT, damit reale Suchen (Trefferzahl < Cap) unverändert ranken.
SEARCH_SQL_CAP = 1000


@router.get("", response_model=list[SearchHit])
def search(
    db: DbDep,
    user: CurrentUser,
    q: str = Query(default=""),
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
) -> list[SearchHit]:
    needle = q.strip()
    if len(needle) < MIN_QUERY_LEN:
        return []
    pattern = f"%{needle.lower()}%"

    # Ein Statement, das alle MPs einsammelt, die in IRGENDEINEM unserer
    # Such-Felder einen Substring-Treffer haben. ``unicode_lower`` (siehe
    # ``meters.db``), weil SQLites lower()/LIKE Umlaute nicht umwandeln.
    pm_subq = select(PhysicalMeter.measuring_point_id).where(
        func.unicode_lower(PhysicalMeter.serial_number).like(pattern)
    )
    # Owner-Subquery: MP-IDs, die in *irgendeiner* Periode (auch historisch)
    # einen Owner mit passendem Namen (Admin: ODER passender Notiz) hatten.
    search_owner_notes = user.role == UserRole.ADMIN
    owner_fields = [Owner.name, Owner.note] if search_owner_notes else [Owner.name]
    owner_subq = (
        select(OwnerAssignment.measuring_point_id)
        .join(Owner, OwnerAssignment.owner_id == Owner.id)
        .where(or_(*(func.unicode_lower(field).like(pattern) for field in owner_fields)))
    )
    stmt = (
        select(MeasuringPoint)
        .outerjoin(Location, MeasuringPoint.location_id == Location.id)
        .outerjoin(MainLocation, Location.main_location_id == MainLocation.id)
        .options(
            selectinload(MeasuringPoint.location).selectinload(Location.main_location),
            selectinload(MeasuringPoint.physical_meters),
            selectinload(MeasuringPoint.owner_assignments).selectinload(OwnerAssignment.owner),
        )
        .where(
            or_(
                func.unicode_lower(MeasuringPoint.name).like(pattern),
                func.unicode_lower(MeasuringPoint.contract_number).like(pattern),
                func.unicode_lower(MeasuringPoint.market_location).like(pattern),
                func.unicode_lower(MeasuringPoint.installation_location).like(pattern),
                func.unicode_lower(Location.name).like(pattern),
                func.unicode_lower(MainLocation.name).like(pattern),
                func.unicode_lower(Location.note).like(pattern),
                func.unicode_lower(MainLocation.note).like(pattern),
                func.unicode_lower(Location.address_street).like(pattern),
                func.unicode_lower(Location.address_postcode).like(pattern),
                func.unicode_lower(Location.address_city).like(pattern),
                MeasuringPoint.id.in_(pm_subq),
                MeasuringPoint.id.in_(owner_subq),
            )
        )
        .distinct()
    )
    stmt = restrict_mp_query(stmt, user, mp_id_column=MeasuringPoint.id)
    stmt = stmt.limit(SEARCH_SQL_CAP)

    hits: list[SearchHit] = []
    for mp in db.scalars(stmt).unique():
        hit = _classify(mp, needle.lower(), search_owner_notes=search_owner_notes)
        if hit is not None:
            hits.append(hit)

    hits.sort(key=lambda h: (match_priority(h.matched_via), h.measuring_point_name.lower()))
    return hits[:limit]


def _make_hit(
    mp: MeasuringPoint,
    kind: SearchMatchKind,
    detail: str | None = None,
) -> SearchHit:
    loc = mp.location
    main = loc.main_location if loc else None
    return SearchHit(
        measuring_point_id=mp.id,
        measuring_point_name=mp.name,
        location_id=loc.id if loc else None,
        location_name=loc.name if loc else None,
        main_location_id=main.id if main else None,
        main_location_name=main.name if main else None,
        matched_via=kind,
        matched_detail=detail,
    )


def _owner_match(
    mp: MeasuringPoint, needle_lower: str, *, search_notes: bool
) -> tuple[str, bool] | None:
    """Sucht den ersten Owner (aktiv bevorzugt), dessen Name das ``needle``
    enthaelt. Rueckgabe (Name, is_note_match). ``None``, wenn nirgends."""
    # Aktuell offen zuerst, dann historische absteigend nach valid_from.
    sorted_assignments = sorted(
        mp.owner_assignments,
        key=lambda a: (a.valid_to is not None, -a.valid_from.toordinal()),
    )
    # Phase 1: Treffer auf Owner-Name.
    for a in sorted_assignments:
        if a.owner is not None and needle_lower in a.owner.name.lower():
            return (a.owner.name, False)
    # Phase 2: Treffer auf Owner-Notiz (nur Admin).
    if not search_notes:
        return None
    for a in sorted_assignments:
        if a.owner is not None and a.owner.note and needle_lower in a.owner.note.lower():
            return (a.owner.name, True)
    return None


def _classify(
    mp: MeasuringPoint, needle_lower: str, *, search_owner_notes: bool
) -> SearchHit | None:
    """Hoechste Prioritaet gewinnt — SERIAL > NAME > MAIN_LOCATION > LOCATION
    > *_NOTE. Kein Treffer in Python (sollte nicht passieren wenn SQL matched)
    → None, dann verwerfen wir die Zeile."""
    # Serial: nimm das erste matchende PhysicalMeter (aktiv bevorzugt).
    matching_pms = [pm for pm in mp.physical_meters if needle_lower in pm.serial_number.lower()]
    if matching_pms:
        matching_pms.sort(key=lambda pm: (pm.removed_at is not None, pm.installed_at))
        return _make_hit(mp, SearchMatchKind.SERIAL, matching_pms[0].serial_number)
    if mp.contract_number and needle_lower in mp.contract_number.lower():
        return _make_hit(mp, SearchMatchKind.CONTRACT_NUMBER, mp.contract_number)
    if mp.market_location and needle_lower in mp.market_location.lower():
        return _make_hit(mp, SearchMatchKind.MARKET_LOCATION, mp.market_location)
    owner_hit = _owner_match(mp, needle_lower, search_notes=search_owner_notes)
    if owner_hit is not None:
        owner_name, is_note = owner_hit
        if not is_note:
            return _make_hit(mp, SearchMatchKind.OWNER, owner_name)
        # OWNER_NOTE-Treffer wird unten erst weiter abgearbeitet (niedrige
        # Prioritaet); merken wir uns nur und vergleichen am Ende.
    if mp.installation_location and needle_lower in mp.installation_location.lower():
        return _make_hit(mp, SearchMatchKind.INSTALLATION_LOCATION, mp.installation_location)
    if needle_lower in mp.name.lower():
        return _make_hit(mp, SearchMatchKind.NAME)
    loc = mp.location
    main = loc.main_location if loc else None
    if main and needle_lower in main.name.lower():
        return _make_hit(mp, SearchMatchKind.MAIN_LOCATION)
    if loc and needle_lower in loc.name.lower():
        return _make_hit(mp, SearchMatchKind.LOCATION)
    # Standort-Adress-Match: irgendeines der drei Adress-Felder enthaelt das
    # ``needle``. Detail kombiniert das matchende Feld fuer den UI-Hint.
    if loc is not None:
        for value in (loc.address_street, loc.address_postcode, loc.address_city):
            if value and needle_lower in value.lower():
                return _make_hit(mp, SearchMatchKind.LOCATION_ADDRESS, value)
    # Owner-Notiz-Match (verzoegert aus owner_hit oben — niedrigere Prio).
    if owner_hit is not None:
        owner_name, _ = owner_hit
        return _make_hit(mp, SearchMatchKind.OWNER_NOTE, owner_name)
    if main and main.note and needle_lower in main.note.lower():
        return _make_hit(mp, SearchMatchKind.MAIN_LOCATION_NOTE)
    if loc and loc.note and needle_lower in loc.note.lower():
        return _make_hit(mp, SearchMatchKind.LOCATION_NOTE)
    return None
