/**
 * Regeln der Monatstabelle: aus den Dashboard-Daten entstehen Gruppen, Zeilen
 * und Zellzustände. Die API liefert volle Monatsgrenzen, auch wenn nur Teile
 * abgedeckt sind — deshalb entscheidet die letzte Ablesung (L).
 */

import type {
  ConsumptionPoint,
  DashboardMeasuringPoint,
  DashboardVirtualMeasuringPoint,
  FlowDirection,
  MeterType,
} from '@/lib/types';

import { compareNames, isItemDue } from './dueOrder';
import { dayKey, monthKey, type MonthSpan } from './monthWindow';

export type OverviewItem = DashboardMeasuringPoint & { pending_reading_at: string | null };
export type CellState = 'full' | 'partial' | 'gap' | 'open' | 'pending' | 'none' | 'unloaded';

export interface MonthCell {
  month: string;
  state: CellState;
  value: number | null;
  share: number | null;
}

export interface MonthRow {
  key: string;
  mpId: number;
  virtual: boolean;
  name: string;
  type: MeterType;
  unit: string;
  direction: FlowDirection;
  due: boolean;
  lastReadingAt: string | null;
  gapMonth: string | null; // letzter abgeschlossener Monat im Band oder in den offenen Zellen
  cells: MonthCell[];
  /** Summe des Zeitraums, auch über nicht gezeigte Monate; null = kein Wert. */
  total: number | null;
}

export interface MonthGroup {
  key: string;
  label: string;
  rows: MonthRow[];
}

const FEED_IN_PREFIX = '2.8.';
const NO_LOCATION_LABEL = 'Ohne Standort';
export const VIRTUAL_LABEL = 'Verrechnet';
/** Summen dienen nur der Anzeige; so fallen Fließkomma-Reste weg. */
const ROUNDING_FACTOR = 1e6;

const rounded = (value: number): number => Math.round(value * ROUNDING_FACTOR) / ROUNDING_FACTOR;

interface Channel {
  unit: string;
  direction: FlowDirection;
  active: boolean; // false = nur noch Verbrauch eines ausgebauten Zählers
  values: Map<string, number>;
}

export const directionOf = (obis: string): FlowDirection =>
  obis.startsWith(FEED_IN_PREFIX) ? 'einspeisung' : 'bezug';

/** Eine Zeile je Einheit und Richtung — aus aktiven Registern UND Verbrauch. */
function channelsOf(
  registers: { obis_code: string; unit: string }[],
  consumption: ConsumptionPoint[],
): Channel[] {
  const channels = new Map<string, Channel>();
  const channel = (obis: string, unit: string, active: boolean): Channel => {
    const direction = directionOf(obis);
    const key = `${direction}|${unit}`;
    const found = channels.get(key) ?? {
      unit,
      direction,
      active,
      values: new Map<string, number>(),
    };
    channels.set(key, found);
    return found;
  };
  for (const r of registers) channel(r.obis_code, r.unit, true);
  for (const p of consumption) {
    const { values } = channel(p.obis_code, p.unit, false);
    const month = p.period_start.slice(0, 7);
    values.set(month, rounded((values.get(month) ?? 0) + Number(p.consumption)));
  }
  // Auch ohne Register und Werte bleibt die Messstelle sichtbar.
  if (channels.size === 0) channel('', '', false);
  return [...channels.values()].sort(
    (a, b) => compareNames(a.direction, b.direction) || compareNames(a.unit, b.unit),
  );
}

function monthEnd(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return dayKey(new Date(year!, number!, 0));
}

interface ItemContext {
  lastDay: string | null; // L als lokaler Tag
  pendingMonth: string | null;
  lastValueMonth: string | null;
  currentMonth: string;
  due: boolean;
}

function contextOf(item: OverviewItem, now: Date, due: boolean): ItemContext {
  const { last_reading_at: last, pending_reading_at: pending } = item;
  const months = item.consumption.map((p) => p.period_start.slice(0, 7)).sort();
  return {
    lastDay: last === null ? null : dayKey(new Date(last)),
    pendingMonth: pending === null ? null : monthKey(new Date(pending)),
    lastValueMonth: months.at(-1) ?? null,
    currentMonth: monthKey(now),
    due,
  };
}

/** Liegt der Monat ohne Wert hinter allem, was abgelesen ist? */
function isAfterData(month: string, ctx: ItemContext): boolean {
  if (ctx.lastDay !== null) return month > ctx.lastDay.slice(0, 7);
  if (ctx.lastValueMonth !== null) return month > ctx.lastValueMonth;
  // Nie abgelesen: ab dem ausstehenden Stand, sonst nur der laufende Monat.
  return month >= (ctx.pendingMonth ?? ctx.currentMonth);
}

function stateOf(month: string, hasValue: boolean, ctx: ItemContext): CellState {
  if (hasValue) {
    return ctx.lastDay === null || ctx.lastDay >= monthEnd(month) ? 'full' : 'partial';
  }
  if (month > ctx.currentMonth || !isAfterData(month, ctx)) return 'none';
  if (ctx.pendingMonth !== null && month <= ctx.pendingMonth) return 'pending';
  return ctx.due ? 'gap' : 'open';
}

function cellsOf(
  months: string[],
  values: Map<string, number>,
  state: (month: string, hasValue: boolean) => CellState,
): MonthCell[] {
  const max = Math.max(0, ...months.map((m) => values.get(m) ?? 0));
  return months.map((month) => {
    const value = values.get(month) ?? null;
    const cellState = state(month, value !== null);
    const share =
      cellState === 'full' && value !== null ? (max > 0 ? Math.max(0, value) / max : 0) : null;
    return { month, state: cellState, value, share };
  });
}

const spanOf = (months: string[]): MonthSpan => ({
  first: months[0] ?? '',
  last: months.at(-1) ?? '',
});

function totalOf(values: Map<string, number>, { first, last }: MonthSpan): number | null {
  const inSpan = [...values].filter(([month]) => month >= first && month <= last);
  return inSpan.length === 0 ? null : rounded(inSpan.reduce((sum, [, value]) => sum + value, 0));
}

function gapMonthOf(cells: MonthCell[], currentMonth: string): string | null {
  const closed = cells.filter(
    (c) => c.month < currentMonth && (c.state === 'gap' || c.state === 'open'),
  );
  return closed.at(-1)?.month ?? null;
}

export interface RowOptions {
  /** Dieselbe Regel wie im Kopf der Übersicht (`useOpenPoints`); ohne Angabe nach Ablesung. */
  isDue?: (item: OverviewItem) => boolean;
  /** `false`: Die Verbräuche fehlen nur, weil die Übersicht nicht geladen ist. */
  loaded?: boolean;
  /** Was die Summe zählt; ohne Angabe die gezeigten Monate. */
  span?: MonthSpan;
}

export function itemRows(
  item: OverviewItem,
  months: string[],
  now: Date,
  { isDue = (one) => isItemDue(one, now), loaded = true, span = spanOf(months) }: RowOptions = {},
): MonthRow[] {
  const ctx = contextOf(item, now, isDue(item));
  const unknown = (state: CellState): CellState =>
    state === 'none' && !loaded ? 'unloaded' : state;
  return channelsOf(item.registers, item.consumption).map(({ unit, direction, active, values }) => {
    const cells = cellsOf(months, values, (month, hasValue) =>
      // Ohne aktives Register lässt sich nichts nachtragen.
      unknown(hasValue || active ? stateOf(month, hasValue, ctx) : 'none'),
    );
    return {
      key: `mp-${item.id}-${direction}-${unit}`,
      mpId: item.id,
      virtual: false,
      name: item.name,
      type: item.type,
      unit,
      direction,
      due: active && ctx.due,
      lastReadingAt: item.last_reading_at,
      gapMonth: gapMonthOf(cells, ctx.currentMonth),
      cells,
      total: totalOf(values, span),
    };
  });
}

function virtualRows(
  item: DashboardVirtualMeasuringPoint,
  months: string[],
  span: MonthSpan,
): MonthRow[] {
  return channelsOf([], item.consumption).map(({ unit, direction, values }) => ({
    key: `virtual-${item.id}-${direction}-${unit}`,
    mpId: item.id,
    virtual: true,
    name: item.name,
    type: item.type,
    unit,
    direction,
    due: false,
    lastReadingAt: null,
    gapMonth: null,
    cells: cellsOf(months, values, (_, hasValue) => (hasValue ? 'full' : 'none')),
    total: totalOf(values, span),
  }));
}

export const byName = <T extends { name: string }>(items: T[]): T[] =>
  [...items].sort((a, b) => compareNames(a.name, b.name));

export interface LocationGroup {
  key: string;
  label: string;
  items: OverviewItem[];
}

/** Nach Zählerstandort, „Ohne Standort“ zuletzt; darin nach Name. */
export function groupByLocation(items: OverviewItem[]): LocationGroup[] {
  const groups = new Map<number | null, { name: string | null; items: OverviewItem[] }>();
  for (const item of items) {
    const group = groups.get(item.location_id) ?? { name: item.location_name, items: [] };
    groups.set(item.location_id, { ...group, items: [...group.items, item] });
  }
  return [...groups.entries()]
    .sort(([, a], [, b]) => compareNames(a.name, b.name))
    .map(([id, group]) => ({
      key: `location-${id ?? 'none'}`,
      label: group.name ?? NO_LOCATION_LABEL,
      items: byName(group.items),
    }));
}

export function buildMonthGroups(
  items: OverviewItem[],
  virtual: DashboardVirtualMeasuringPoint[],
  months: string[],
  now: Date,
  options: RowOptions = {},
): MonthGroup[] {
  const groups = groupByLocation(items).map(({ key, label, items: located }) => ({
    key,
    label,
    rows: located.flatMap((item) => itemRows(item, months, now, options)),
  }));
  if (virtual.length === 0) return groups;
  const rows = byName(virtual).flatMap((item) =>
    virtualRows(item, months, options.span ?? spanOf(months)),
  );
  return [...groups, { key: 'virtual', label: VIRTUAL_LABEL, rows }];
}

const wholeFmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const decimalFmt = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Ab hier ergäbe eine Nachkommastelle gerundet „100,0“. */
const WHOLE_FROM = 99.95;
/** Darunter ergäbe sie null, bei negativen Werten „-0,0“. */
const ZERO_BELOW = 0.05;

/** Ab 100 ohne, darunter mit einer Nachkommastelle; es zählt der angezeigte Wert. */
export function formatCell(value: number): string {
  const size = Math.abs(value);
  if (size >= WHOLE_FROM) return wholeFmt.format(value);
  return decimalFmt.format(size < ZERO_BELOW ? 0 : value);
}
