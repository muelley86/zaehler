/**
 * Balken je Monat in „Verbrauch“. Die API nennt nur Monate, für die es Ablesungen
 * gibt; eine 0 ist also gemessen. Monate ohne Wert ergänzt erst `withGaps`, als
 * `null`: Eine 0 hieße fälschlich „nichts verbraucht“.
 */

import { directionOf } from '@/features/overview/monthTable';
import { TYPE_ORDER } from '@/lib/meterLabels';
import type { DashboardMeasuringPoint, FlowDirection, MeterType } from '@/lib/types';

export interface MonthlyGroup {
  unit: string;
  direction: FlowDirection;
  months: { month: string; value: number }[];
}

export interface MonthBar {
  month: string;
  /** null = keine Daten. */
  value: number | null;
}

const MONTHS_PER_YEAR = 12;
/** Längere Zeiträume (auch halb getippte Jahre) zeigen nur die Spanne mit Werten. */
const MAX_AXIS_MONTHS = 120;

/** Zählerarten der Auswahl in fester Reihenfolge. */
export function presentTypes(items: DashboardMeasuringPoint[]): MeterType[] {
  return TYPE_ORDER.filter((type) => items.some((item) => item.type === type));
}

/** Je Einheit und Richtung eine Gruppe, Bezug zuerst. */
export function monthlyByType(items: DashboardMeasuringPoint[], type: MeterType): MonthlyGroup[] {
  const groups = new Map<
    string,
    { unit: string; direction: FlowDirection; sums: Map<string, number> }
  >();
  for (const point of items.filter((item) => item.type === type).flatMap((i) => i.consumption)) {
    const value = Number(point.consumption);
    if (Number.isNaN(value)) continue;
    const direction = directionOf(point.obis_code);
    const key = `${direction}|${point.unit}`;
    const group = groups.get(key) ?? { unit: point.unit, direction, sums: new Map() };
    const month = point.period_start.slice(0, 7);
    group.sums.set(month, (group.sums.get(month) ?? 0) + value);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort(
      (a, b) => a.direction.localeCompare(b.direction, 'de') || a.unit.localeCompare(b.unit, 'de'),
    )
    .map(({ unit, direction, sums }) => ({
      unit,
      direction,
      months: [...sums]
        .map(([month, value]) => ({ month, value }))
        .sort((a, b) => (a.month < b.month ? -1 : 1)),
    }));
}

function monthIndex(month: string): number {
  const [year, number] = month.split('-').map(Number);
  return year! * MONTHS_PER_YEAR + number! - 1;
}

const monthAt = (index: number): string =>
  `${Math.floor(index / MONTHS_PER_YEAR)}-${String((index % MONTHS_PER_YEAR) + 1).padStart(2, '0')}`;

/** Gemeinsame Monate aller Gruppen: der Zeitraum, bei offenen Enden bis zu den Werten. */
export function monthAxis(
  from: string | null,
  to: string | null,
  groups: MonthlyGroup[],
): string[] {
  const present = groups.flatMap((group) => group.months.map(({ month }) => monthIndex(month)));
  if (present.length === 0) return [];
  const first = Math.min(...present);
  const last = Math.max(...present);
  const start = from ? monthIndex(from) : first;
  const end = to ? monthIndex(to) : last;
  const [a, b] = end - start < MAX_AXIS_MONTHS ? [start, end] : [first, last];
  return Array.from({ length: b - a + 1 }, (_, i) => monthAt(a + i));
}

export function withGaps(months: MonthlyGroup['months'], axis: string[]): MonthBar[] {
  const values = new Map(months.map(({ month, value }) => [month, value]));
  return axis.map((month) => ({ month, value: values.get(month) ?? null }));
}
