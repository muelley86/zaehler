"""Auswertungen: messstellen-uebergreifende Verbrauchs-Aggregation.

``GET /reports/aggregate`` liefert Summen je Gruppe (Kostenstelle | Eigentuemer
| Standort | Hauptstandort | Zaehlerart) ueber einen Zeitraum, optional je Bucket
(Tag/Woche/Monat/Jahr) oder als Gesamt-Summe. ``/aggregate.csv`` und
``/aggregate.xlsx`` liefern dieselbe Auswertung als Download. Alle fuer alle
angemeldeten Nutzer (kein Admin-Gate); der Recorder-MP-Zugriffsfilter greift
ueber den Service, ``partial`` markiert potenziell unvollstaendige Summen.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response

from meters.api.deps import CurrentUser, DbDep
from meters.models import MeterType, ReportDimension
from meters.schemas.common import RangeDate
from meters.schemas.report import ReportAggregateResponse, ReportRow
from meters.services.access import sees_all_measuring_points
from meters.services.consumption import Granularity
from meters.services.report_aggregation import (
    GroupBucketRow,
    ReportFilter,
    aggregate_report,
)
from meters.services.report_export import (
    XLSX_MEDIA_TYPE,
    ExportRow,
    build_export_rows,
    csv_content,
    xlsx_content,
)
from meters.services.report_meter_readings import meter_columns_for_rows

router = APIRouter(prefix="/reports", tags=["reports"])

GranularityParam = Literal["day", "week", "month", "year", "total"]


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
    from_at: RangeDate | None = Query(None),
    to_at: RangeDate | None = Query(None),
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


def _export_rows(
    db: DbDep,
    user: CurrentUser,
    dimension: ReportDimension,
    granularity: GranularityParam = "total",
    from_at: RangeDate | None = Query(None),
    to_at: RangeDate | None = Query(None),
    main_location_id: list[int] = Query(default_factory=list),
    location_id: list[int] = Query(default_factory=list),
    owner_id: list[int] = Query(default_factory=list),
    kostenstelle: list[int] = Query(default_factory=list),
    meter_type: list[MeterType] = Query(default_factory=list),
    measuring_point_id: list[int] = Query(default_factory=list),
    virtual_measuring_point_id: list[int] = Query(default_factory=list),
) -> list[ExportRow]:
    """Gemeinsame Dependency der Datei-Exporte: dieselbe Auswertung wie
    ``/aggregate``, als Exportzeilen."""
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
    return build_export_rows(
        rows, meter_cols, dimension=dimension, from_date=from_at, to_date=to_at
    )


ExportRowsDep = Annotated[list[ExportRow], Depends(_export_rows)]


@router.get("/aggregate.csv")
def aggregate_csv(rows: ExportRowsDep) -> Response:
    return Response(
        content=csv_content(rows),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="auswertung.csv"'},
    )


@router.get("/aggregate.xlsx")
def aggregate_xlsx(rows: ExportRowsDep) -> Response:
    """Wie ``/aggregate.csv``, aber als Excel-Datei: Seriennummern bleiben Text
    (Excel nullt in einer CSV alles jenseits der 15. Stelle)."""
    return Response(
        content=xlsx_content(rows),
        media_type=XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": 'attachment; filename="auswertung.xlsx"'},
    )
