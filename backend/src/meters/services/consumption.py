from __future__ import annotations

from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Literal, NamedTuple
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession
from sqlalchemy.orm import selectinload

from meters.core.config import settings
from meters.models import MeasuringPoint, PhysicalMeter, Reading, Register


@dataclass(slots=True)
class ConsumptionPoint:
    period_start: date
    period_end: date
    register_id: int
    obis_code: str
    consumption: Decimal
    unit: str


# Request-scoped Memoisierung von ``consumption_for_measuring_point`` je
# ``measuring_point_id``. Wird pro Request angelegt und durchgereicht (Dashboard,
# Reports, virtuelle MPs), damit dieselbe MP-Historie nicht mehrfach geladen wird.
PointsCache = dict[int, list["ConsumptionPoint"]]


class ReadingValue(NamedTuple):
    """Die Spalten eines Standes, die der Verbrauch braucht — ohne ORM-Objekt."""

    id: int
    reading_at: datetime
    value: Decimal


def _pairwise[T](readings: list[T]) -> Iterator[tuple[T, T]]:
    it = iter(readings)
    try:
        prev = next(it)
    except StopIteration:
        return
    for cur in it:
        yield prev, cur
        prev = cur


def local_date(dt: datetime) -> date:
    """Lokales Kalenderdatum (App-Zeitzone ``METERS_TIMEZONE``) eines in der DB
    als naive-UTC gespeicherten Zeitstempels — fuer Verbrauchs-Perioden, damit
    die Chart-X-Achse und CSV-Perioden den lokalen Tagen entsprechen.
    """
    return dt.replace(tzinfo=UTC).astimezone(ZoneInfo(settings.timezone)).date()


def rollover_span(max_value: Decimal, prev: Decimal, cur: Decimal) -> Decimal:
    """Punkt, an dem der Zaehler zwischen zwei Staenden uebergelaufen ist; 0 = kein Ueberlauf.

    Lag schon der alte Stand ueber ``max_value``, hat der Zaehler mehr Stellen als
    eingestellt (Standard: fuenf). Dann laeuft er an der naechsten Zehnerpotenz ueber.
    ``max_value=0`` schaltet die Ueberlauf-Rechnung ab.
    """
    if cur >= prev or max_value <= 0:
        return Decimal("0")
    if prev <= max_value:
        return max_value
    return Decimal(10) ** (prev.adjusted() + 1)


def consumption_for_register(
    register: Register,
    *,
    rollover_max: Decimal | None = None,
    transformer_factor: int | None = None,
    readings: Sequence[ReadingValue] | None = None,
) -> list[ConsumptionPoint]:
    """Berechnet Verbrauch zwischen aufeinanderfolgenden Readings eines Registers.

    ``transformer_factor`` (nur Strom) multipliziert die berechnete Differenz, weil
    Wandlerzähler nur den Sekundärwert anzeigen. Mathematisch identisch zu
    "Stände multiplizieren, dann Differenz". Auf Deliveries-Pfaden (Heizöl-Tank)
    nicht anwendbar — der Validator schließt das oben aus.

    ``readings`` übergibt bereits geladene Stände; sonst gilt ``register.readings``.
    """
    out: list[ConsumptionPoint] = []
    if readings is None:
        readings = [ReadingValue(r.id, r.reading_at, r.value) for r in register.readings]
    sorted_readings = sorted(readings, key=lambda r: (r.reading_at, r.id))

    if register.accepts_deliveries:
        deliveries = sorted(register.deliveries, key=lambda d: d.delivery_at)
        for prev, cur in _pairwise(sorted_readings):
            refilled = sum(
                (d.amount for d in deliveries if prev.reading_at < d.delivery_at <= cur.reading_at),
                start=Decimal("0"),
            )
            delta = prev.value + refilled - cur.value
            out.append(
                ConsumptionPoint(
                    period_start=local_date(prev.reading_at),
                    period_end=local_date(cur.reading_at),
                    register_id=register.id,
                    obis_code=register.obis_code,
                    consumption=delta,
                    unit=register.unit,
                )
            )
        return out

    rollover = rollover_max if rollover_max is not None else register.max_value
    for prev, cur in _pairwise(sorted_readings):
        delta = cur.value - prev.value + rollover_span(rollover, prev.value, cur.value)
        if transformer_factor is not None:
            delta = delta * transformer_factor
        out.append(
            ConsumptionPoint(
                period_start=local_date(prev.reading_at),
                period_end=local_date(cur.reading_at),
                register_id=register.id,
                obis_code=register.obis_code,
                consumption=delta,
                unit=register.unit,
            )
        )
    return out


# selectinload-Kette fuer eine MeasuringPoint samt der fuer die Verbrauchs-
# Berechnung noetigen Kind-Objekte. Die Staende fehlen hier bewusst: davon gibt
# es viele, sie kommen als Spalten aus ``_readings_by_register``.
_MP_LOAD_OPTIONS = (
    selectinload(MeasuringPoint.physical_meters)
    .selectinload(PhysicalMeter.registers)
    .selectinload(Register.deliveries),
)


def _readings_by_register(
    db: DbSession, measuring_point_ids: Iterable[int]
) -> dict[int, list[ReadingValue]]:
    """Staende aller Register der Messstellen in EINER Query, nach Register gruppiert."""
    rows = db.execute(
        select(Reading.register_id, Reading.id, Reading.reading_at, Reading.value)
        .join(Register, Reading.register_id == Register.id)
        .join(PhysicalMeter, Register.physical_meter_id == PhysicalMeter.id)
        .where(PhysicalMeter.measuring_point_id.in_(measuring_point_ids))
    )
    out: dict[int, list[ReadingValue]] = {}
    for register_id, reading_id, reading_at, value in rows:
        out.setdefault(register_id, []).append(ReadingValue(reading_id, reading_at, value))
    return out


def _points_for_loaded_mp(
    mp: MeasuringPoint, readings: dict[int, list[ReadingValue]]
) -> list[ConsumptionPoint]:
    """Verbrauchspunkte einer bereits (mit ``_MP_LOAD_OPTIONS``) geladenen
    MeasuringPoint und ihrer Staende aus ``_readings_by_register`` — gemeinsam
    genutzt vom Single- und vom Bulk-Loader."""
    out: list[ConsumptionPoint] = []
    for (
        meter
    ) in mp.physical_meters:  # Faktor je Geraet (seit 0035), nicht der aktuelle der Messstelle
        for register in meter.registers:
            out.extend(
                consumption_for_register(
                    register,
                    transformer_factor=meter.transformer_factor,
                    readings=readings.get(register.id, []),
                )
            )
    out.sort(key=lambda p: (p.period_end, p.obis_code))
    return out


def consumption_for_measuring_point(
    db: DbSession,
    *,
    measuring_point_id: int,
    cache: PointsCache | None = None,
) -> list[ConsumptionPoint]:
    """Aggregiert Verbrauch über alle PhysicalMeter und Register einer MeasuringPoint.

    ``cache`` (optional) memoisiert das Ergebnis je ``measuring_point_id`` für die
    Dauer EINES Requests — damit dieselbe MP-Historie nicht mehrfach geladen wird
    (z. B. eine reale MP, die auch Komponente einer virtuellen MP ist). Aufrufer
    mutieren die zurückgegebene Liste nicht.
    """
    if cache is not None and measuring_point_id in cache:
        return cache[measuring_point_id]
    mp = db.scalar(
        select(MeasuringPoint)
        .where(MeasuringPoint.id == measuring_point_id)
        .options(*_MP_LOAD_OPTIONS)
    )
    if mp is None:
        return []
    out = _points_for_loaded_mp(mp, _readings_by_register(db, [mp.id]))
    if cache is not None:
        cache[measuring_point_id] = out
    return out


def consumption_for_measuring_points(
    db: DbSession,
    measuring_point_ids: Iterable[int],
    *,
    cache: PointsCache,
) -> None:
    """Bulk-Pendant zu ``consumption_for_measuring_point``: füllt ``cache`` für
    ALLE noch fehlenden IDs mit wenigen Queries (statt einer Query je Messstelle) —
    damit die Query-Zahl nicht mit der Anzahl Messstellen skaliert. IDs, die
    bereits im ``cache`` stehen, werden nicht erneut geladen; IDs ohne
    passende MeasuringPoint bleiben unverändert (kein Eintrag)."""
    missing = [mp_id for mp_id in measuring_point_ids if mp_id not in cache]
    if not missing:
        return
    mps = db.scalars(
        select(MeasuringPoint).where(MeasuringPoint.id.in_(missing)).options(*_MP_LOAD_OPTIONS)
    )
    readings = _readings_by_register(db, missing)
    for mp in mps:
        cache[mp.id] = _points_for_loaded_mp(mp, readings)


Granularity = Literal["day", "week", "month", "year"]

FlowDirectionStr = Literal["bezug", "einspeisung"]


def direction_of(obis_code: str) -> FlowDirectionStr:
    """Einspeisung (``2.8.x``, nur Strom) vs. Bezug/Verbrauch (alles andere —
    inkl. Wasser ``water`` und user-definierter Waerme-Register). Einspeisung
    bekommt eigene Ergebniszeilen und wird nie mit Bezug summiert."""
    return "einspeisung" if obis_code.startswith("2.8.") else "bezug"


def clip_consumption_to_range(
    points: list[ConsumptionPoint],
    *,
    from_date: date | None,
    to_date: date | None,
) -> list[ConsumptionPoint]:
    """Schneidet Verbrauchs-Intervalle **taggenau** auf ``[from_date, to_date]`` zu.

    Anders als die ``period_end``-Filterung in :func:`aggregate_consumption`
    (Gesamt-Modus-Altverhalten: ein Intervall zählt ganz oder gar nicht) wird hier
    pro Intervall der anteilige Verbrauch der Tage im Bereich berechnet — lineare
    Interpolation mit derselben Tag-Zuordnung wie :func:`split_across_buckets`
    (Tag ``d`` gehört zum Intervall, wenn ``period_start < d <= period_end``).
    Damit gilt: Gesamt-Summe über einen Zeitraum == Summe der Tages-/Monats-Buckets
    desselben Zeitraums. Null-Spannen (``period_end <= period_start``) bleiben
    ungeteilt und zählen, wenn ``period_end`` im Bereich liegt.
    """

    def in_range(d: date) -> bool:
        return (from_date is None or d >= from_date) and (to_date is None or d <= to_date)

    out: list[ConsumptionPoint] = []
    for p in points:
        total_days = (p.period_end - p.period_start).days
        if total_days <= 0:
            if in_range(p.period_end):
                out.append(p)
            continue
        # Tage des Intervalls: period_start+1 .. period_end (jeweils inklusive).
        first_day = p.period_start + timedelta(days=1)
        lo = first_day if from_date is None else max(first_day, from_date)
        hi = p.period_end if to_date is None else min(p.period_end, to_date)
        overlap = (hi - lo).days + 1 if lo <= hi else 0
        if overlap <= 0:
            continue
        if overlap == total_days:
            out.append(p)
            continue
        out.append(
            ConsumptionPoint(
                # period_start bleibt exklusiv (Tag VOR dem ersten gezählten Tag),
                # konsistent zur (start, end]-Konvention der Intervalle.
                period_start=lo - timedelta(days=1),
                period_end=hi,
                register_id=p.register_id,
                obis_code=p.obis_code,
                consumption=p.consumption * overlap / total_days,
                unit=p.unit,
            )
        )
    out.sort(key=lambda p: (p.period_end, p.obis_code))
    return out


def _bucket_bounds(d: date, granularity: Granularity) -> tuple[date, date]:
    """Start-/Enddatum des Buckets, in den ``d`` fällt.

    Woche = ISO-Woche (Montag bis Sonntag). Monat/Jahr = Kalendergrenzen.
    """
    if granularity == "day":
        return d, d
    if granularity == "week":
        monday = d - timedelta(days=d.weekday())
        return monday, monday + timedelta(days=6)
    if granularity == "month":
        start = d.replace(day=1)
        nxt = date(d.year + 1, 1, 1) if d.month == 12 else date(d.year, d.month + 1, 1)
        return start, nxt - timedelta(days=1)
    return date(d.year, 1, 1), date(d.year, 12, 31)


def split_across_buckets(
    point: ConsumptionPoint, granularity: Granularity
) -> list[ConsumptionPoint]:
    """Verteilt den Verbrauch eines Ablese-Intervalls **taggenau** auf die
    Buckets, die ``(period_start, period_end]`` überspannt (lineare Interpolation
    = konstanter Tagesverbrauch). Reicht ein Intervall über eine Monatsgrenze,
    landet der Verbrauch anteilig nach Tagen in beiden Monaten — damit die
    Monats-/Tages-Diagramme korrekt bleiben.

    Liegt das Intervall ganz in einem Bucket (oder Null-Spanne, z. B. ein
    Monatsend-Wert direkt auf der Grenze), gibt es genau einen Punkt zurück
    (kein Split). Der Rundungsrest wird dem letzten Bucket zugeschlagen, sodass
    die Summe der Teilbeträge **exakt** dem Original-Verbrauch entspricht.
    """
    total_days = (point.period_end - point.period_start).days
    if total_days <= 0:
        start, end = _bucket_bounds(point.period_end, granularity)
        return [
            ConsumptionPoint(
                period_start=start,
                period_end=end,
                register_id=point.register_id,
                obis_code=point.obis_code,
                consumption=point.consumption,
                unit=point.unit,
            )
        ]

    # Von Bucket zu Bucket springen und die Tage d mit period_start < d <= period_end
    # zaehlen — nicht Tag fuer Tag, das dauert bei langen Zeitraeumen zu lange.
    buckets: list[tuple[date, date, int]] = []
    covered_until = point.period_start
    while covered_until < point.period_end:
        start, end = _bucket_bounds(covered_until + timedelta(days=1), granularity)
        last_day = min(end, point.period_end)
        buckets.append((start, end, (last_day - covered_until).days))
        covered_until = last_day

    out: list[ConsumptionPoint] = []
    allocated = Decimal("0")
    for idx, (start, end, days) in enumerate(buckets):
        if idx < len(buckets) - 1:
            amount = point.consumption * days / total_days
            allocated += amount
        else:
            # Letzter Bucket bekommt den Rest -> Summe exakt erhalten.
            amount = point.consumption - allocated
        out.append(
            ConsumptionPoint(
                period_start=start,
                period_end=end,
                register_id=point.register_id,
                obis_code=point.obis_code,
                consumption=amount,
                unit=point.unit,
            )
        )
    return out


def aggregate_consumption(
    points: list[ConsumptionPoint],
    *,
    granularity: Granularity | None,
    from_date: date | None,
    to_date: date | None,
) -> list[ConsumptionPoint]:
    """Filtert Verbrauchs-Punkte nach Zeitraum und aggregiert sie je Granularität.

    Bei ``granularity is None`` werden die über ``period_end`` gefilterten
    Rohpunkte zurückgegeben (rückwärtskompatibel). Andernfalls wird jeder Punkt
    **taggenau** auf den Zeitraum zugeschnitten, über :func:`split_across_buckets`
    auf die überspannten Buckets verteilt (lineare Interpolation; Intervalle
    innerhalb eines Buckets bzw. Null-Spannen bleiben ungeteilt) und der Verbrauch
    je ``(obis_code, unit, bucket)`` summiert. Angebrochene Buckets am Rand tragen
    den Zeitraum als Grenze (10. bis 20.02. statt 01. bis 29.02.). ``register_id`` im
    aggregierten Punkt ist nur repräsentativ (erster Beitrag).

    Monats-Buckets als Eingabe sind nur zulässig, wenn der Zeitraum ganze Monate
    umfasst (siehe ``consumption_source.source_for``).
    """
    if granularity is None:
        filtered = [
            p
            for p in points
            if (from_date is None or p.period_end >= from_date)
            and (to_date is None or p.period_end <= to_date)
        ]
        filtered.sort(key=lambda p: (p.period_end, p.obis_code))
        return filtered

    buckets: dict[tuple[str, str, date, date], ConsumptionPoint] = {}
    for p in clip_consumption_to_range(points, from_date=from_date, to_date=to_date):
        for sp in split_across_buckets(p, granularity):
            if from_date is not None:
                sp.period_start = max(sp.period_start, from_date)
            if to_date is not None:
                sp.period_end = min(sp.period_end, to_date)
            key = (sp.obis_code, sp.unit, sp.period_start, sp.period_end)
            existing = buckets.get(key)
            if existing is None:
                buckets[key] = sp
            else:
                existing.consumption += sp.consumption
    out = list(buckets.values())
    out.sort(key=lambda p: (p.period_end, p.obis_code))
    return out
