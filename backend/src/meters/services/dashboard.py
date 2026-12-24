"""Perioden-Totals fuer das Dashboard: Summe je ``(obis_code, unit)`` fuer den
gewaehlten Zeitraum und die passende Vorperiode.

Zwei Eigenschaften machen die Zahlen im Dashboard vergleichbar:

* **Taggenau** — ein Ablese-Intervall, das nur teilweise im Zeitraum liegt,
  zaehlt anteilig (dieselbe lineare Interpolation wie die Buckets, siehe
  ``consumption.clip_consumption_to_range`` / ``split_across_buckets``).
* **Gleich lang** — ist der Zeitraum erst bis zu einem Tag abgelesen (laufender
  Monat), endet auch die Vorperiode am entsprechenden Tag, siehe
  :func:`shorten_previous`. Sonst staenden zehn Tage gegen einen ganzen Monat.

Mit Zeitraum wird immer aus den Roh-Intervallen gerechnet: nur sie kennen den
letzten abgelesenen Tag. Ohne Zeitraum genuegt die Quelle der Granularitaet.
"""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session as DbSession

from meters.models import VirtualMeasuringPoint
from meters.services.consumption import (
    ConsumptionPoint,
    FlowDirectionStr,
    Granularity,
    clip_consumption_to_range,
    direction_of,
)
from meters.services.consumption_source import SourceCache, points_for_measuring_point
from meters.services.virtual_measuring_point import VIRTUAL_OBIS_CODE


@dataclass(frozen=True, slots=True)
class DateRange:
    """Geschlossener Datumsbereich — ``start`` und ``end`` sind inklusiv."""

    start: date
    end: date


TotalsKey = tuple[str, str]  # (obis_code, unit)


@dataclass(slots=True)
class PeriodTotal:
    """Eine Ergebniszeile: Verbrauch im Zeitraum und in der Vorperiode.

    ``None`` heisst "kein Intervall deckt diese Periode" — bewusst
    unterschieden von ``0`` (gemessen, aber kein Verbrauch).
    ``previous_shortened``: die Vorperiode umfasst nur den Abschnitt, der dem
    schon abgelesenen Teil des Zeitraums entspricht."""

    obis_code: str
    unit: str
    direction: FlowDirectionStr
    current: Decimal | None
    previous: Decimal | None
    previous_shortened: bool = False


def _last_day_of_month(d: date) -> date:
    nxt = date(d.year + 1, 1, 1) if d.month == 12 else date(d.year, d.month + 1, 1)
    return nxt - timedelta(days=1)


def _month_index(d: date) -> int:
    """Fortlaufende Monatsnummer — macht Monats-Differenzen zu simpler Arithmetik."""
    return d.year * 12 + (d.month - 1)


def _shift_months(d: date, months: int) -> date:
    """Monatserster des um ``months`` Monate zurueckliegenden Monats."""
    idx = _month_index(d) - months
    return date(idx // 12, idx % 12 + 1, 1)


def is_month_aligned(rng: DateRange) -> bool:
    """Deckt ``rng`` ganze Kalendermonate ab (Monatserster bis Monatsletzter)?"""
    return rng.start.day == 1 and rng.end == _last_day_of_month(rng.end)


def previous_range(rng: DateRange) -> DateRange:
    """Die zu ``rng`` passende Vorperiode.

    Monatsaligned: um dieselbe Anzahl GANZER Monate zurueck — damit ein
    Monatsvergleich nicht an unterschiedlich langen Monaten scheitert
    (Maerz 1.-31. vergleicht gegen Februar 1.-28.). Sonst: gleiche Anzahl
    Tage, endend am Tag vor ``rng.start``.
    """
    if is_month_aligned(rng):
        months = _month_index(rng.end) - _month_index(rng.start) + 1
        return DateRange(
            start=_shift_months(rng.start, months),
            end=_last_day_of_month(_shift_months(rng.end, months)),
        )
    length = (rng.end - rng.start).days + 1
    end = rng.start - timedelta(days=1)
    return DateRange(start=end - timedelta(days=length - 1), end=end)


def shorten_previous(rng: DateRange, prev: DateRange, covered_until: date) -> DateRange:
    """Kuerzt ``prev`` auf den Abschnitt, der ``rng.start`` bis ``covered_until``
    entspricht: bei ganzen Monaten bis zum selben Kalendertag (Monatsletzter
    bleibt Monatsletzter), sonst gleich viele Tage ab Beginn."""
    if covered_until >= rng.end:
        return prev
    if is_month_aligned(rng):
        months = _month_index(rng.start) - _month_index(prev.start)
        month_end = _last_day_of_month(_shift_months(covered_until, months))
        if covered_until == _last_day_of_month(covered_until):
            end = month_end
        else:
            end = month_end.replace(day=min(covered_until.day, month_end.day))
    else:
        end = prev.start + (covered_until - rng.start)
    return DateRange(start=prev.start, end=end)


def range_total(points: list[ConsumptionPoint], rng: DateRange | None) -> dict[TotalsKey, Decimal]:
    """Taggenaue Summe je ``(obis_code, unit)`` fuer ``rng`` (``None`` = alles).
    Keys ohne Beitrag fehlen im Ergebnis — der Aufrufer macht daraus ``None``."""
    selected = clip_consumption_to_range(
        points,
        from_date=rng.start if rng is not None else None,
        to_date=rng.end if rng is not None else None,
    )
    out: dict[TotalsKey, Decimal] = {}
    for p in selected:
        key = (p.obis_code, p.unit)
        out[key] = out.get(key, Decimal("0")) + p.consumption
    return out


def merge_totals(
    current: dict[TotalsKey, Decimal],
    previous: dict[TotalsKey, Decimal] | None,
    shortened: Collection[TotalsKey] = (),
) -> list[PeriodTotal]:
    """Fuehrt beide Perioden zu einer Zeile je Key zusammen (Union, sortiert).

    ``previous is None`` = es gibt keine Vorperiode (offener Zeitraum); fehlt
    nur der Key, hatte die Vorperiode keine Daten. Beides wird zu ``None``.
    """
    keys = set(current) | (set(previous) if previous is not None else set())
    return [
        PeriodTotal(
            obis_code=obis_code,
            unit=unit,
            direction=direction_of(obis_code),
            current=current.get((obis_code, unit)),
            previous=None if previous is None else previous.get((obis_code, unit)),
            previous_shortened=(obis_code, unit) in shortened,
        )
        for obis_code, unit in sorted(keys)
    ]


def period_totals(
    points: list[ConsumptionPoint], rng: DateRange | None, prev: DateRange | None
) -> list[PeriodTotal]:
    """Totals beider Perioden aus den Roh-Intervallen. Die Vorperiode wird je
    ``(obis_code, unit)`` auf den aktuell abgelesenen Abschnitt gekuerzt."""
    current = range_total(points, rng)
    if rng is None or prev is None:
        return merge_totals(current, None)
    covered_until: dict[TotalsKey, date] = {}
    for p in clip_consumption_to_range(points, from_date=rng.start, to_date=rng.end):
        key = (p.obis_code, p.unit)
        covered_until[key] = max(covered_until.get(key, p.period_end), p.period_end)
    previous = range_total(points, prev)
    shortened: set[TotalsKey] = set()
    for key, last_day in covered_until.items():
        comparable = shorten_previous(rng, prev, last_day)
        if comparable == prev or key not in previous:
            continue
        shortened.add(key)
        own = [p for p in points if (p.obis_code, p.unit) == key]
        total = range_total(own, comparable).get(key)
        if total is None:
            del previous[key]
        else:
            previous[key] = total
    return merge_totals(current, previous, shortened)


def _points(
    db: DbSession,
    measuring_point_id: int,
    *,
    granularity: Granularity | None,
    rng: DateRange | None,
    cache: SourceCache,
) -> list[ConsumptionPoint]:
    """Vom Aufrufer vorgewaermte Punkte — mit Zeitraum immer die Roh-Intervalle."""
    return points_for_measuring_point(
        db, measuring_point_id, granularity=granularity if rng is None else None, cache=cache
    )


def totals_for_measuring_point(
    db: DbSession,
    measuring_point_id: int,
    *,
    granularity: Granularity | None,
    rng: DateRange | None,
    prev: DateRange | None,
    cache: SourceCache,
) -> list[PeriodTotal]:
    """Totals einer realen Messstelle."""
    points = _points(db, measuring_point_id, granularity=granularity, rng=rng, cache=cache)
    return period_totals(points, rng, prev)


def totals_for_virtual_mp(
    db: DbSession,
    vmp: VirtualMeasuringPoint,
    *,
    granularity: Granularity | None,
    rng: DateRange | None,
    prev: DateRange | None,
    cache: SourceCache,
) -> list[PeriodTotal]:
    """Netto-Totals einer virtuellen (verrechneten) Messstelle je Einheit — duerfen
    negativ sein. Es gibt kein Quell-Register, der Key ist ``("virtual", unit)``.

    Jede Komponente bringt ihre eigene, passend gekuerzte Vorperiode mit. Eine
    Komponente ohne aktuellen Wert fehlt im Netto-Wert und zaehlt deshalb auch
    in der Vorperiode nicht."""
    current: dict[TotalsKey, Decimal] = {}
    previous: dict[TotalsKey, Decimal] = {}
    shortened: set[TotalsKey] = set()
    for comp in vmp.components:
        points = [
            p
            for p in _points(
                db, comp.measuring_point_id, granularity=granularity, rng=rng, cache=cache
            )
            if direction_of(p.obis_code) == comp.direction.value
        ]
        for row in period_totals(points, rng, prev):
            if row.current is None:
                continue
            key = (VIRTUAL_OBIS_CODE, row.unit)
            current[key] = current.get(key, Decimal("0")) + comp.sign * row.current
            if row.previous_shortened:
                shortened.add(key)
            if row.previous is not None:
                previous[key] = previous.get(key, Decimal("0")) + comp.sign * row.previous
    return merge_totals(current, previous if prev is not None else None, shortened)
