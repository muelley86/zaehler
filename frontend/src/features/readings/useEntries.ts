/** Einträge der Erfassungsliste: seitenweise vom Server, nach „Zurück“ sofort aus dem Speicher. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

import { refreshOverview } from '@/features/overview/overviewStore';
import { api, errorMessage } from '@/lib/api';
import type { EntriesPage, EntryRead, MeasuringPointRead } from '@/lib/types';

import { saveReadingsListSnapshot, type ReadingsListSnapshot } from './readingsListCache';
import type { BuildQuery, ReadingsFilterValues } from './useReadingsFilters';

export const PAGE_SIZE = 50;
/** Obergrenze des Servers je Abfrage (`limit` in api/v1/entries.py). */
const MAX_LIMIT = 5000;
const LOAD_ERROR = 'Daten konnten nicht geladen werden.';
const MORE_ERROR = 'Weitere Einträge konnten nicht geladen werden.';

/** Messstellen für Namen und Register der Einträge. */
export function usePoints(restored: ReadingsListSnapshot | null) {
  const [points, setPoints] = useState<MeasuringPointRead[] | null>(restored?.points ?? null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    api
      .get<MeasuringPointRead[]>('/measuring-points')
      .then((loaded) => {
        setPoints(loaded);
        setError(null);
      })
      .catch((err: unknown) => setError(errorMessage(err, LOAD_ERROR)));
  }, [tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { points, error, reload };
}

interface EntriesSource {
  restored: ReadingsListSnapshot | null;
  buildQuery: BuildQuery;
  filters: ReadingsFilterValues;
  points: MeasuringPointRead[] | null;
}

interface LoadedEntries {
  /** Abfrage, zu der die Einträge gehören; `null`, solange nichts geladen war. */
  query: string | null;
  entries: EntryRead[];
  total: number;
  /** Fortsetzungspunkt des Servers; `null` = alle Treffer geladen. */
  nextCursor: string | null;
  servedAt: Date | null;
  fromCache: boolean;
}

const NOTHING: LoadedEntries = {
  query: null,
  entries: [],
  total: 0,
  nextCursor: null,
  servedAt: null,
  fromCache: false,
};

export function useEntries({ restored, buildQuery, filters, points }: EntriesSource) {
  const { key: locationKey } = useLocation();
  // Gemerkte Einträge gelten nur, wenn die Abfrage noch dieselbe ist (der
  // Zeitraum kann sich auf einer anderen Seite geändert haben).
  const [kept] = useState(() =>
    restored?.query === buildQuery(null, PAGE_SIZE) ? { buildQuery, list: restored } : null,
  );
  const [loaded, setLoaded] = useState<LoadedEntries>(kept?.list ?? NOTHING);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [tick, setTick] = useState(0);
  // Jede neue erste Seite zählt hoch; späte Antworten auf „Weitere“ verfallen dann.
  const generation = useRef(0);
  // „Alle anzeigen“ fragt vorher nach; inzwischen kann ein anderer Filter gelten.
  const currentQuery = useRef(buildQuery);

  useEffect(() => {
    generation.current += 1;
    currentQuery.current = buildQuery;
    const mine = generation.current;
    const controller = new AbortController();
    // Die erste Abfrage nach „Zurück“ holt so viel, wie schon zu sehen war.
    const seen = kept?.buildQuery === buildQuery && tick === 0 ? kept.list.entries.length : 0;
    const limit = Math.min(Math.max(PAGE_SIZE, seen), MAX_LIMIT);
    api
      .getWithMeta<EntriesPage>(`/entries?${buildQuery(null, limit)}`, controller.signal)
      .then(({ data, servedAt, fromCache }) => {
        if (mine !== generation.current) return;
        setLoaded({
          query: buildQuery(null, PAGE_SIZE),
          entries: data.items,
          total: data.total,
          nextCursor: data.next_cursor,
          servedAt,
          fromCache,
        });
        setError(null);
        setMoreError(null);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (mine === generation.current) setError(errorMessage(err, LOAD_ERROR));
      });
    return () => controller.abort();
  }, [buildQuery, tick, kept]);

  useEffect(() => {
    saveReadingsListSnapshot(locationKey, { ...loaded, points, filters });
  }, [locationKey, loaded, points, filters]);

  /** Nach einer Änderung: Liste und Übersicht neu laden. */
  const refresh = useCallback(() => {
    setTick((t) => t + 1);
    void refreshOverview();
  }, []);

  /** Alle Treffer der aktuellen Filter, in Blöcken bis zur Obergrenze des Servers. */
  async function fetchAll(): Promise<EntriesPage> {
    const all: EntryRead[] = [];
    let cursor: string | null = null;
    for (;;) {
      const page: EntriesPage = await api.get(`/entries?${buildQuery(cursor, MAX_LIMIT)}`);
      all.push(...page.items);
      cursor = page.next_cursor;
      if (!cursor) return { items: all, total: page.total, next_cursor: null };
    }
  }

  async function extend(
    fetchPage: () => Promise<EntriesPage>,
    merge: (shown: EntryRead[], page: EntriesPage) => EntryRead[],
  ): Promise<void> {
    if (loadingMore || currentQuery.current !== buildQuery) return;
    setLoadingMore(true);
    setMoreError(null);
    const mine = generation.current;
    try {
      const page = await fetchPage();
      if (mine !== generation.current) return;
      setLoaded((prev) => ({
        ...prev,
        entries: merge(prev.entries, page),
        total: page.total,
        nextCursor: page.next_cursor,
      }));
    } catch (err) {
      setMoreError(errorMessage(err, MORE_ERROR));
    } finally {
      setLoadingMore(false);
    }
  }

  async function loadMore(): Promise<void> {
    const { nextCursor } = loaded;
    if (!nextCursor) return;
    await extend(
      () => api.get(`/entries?${buildQuery(nextCursor, PAGE_SIZE)}`),
      (shown, page) => [...shown, ...page.items],
    );
  }

  const loadAll = () => extend(fetchAll, (_, page) => page.items);

  /** Die Liste gehört noch zum vorigen Filter, ihr Fortsetzungspunkt passt dann nicht. */
  const isOutdated = loaded.query !== buildQuery(null, PAGE_SIZE);

  return {
    ...loaded,
    error,
    /** Scheitert nur das Auffrischen (offline), bleibt die passende Liste stehen. */
    hidden: error !== null && isOutdated,
    loading: loaded.query === null && error === null,
    moreBlocked: loadingMore || isOutdated,
    moreError,
    loadMore,
    loadAll,
    fetchAll,
    refresh,
  };
}

export type Entries = ReturnType<typeof useEntries>;
