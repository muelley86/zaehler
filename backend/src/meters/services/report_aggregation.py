"""Messstellen-uebergreifende Verbrauchs-Aggregation fuer den Auswertungen-Bereich.

Summiert Verbrauchsmengen ueber MEHRERE Messstellen, gruppiert nach EINER
Dimension (Kostenstelle | Eigentuemer | Standort | Hauptstandort | Zaehlerart)
ueber einen Zeitraum, optional je Bucket (Tag/Woche/Monat/Jahr) oder als Gesamt-
Summe. Baut auf der bestehenden Single-MP-Pipeline auf
(:func:`points_for_measuring_point` + :func:`aggregate_consumption`).

Invarianten:
- Einheiten werden NIE gemischt: Ergebniszeile = ``(group_key, meter_type, unit,
  direction[, bucket])``. Eine Gruppe (z. B. eine Kostenstelle) kann mehrere
  Zeilen haben (Strom kWh, Wasser m3, ...).
- Bezug und Einspeisung werden NIE verrechnet: Einspeise-Register (OBIS
  ``2.8.x``) bilden eigene Zeilen (``direction="einspeisung"``) — eine Summe
  ueber Bezug + Einspeisung waere fachlich sinnlos, ein Verschweigen der
  Einspeisung aber auch (importierte PV-Historien waeren sonst unsichtbar).
- Eigentuemer-Dimension nutzt den AKTUELL gueltigen Eigentuemer (nicht
  zeitraum-genau) — konsistent mit Dashboard-Filter und ``current_owner``.
- Recorder sehen nur ihre zugaenglichen MPs (``restrict_mp_query``); ihre Summen
  sind damit bewusst partiell (der Endpoint markiert das via ``partial``).
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession
from sqlalchemy.orm import selectinload

from meters.models import Location, MeasuringPoint, MeterType, ReportDimension, User
from meters.services.access import restrict_mp_query
from meters.services.consumption import (
    Granularity,
    aggregate_consumption,
    clip_consumption_to_range,
    direction_of,
)
from meters.services.consumption_source import (
    SourceCache,
    points_for_measuring_point,
    prime_source_cache,
    source_for,
)
from meters.services.owner_assignment import current_assignments_bulk
from meters.services.virtual_measuring_point import (
    consumption_for_virtual_mp,
    visible_virtual_mps,
)

# Deutsche Labels fuer die Zaehlerart-Dimension (Backend liefert das Label mit,
# damit das Frontend keine Stammdaten nachladen muss).
METER_TYPE_LABELS: dict[MeterType, str] = {
    MeterType.ELECTRICITY: "Strom",
    MeterType.WATER: "Wasser",
    MeterType.HEATING: "Wärme",
}


@dataclass(slots=True)
class ReportFilter:
    """Kategoriale Filter. ``None`` = keine Einschraenkung auf dieser Achse.
    Ein ``None``-Element in einem Set schliesst den jeweiligen "ohne ..."-Bucket
    explizit ein (spiegelt das Dashboard-``Set<number|null>``-Muster)."""

    main_location_ids: set[int | None] | None = None
    location_ids: set[int | None] | None = None
    owner_ids: set[int | None] | None = None
    kostenstellen: set[int | None] | None = None
    meter_types: set[MeterType] | None = None
    # Explizite Messstellen-Auswahl, getrennt nach echten und virtuellen
    # (verrechneten) MPs — deren IDs leben in eigenen Namensraeumen. Ist
    # EINE der beiden Listen gesetzt, gilt die Auswahl fuer beide: nicht
    # gewaehlte echte bzw. virtuelle MPs entfallen.
    measuring_point_ids: set[int] | None = None
    virtual_measuring_point_ids: set[int] | None = None

    @property
    def has_mp_selection(self) -> bool:
        return self.measuring_point_ids is not None or self.virtual_measuring_point_ids is not None


ReportDirection = Literal["bezug", "einspeisung"]


@dataclass(slots=True)
class GroupBucketRow:
    group_key: int | None
    group_label: str
    meter_type: MeterType
    unit: str
    direction: ReportDirection
    period_start: date | None  # None im Gesamt-Modus
    period_end: date | None
    consumption: Decimal
    # Verrechnete (virtuelle) Messstelle: group_key kann mit einer echten
    # MP-ID kollidieren — is_virtual disambiguiert (eigener Key-Namensraum).
    is_virtual: bool = False


def _matches(value: int | None, allowed: set[int | None] | None) -> bool:
    return allowed is None or value in allowed


def _group_of(
    mp: MeasuringPoint,
    dimension: ReportDimension,
    owner: tuple[int | None, str | None],
) -> tuple[int | None, str]:
    """Liefert ``(group_key, group_label)`` fuer eine MP und Dimension.
    NULL-Werte landen in einem eigenen "ohne ..."-Bucket (key ``None``)."""
    if dimension is ReportDimension.KOSTENSTELLE:
        return mp.kostenstelle, (
            str(mp.kostenstelle) if mp.kostenstelle is not None else "ohne Kostenstelle"
        )
    if dimension is ReportDimension.OWNER:
        owner_id, owner_name = owner
        return owner_id, (owner_name if owner_name is not None else "ohne Eigentümer")
    if dimension is ReportDimension.LOCATION:
        loc = mp.location
        if loc is None:
            return None, "ohne Standort"
        return loc.id, loc.name
    if dimension is ReportDimension.MAIN_LOCATION:
        main = mp.location.main_location if mp.location is not None else None
        if main is None:
            return None, "ohne Hauptstandort"
        return main.id, main.name
    if dimension is ReportDimension.MEASURING_POINT:
        return mp.id, mp.name
    # METER_TYPE: Gruppe == Zaehlerart; key bleibt None (Label traegt die Info).
    return None, METER_TYPE_LABELS[mp.type]


def aggregate_report(
    db: DbSession,
    *,
    user: User,
    dimension: ReportDimension,
    granularity: Granularity | None,
    from_date: date | None,
    to_date: date | None,
    filters: ReportFilter,
) -> list[GroupBucketRow]:
    """Aggregiert Verbrauch ueber alle (zugaenglichen, gefilterten) MPs.

    ``granularity is None`` -> Gesamt-Modus (eine Summe je Gruppe, kein Bucket).
    """
    stmt = select(MeasuringPoint).options(
        selectinload(MeasuringPoint.location).selectinload(Location.main_location)
    )
    stmt = restrict_mp_query(stmt, user, mp_id_column=MeasuringPoint.id)
    mps = list(db.scalars(stmt))
    if not mps:
        return []

    owners = current_assignments_bulk(db, [mp.id for mp in mps])
    # Request-Cache: dieselbe MP-Historie braucht die Real-Schleife UND
    # _virtual_rows (Komponenten virtueller MPs) — nur einmal laden. Bulk-
    # vorwärmen in wenigen Queries statt einer Query je MP.
    points_cache = SourceCache()
    prime_source_cache(
        db,
        [mp.id for mp in mps],
        source=source_for(granularity, from_date, to_date),
        cache=points_cache,
    )

    # (group_key, group_label, meter_type, unit, direction, period_start, period_end) -> Decimal
    sums: dict[
        tuple[int | None, str, MeterType, str, ReportDirection, date | None, date | None],
        Decimal,
    ] = defaultdict(lambda: Decimal("0"))

    for mp in mps:
        assignment = owners.get(mp.id)
        owner_id = assignment.owner_id if assignment is not None else None
        owner_name = assignment.owner.name if assignment is not None and assignment.owner else None

        # Kategoriale Filter (unabhaengig von der Gruppierungs-Dimension).
        main_id = mp.location.main_location_id if mp.location is not None else None
        if filters.has_mp_selection and mp.id not in (filters.measuring_point_ids or set()):
            continue
        if not _matches(mp.kostenstelle, filters.kostenstellen):
            continue
        if not _matches(mp.location_id, filters.location_ids):
            continue
        if not _matches(main_id, filters.main_location_ids):
            continue
        if not _matches(owner_id, filters.owner_ids):
            continue
        if filters.meter_types is not None and mp.type not in filters.meter_types:
            continue

        group_key, group_label = _group_of(mp, dimension, (owner_id, owner_name))

        points = points_for_measuring_point(
            db,
            mp.id,
            granularity=granularity,
            from_date=from_date,
            to_date=to_date,
            cache=points_cache,
        )
        if granularity is None:
            # Gesamt-Modus: Intervalle taggenau auf den Zeitraum clippen (anteiliger
            # Verbrauch) statt sie ueber period_end ganz/gar-nicht zu zaehlen —
            # sonst weicht "Gesamt" von der Summe der Monats-Buckets ab.
            points = clip_consumption_to_range(points, from_date=from_date, to_date=to_date)
        else:
            points = aggregate_consumption(
                points, granularity=granularity, from_date=from_date, to_date=to_date
            )
        for p in points:
            bucket = (None, None) if granularity is None else (p.period_start, p.period_end)
            key = (
                group_key,
                group_label,
                mp.type,
                p.unit,
                direction_of(p.obis_code),
                bucket[0],
                bucket[1],
            )
            sums[key] += p.consumption

    rows = [
        GroupBucketRow(
            group_key=k[0],
            group_label=k[1],
            meter_type=k[2],
            unit=k[3],
            direction=k[4],
            period_start=k[5],
            period_end=k[6],
            consumption=v,
        )
        for k, v in sums.items()
    ]
    rows.extend(
        _virtual_rows(
            db,
            user=user,
            dimension=dimension,
            granularity=granularity,
            from_date=from_date,
            to_date=to_date,
            filters=filters,
            cache=points_cache,
        )
    )
    rows.sort(
        key=lambda r: (
            r.period_end or date.max,
            r.group_label,
            r.meter_type.value,
            r.direction,  # "bezug" vor "einspeisung"
            r.unit,
        )
    )
    return rows


def _virtual_rows(
    db: DbSession,
    *,
    user: User,
    dimension: ReportDimension,
    granularity: Granularity | None,
    from_date: date | None,
    to_date: date | None,
    filters: ReportFilter,
    cache: SourceCache | None = None,
) -> list[GroupBucketRow]:
    """Zeilen fuer virtuelle (verrechnete) Messstellen.

    Nur in der Dimension MEASURING_POINT — in Standort-/Eigentuemer-Gruppen
    wuerden die Komponenten doppelt zaehlen. Standort-, Hauptstandort- und
    ``meter_type``-Filter greifen wie bei echten MPs (vmp hat Standort und Typ;
    ohne Standort faellt sie in den "ohne ..."-Bucket). Eigentuemer und
    Kostenstelle hat eine vmp nicht — bei diesen Filtern entfallen die Zeilen.
    Bei expliziter Messstellen-Auswahl bleiben nur die gewaehlten vmps
    (``virtual_measuring_point_ids``, eigener ID-Namensraum). Richtung ist
    immer ``bezug``: die Zeile ist ein Netto-Wert, keine Einspeise-Reihe.
    """
    if dimension is not ReportDimension.MEASURING_POINT:
        return []
    if filters.owner_ids is not None or filters.kostenstellen is not None:
        return []
    rows: list[GroupBucketRow] = []
    selected_vmps = filters.virtual_measuring_point_ids or set()
    for vmp in visible_virtual_mps(db, user):
        if filters.has_mp_selection and vmp.id not in selected_vmps:
            continue
        if filters.meter_types is not None and vmp.type not in filters.meter_types:
            continue
        main_id = vmp.location.main_location_id if vmp.location is not None else None
        if not _matches(vmp.location_id, filters.location_ids):
            continue
        if not _matches(main_id, filters.main_location_ids):
            continue
        points = consumption_for_virtual_mp(
            db, vmp, granularity=granularity, from_date=from_date, to_date=to_date, cache=cache
        )
        for p in points:
            rows.append(
                GroupBucketRow(
                    group_key=vmp.id,
                    group_label=vmp.name,
                    meter_type=vmp.type,
                    unit=p.unit,
                    direction="bezug",
                    period_start=None if granularity is None else p.period_start,
                    period_end=None if granularity is None else p.period_end,
                    consumption=p.consumption,
                    is_virtual=True,
                )
            )
    return rows
