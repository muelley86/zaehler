/**
 * Daten-Hook für den gebündelten `/dashboard`-Load: Modul-weiter LRU-Cache
 * (Insertion-Order als Reihenfolge, `CACHE_MAX_ENTRIES` Einträge) macht einen
 * Zeitraum-Wechsel, zu dem schon einmal geladen wurde, sofort sichtbar (kein
 * Skeleton), während im Hintergrund neu geladen wird.
 *
 * AbortController: ein Key-Wechsel während eines offenen Requests bricht ihn
 * ab — nur die jüngste Antwort schreibt State/Cache.
 */

import { useCallback, useEffect, useState } from 'react';

import { api, errorMessage } from '@/lib/api';
import type { DashboardGranularity, DashboardResponse } from '@/lib/types';
import { useLatestRef } from '@/lib/useLatestRef';

interface CacheEntry {
  data: DashboardResponse;
  servedAt: Date | null;
  fromCache: boolean;
  fetchedAt: number;
}

// Das Dashboard zeigt keine Verbrauchs-Diagramme mehr — die `totals[]` für
// KPI/Hinweise/Top-Verbraucher sind taggenau und granularitätsunabhängig
// (siehe services/dashboard.py). `month` hält die mitgelieferte
// `consumption[]`-Reihe klein; das Frontend wertet sie nicht aus.
const DASHBOARD_GRANULARITY: DashboardGranularity = 'month';

// Modul-Ebene (nicht per Hook-Instanz) — überlebt Remounts der Seite.
// `Map`-Insertion-Order dient als LRU-Reihenfolge: ein Re-Set löscht den
// alten Eintrag zuerst, damit er ans Ende (= "zuletzt benutzt") rückt.
const cache = new Map<string, CacheEntry>();
const CACHE_MAX_ENTRIES = 12;

export function dashboardCacheKey(from: string, to: string): string {
  return `${from}|${to}`;
}

export function clearDashboardCache(): void {
  cache.clear();
}

function setCacheEntry(key: string, entry: CacheEntry): void {
  cache.delete(key);
  cache.set(key, entry);
  if (cache.size > CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
}

function normalize(data: DashboardResponse): DashboardResponse {
  return { ...data, virtual_items: data.virtual_items ?? [] };
}

export interface DashboardData {
  data: DashboardResponse | null;
  servedAt: Date | null;
  fromCache: boolean;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  retry: () => void;
}

export function useDashboardData(from: string, to: string): DashboardData {
  const key = dashboardCacheKey(from, to);
  const [data, setData] = useState<DashboardResponse | null>(() => cache.get(key)?.data ?? null);
  const [servedAt, setServedAt] = useState<Date | null>(() => cache.get(key)?.servedAt ?? null);
  const [fromCache, setFromCache] = useState(() => cache.get(key)?.fromCache ?? false);
  // true ab Mount: der Lade-Effekt startet sofort einen Request.
  const [refreshing, setRefreshing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  // Neuer Zeitraum: Cache-Treffer sofort zeigen (sonst vorhandene Daten eines
  // anderen Keys stehen lassen) und als "lädt" markieren — beim Rendern statt
  // im Effekt, damit kein Frame den alten Zustand zeigt.
  const [loadedKey, setLoadedKey] = useState(key);
  if (key !== loadedKey) {
    setLoadedKey(key);
    const hit = cache.get(key);
    if (hit) {
      setData(hit.data);
      setServedAt(hit.servedAt);
      setFromCache(hit.fromCache);
    }
    setRefreshing(true);
    setError(null);
  }

  // "Latest ref" — der Fehler-Zweig im Effekt braucht den AKTUELLEN
  // Daten-Stand (nicht den zum Effekt-Start erfassten), um zu entscheiden,
  // ob ein Fehler angezeigt oder verworfen wird.
  const dataRef = useLatestRef(data);

  const retry = useCallback(() => {
    setRefreshing(true);
    setError(null);
    setRetryTick((t) => t + 1);
  }, []);

  // Lädt im Hintergrund immer neu — auch bei Cache-Treffer (der steht dann
  // schon über den Initial-State bzw. den Key-Wechsel oben in der Anzeige).
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ granularity: DASHBOARD_GRANULARITY });
    if (from) params.set('from_at', from);
    if (to) params.set('to_at', to);

    api
      .getWithMeta<DashboardResponse>(`/dashboard?${params}`, controller.signal)
      .then(({ data: responseData, servedAt: responseServedAt, fromCache: responseFromCache }) => {
        if (controller.signal.aborted) return;
        const normalized = normalize(responseData);
        setCacheEntry(key, {
          data: normalized,
          servedAt: responseServedAt,
          fromCache: responseFromCache,
          fetchedAt: Date.now(),
        });
        setData(normalized);
        setServedAt(responseServedAt);
        setFromCache(responseFromCache);
        setRefreshing(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setRefreshing(false);
        if (dataRef.current === null) setError(errorMessage(err, 'Konnte Daten nicht laden.'));
      });

    return () => controller.abort();
  }, [key, from, to, retryTick, dataRef]);

  const loading = data === null && error === null;
  return { data, servedAt, fromCache, loading, refreshing, error, retry };
}
