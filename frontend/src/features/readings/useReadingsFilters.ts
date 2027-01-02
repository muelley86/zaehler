/** Filter der Erfassungsliste: gemerkte Werte, Link-Parameter, Marken und die Abfrage dazu. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import type { ActiveFilter } from '@/components/ui';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { localInputToIso } from '@/lib/format';
import { TYPE_LABELS } from '@/lib/meterLabels';
import type { MeasuringPointRead, MeterType } from '@/lib/types';
import { setCodec, stringCodec, useStickyState } from '@/lib/useStickyState';

import { codeLabel, type RegisterIndex } from './entryItems';
import type { ItemKind, ReadingsListSnapshot } from './readingsListCache';

const NS = 'filters.readings.';
const SEARCH_DELAY_MS = 250;

export const KIND_LABELS: Record<ItemKind, string> = {
  reading: 'Erfassungen',
  correction: 'Bestandskorrekturen',
  delivery: 'Lieferungen',
};

const isNumber = (x: unknown): x is number => typeof x === 'number';
const isString = (x: unknown): x is string => typeof x === 'string';
// Codecs als Modul-Konstanten, damit ihre Referenzen stabil sind.
const LOCATION_CODEC = setCodec((x: unknown): x is number | null => x === null || isNumber(x));
const TYPE_CODEC = setCodec(
  (x: unknown): x is MeterType => isString(x) && Object.hasOwn(TYPE_LABELS, x),
);
const MP_CODEC = setCodec(isNumber);
const OBIS_CODEC = setCodec(isString);
const KIND_CODEC = setCodec(
  (x: unknown): x is ItemKind => isString(x) && Object.hasOwn(KIND_LABELS, x),
);

export type ReadingsFilterValues = ReadingsListSnapshot['filters'];
/** Baut die Abfrage für `/entries`. Eine neue Referenz heißt: andere Filter. */
export type BuildQuery = (cursor: string | null, limit: number) => string;

const EMPTY: ReadingsFilterValues = {
  location: new Set(),
  type: new Set(),
  mp: new Set(),
  obis: new Set(),
  kind: new Set(),
  search: '',
};

/** Der Filterwert folgt dem Tippen verzögert; das Feld zeigt sofort den Text. */
function useDebounced(value: string, initial: string): string {
  const [debounced, setDebounced] = useState(initial);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [value]);
  return debounced;
}

function without<T>(set: ReadonlySet<T>, value: T): Set<T> {
  return new Set([...set].filter((member) => member !== value));
}

export function useReadingsFilters(restored: ReadingsListSnapshot | null) {
  const { rememberFilters: remember, dateRange } = useFilterPrefs();
  const initial = restored?.filters ?? EMPTY;
  const [location, setLocation] = useStickyState(
    `${NS}location`,
    initial.location,
    remember,
    LOCATION_CODEC,
  );
  const [type, setType] = useStickyState(`${NS}type`, initial.type, remember, TYPE_CODEC);
  const [mp, setMp] = useStickyState(`${NS}mp`, initial.mp, remember, MP_CODEC);
  const [obis, setObis] = useStickyState(`${NS}obis`, initial.obis, remember, OBIS_CODEC);
  const [kind, setKind] = useStickyState(`${NS}kind`, initial.kind, remember, KIND_CODEC);
  const [search, setSearch] = useStickyState(`${NS}search`, initial.search, remember, stringCodec);
  useDeepLink(setMp, setObis);

  const needle = useDebounced(search, initial.search).trim();
  const { from, to } = dateRange;
  const buildQuery = useCallback<BuildQuery>(
    (cursor, limit) => {
      const p = new URLSearchParams();
      mp.forEach((id) => p.append('measuring_point_id', String(id)));
      location.forEach((id) => {
        if (id === null) p.set('location_none', 'true');
        else p.append('location_id', String(id));
      });
      type.forEach((t) => p.append('meter_type', t));
      obis.forEach((code) => p.append('obis', code));
      kind.forEach((k) => p.append('kind', k));
      // Tagesgrenzen in Ortszeit; der Server liest Zeiten ohne Zone als UTC.
      if (from) p.set('from_at', localInputToIso(`${from}T00:00:00`));
      if (to) p.set('to_at', localInputToIso(`${to}T23:59:59.999`));
      if (needle) p.set('search', needle);
      p.set('limit', String(limit));
      if (cursor !== null) p.set('cursor', cursor);
      return p.toString();
    },
    [mp, location, type, obis, kind, from, to, needle],
  );

  const values = useMemo<ReadingsFilterValues>(
    () => ({ location, type, mp, obis, kind, search }),
    [location, type, mp, obis, kind, search],
  );
  const reset = () => {
    setLocation(new Set());
    setType(new Set());
    setMp(new Set());
    setObis(new Set());
    setKind(new Set());
    setSearch('');
  };

  return {
    values,
    buildQuery,
    reset,
    set: {
      location: setLocation,
      type: setType,
      mp: setMp,
      obis: setObis,
      kind: setKind,
      search: setSearch,
    },
  };
}

export type ReadingsFilters = ReturnType<typeof useReadingsFilters>;

/** Alle gesetzten Filter außer der Suche, die schon im Feld steht. */
export function activeFilters(
  { values, set }: ReadingsFilters,
  points: readonly MeasuringPointRead[],
  registers: RegisterIndex,
): ActiveFilter[] {
  const locationName = (id: number) =>
    points.find((mp) => mp.location_id === id)?.location_name ?? `Standort ${id}`;
  const mpName = (id: number) => points.find((mp) => mp.id === id)?.name ?? `Messstelle ${id}`;
  return [
    ...[...values.location].map((id) => ({
      key: `location-${id}`,
      label: id === null ? 'ohne Standort' : locationName(id),
      onRemove: () => set.location((prev) => without(prev, id)),
    })),
    ...[...values.type].map((type) => ({
      key: `type-${type}`,
      label: TYPE_LABELS[type],
      onRemove: () => set.type((prev) => without(prev, type)),
    })),
    ...[...values.mp].map((id) => ({
      key: `mp-${id}`,
      label: mpName(id),
      onRemove: () => set.mp((prev) => without(prev, id)),
    })),
    ...[...values.obis].map((code) => ({
      key: `obis-${code}`,
      label: codeLabel(code, registers, values.mp),
      onRemove: () => set.obis((prev) => without(prev, code)),
    })),
    ...[...values.kind].map((kind) => ({
      key: `kind-${kind}`,
      label: KIND_LABELS[kind],
      onRemove: () => set.kind((prev) => without(prev, kind)),
    })),
  ];
}

/**
 * Link von anderen Seiten (`?mp=<id>&obis=<code>`): setzt die Filter einmal und räumt die
 * Adresse danach auf, damit Neuladen oder spätere Filter sie nicht wieder anwenden.
 */
function useDeepLink(
  setMp: (next: Set<number>) => void,
  setObis: (next: Set<string>) => void,
): void {
  const [searchParams, setSearchParams] = useSearchParams();
  const consumed = useRef(false);
  useEffect(() => {
    if (consumed.current) return;
    const mp = searchParams.get('mp');
    const obis = searchParams.get('obis');
    if (mp === null && obis === null) return;
    consumed.current = true;
    if (mp !== null && Number.isFinite(Number(mp))) setMp(new Set([Number(mp)]));
    if (obis) setObis(new Set([obis]));
    const next = new URLSearchParams(searchParams);
    next.delete('mp');
    next.delete('obis');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, setMp, setObis]);
}
