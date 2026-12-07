"""Auswertungen: messstellen-uebergreifende Verbrauchs-Aggregation.

``GET /reports/aggregate`` liefert Summen je Gruppe (Kostenstelle | Eigentuemer
| Standort | Hauptstandort | Zaehlerart) ueber einen Zeitraum, optional je Bucket
(Tag/Woche/Monat/Jahr) oder als Gesamt-Summe. ``/aggregate.csv`` liefert dieselbe
Auswertung als CSV-Download. Beide fuer alle angemeldeten Nutzer (kein Admin-Gate);
der Recorder-MP-Zugriffsfilter greift ueber den Service, ``partial`` markiert
potenziell unvollstaendige Summen.
"""

from __future__ import annotations

import csv
import io
from datetime import date
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse

from meters.api.deps import CurrentUser, DbDep
from meters.models import MeterType, ReportDimension
from meters.schemas.common import csv_guard_formula, format_decimal_de
from meters.schemas.report import ReportAggregateResponse, ReportRow
from meters.services.access import sees_all_measuring_points
from meters.services.consumption import Granularity
from meters.services.report_aggregation import (
    METER_TYPE_LABELS,
    GroupBucketRow,
    ReportFilter,
    aggregate_report,
)
from meters.services.report_meter_readings import meter_columns_for_rows

router = APIRouter(prefix="/reports", tags=["reports"])

GranularityParam = Literal["day", "week", "month", "year", "total"]

_DIMENSION_LABELS: dict[ReportDimension, str] = {
    ReportDimension.KOSTENSTELLE: "Kostenstelle",
    ReportDimension.OWNER: "Eigentümer",
    ReportDimension.LOCATION: "Standort",
    ReportDimension.MAIN_LOCATION: "Hauptstandort",
    ReportDimension.METER_TYPE: "Zählerart",
    ReportDimension.MEASURING_POINT: "Messstelle",
}


def _de_date(d: date | None) -> str:
    """Datum als TT.MM.JJJJ fuer das deutsche Excel-CSV; ``None`` -> Leerstring."""
    return d.strftime("%d.%m.%Y") if d else ""


def _de_decimal(value: Decimal | None) -> str:
    """Decimal im deutschen Excel-Format; ``None`` -> Leerstring."""
    return format_decimal_de(value) if value is not None else ""


def _to_filter(
    main_location_id: list[int],
    location_id: list[int],
    owner_id: list[int],
    kostenstelle: list[int],
    meter_type: list[MeterType],
    measuring_point_id: list[int],
    virtual_measuring_point_id: list[int],
) -> ReportFilter:
    """Wiederholbare Query-Parameter -> ReportFilter. Leere Liste = kein Filter.
    Der "ohne ..."-Bucket erscheint unverfiltert automatisch (NULL-im-Filter wird
    ueber die Query-API in V1 nicht angeboten)."""
    return ReportFilter(
        main_location_ids=set(main_location_id) if main_location_id else None,
        location_ids=set(location_id) if location_id else None,
        owner_ids=set(owner_id) if owner_id else None,
        kostenstellen=set(kostenstelle) if kostenstelle else None,
        meter_types=set(meter_type) if meter_type else None,
        measuring_point_ids=set(measuring_point_id) if measuring_point_id else None,
        virtual_measuring_point_ids=(
            set(virtual_measuring_point_id) if virtual_measuring_point_id else None
        ),
    )


def _run(
    db: DbDep,
    user: CurrentUser,
    dimension: ReportDimension,
    granularity: GranularityParam,
    from_at: date | None,
    to_at: date | None,
    filters: ReportFilter,
) -> list[GroupBucketRow]:
    gran: Granularity | None = None if granularity == "total" else granularity
    return aggregate_report(
        db,
        user=user,
        dimension=dimension,
        granularity=gran,
        from_date=from_at,
        to_date=to_at,
        filters=filters,
    )


@router.get("/aggregate", response_model=ReportAggregateResponse)
def aggregate(
    db: DbDep,
    user: CurrentUser,
    dimension: ReportDimension,
    granularity: GranularityParam = "total",
    from_at: date | None = Query(None),
    to_at: date | None = Query(None),
    main_location_id: list[int] = Query(default_factory=list),
    location_id: list[int] = Query(default_factory=list),
    owner_id: list[int] = Query(default_factory=list),
    kostenstelle: list[int] = Query(default_factory=list),
    meter_type: list[MeterType] = Query(default_factory=list),
    measuring_point_id: list[int] = Query(default_factory=list),
    virtual_measuring_point_id: list[int] = Query(default_factory=list),
) -> ReportAggregateResponse:
    filters = _to_filter(
        main_location_id,
        location_id,
        owner_id,
        kostenstelle,
        meter_type,
        measuring_point_id,
        virtual_measuring_point_id,
    )
    rows = _run(db, user, dimension, granularity, from_at, to_at, filters)
    return ReportAggregateResponse(
        dimension=dimension,
        granularity=granularity,
        from_date=from_at,
        to_date=to_at,
        partial=not sees_all_measuring_points(user),
        rows=[ReportRow.model_validate(r) for r in rows],
    )


@router.get("/aggregate.csv")
def aggregate_csv(
    db: DbDep,
    user: CurrentUser,
    dimension: ReportDimension,
    granularity: GranularityParam = "total",
    from_at: date | None = Query(None),
    to_at: date | None = Query(None),
    main_location_id: list[int] = Query(default_factory=list),
    location_id: list[int] = Query(default_factory=list),
    owner_id: list[int] = Query(default_factory=list),
    kostenstelle: list[int] = Query(default_factory=list),
    meter_type: list[MeterType] = Query(default_factory=list),
    measuring_point_id: list[int] = Query(default_factory=list),
    virtual_measuring_point_id: list[int] = Query(default_factory=list),
) -> StreamingResponse:
    filters = _to_filter(
        main_location_id,
        location_id,
        owner_id,
        kostenstelle,
        meter_type,
        measuring_point_id,
        virtual_measuring_point_id,
    )
    rows = _run(db, user, dimension, granularity, from_at, to_at, filters)
    # Nur im Export: Seriennummer + Staende an den Periodengrenzen, damit sich
    # der Verbrauch nachrechnen laesst (befuellt nur bei Dimension Messstelle).
    meter_cols = meter_columns_for_rows(
        db, rows, dimension=dimension, from_date=from_at, to_date=to_at
    )

    buffer = io.StringIO()
    # Semikolon-Delimiter + Komma-Dezimal + deutsche Daten + UTF-8-BOM: das CSV
    # wird in Excel/LibreOffice (DE-Locale) geöffnet; siehe schemas.common.
    writer = csv.writer(buffer, delimiter=";", lineterminator="\n")
    writer.writerow(
        [
            "Dimension",
            "Gruppe",
            "Gruppen_ID",
            "Seriennummer",
            "Zählerart",
            "Richtung",
            "Einheit",
            "Periode_von",
            "Periode_bis",
            "Wandlerfaktor",
            "Zählerstand_Beginn",
            "Zählerstand_Ende",
            "Verbrauch",
        ]
    )
    dim_label = _DIMENSION_LABELS[dimension]
    for r, m in zip(rows, meter_cols, strict=True):
        writer.writerow(
            [
                dim_label,
                csv_guard_formula(r.group_label),
                # group_key traegt die ID der Dimension: bei Messstelle die MP-ID
                # (stabiler PK, Match-Key fuer externe Import-Blaetter), bei
                # Zaehlerart leer (dort gibt es keinen Schluessel). Virtuelle
                # Messstellen bekommen ein V-Praefix — ihr Key-Namensraum ist
                # von echten MP-IDs getrennt.
                (f"V{r.group_key}" if r.is_virtual else str(r.group_key))
                if r.group_key is not None
                else "",
                csv_guard_formula(m.serial_number),
                METER_TYPE_LABELS[r.meter_type],
                # Einspeisung (2.8.x) ist eine eigene Zeile, nie mit Bezug summiert.
                "Einspeisung" if r.direction == "einspeisung" else "Bezug",
                csv_guard_formula(r.unit),
                # Bucket-Modi tragen die Bucket-Grenzen je Zeile; im Gesamt-Modus
                # (keine Buckets) auf den gewaehlten Zeitraum (from_at/to_at)
                # zurueckfallen, sonst blieben die Perioden-Spalten leer.
                _de_date(r.period_start or from_at),
                _de_date(r.period_end or to_at),
                # Staende wie am Display; Verbrauch = (Ende - Beginn) x Faktor.
                str(m.transformer_factor) if m.transformer_factor is not None else "",
                _de_decimal(m.start_value),
                _de_decimal(m.end_value),
                format_decimal_de(r.consumption),
            ]
        )
    # BOM voranstellen, sonst rät deutsches Excel auf Windows-1252 -> Umlaut-Müll.
    return StreamingResponse(
        iter(["﻿" + buffer.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="auswertung.csv"'},
    )
