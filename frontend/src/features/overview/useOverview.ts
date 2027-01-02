/** Lesezugriff auf den gemeinsamen Speicher der Übersicht. */

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

import { useAuth } from '@/features/auth/auth-context';
import type { DashboardVirtualMeasuringPoint } from '@/lib/types';

import type { OverviewItem } from './monthTable';
import { useOpenPoints } from './useOpenPoints';
import { monthWindow, type MonthWindow } from './monthWindow';
import {
  EMPTY_ENTRY,
  loadOverview,
  pendingFor,
  readEntry,
  readMoment,
  readOverlay,
  subscribeOverview,
  watchOverview,
} from './overviewStore';

export interface Overview {
  items: OverviewItem[] | null;
  virtualItems: DashboardVirtualMeasuringPoint[];
  partial: boolean;
  servedAt: Date | null;
  fromCache: boolean;
  refreshing: boolean;
  error: string | null;
  /** true: nur Stammdaten-Abbild, keine Verbräuche. */
  snapshotOnly: boolean;
  /** true: Übersicht gescheitert, nur die Messstellen; siehe `error`. */
  pointsOnly: boolean;
  /** Nummer der Anfrage, von der die Zahlen stammen, siehe `useOpenPoints`. */
  asOf: number;
  retry: () => void;
}

/** Ohne sie stammen die Messstellen aus Abbild oder Liste: Werte sind nur nicht geladen. */
export const hasConsumption = ({
  snapshotOnly,
  pointsOnly,
}: Pick<Overview, 'snapshotOnly' | 'pointsOnly'>): boolean => !snapshotOnly && !pointsOnly;

export function useOverview(range: Pick<MonthWindow, 'from' | 'to'>, enabled = true): Overview {
  const { me } = useAuth();
  const userId = me?.id;
  const role = me?.role;
  const { from, to } = range;

  useEffect(() => {
    if (!enabled || userId === undefined || role === undefined) return;
    return watchOverview({ from, to }, { id: userId, role });
  }, [from, to, enabled, userId, role]);

  const entry = useSyncExternalStore(subscribeOverview, () => readEntry({ from, to }));
  const overlay = useSyncExternalStore(subscribeOverview, readOverlay);
  const current = entry ?? EMPTY_ENTRY;
  const pending = useMemo(() => pendingFor(overlay, current.asOf), [overlay, current.asOf]);

  const items = useMemo(
    () =>
      current.items &&
      (pending.size === 0
        ? current.items
        : current.items.map((item) => {
            const at = pending.get(item.id);
            return at === undefined ? item : { ...item, pending_reading_at: at };
          })),
    [current.items, pending],
  );
  const retry = useCallback(() => void loadOverview({ from, to }, true), [from, to]);

  return {
    items,
    virtualItems: current.virtualItems,
    partial: current.partial,
    servedAt: current.servedAt,
    fromCache: current.fromCache,
    // Vor dem ersten Effekt gibt es noch keinen Eintrag, geladen wird trotzdem gleich.
    refreshing: entry ? entry.refreshing : enabled,
    error: current.error,
    snapshotOnly: current.snapshotOnly,
    pointsOnly: current.pointsOnly,
    asOf: current.asOf,
    retry,
  };
}

/** Gemeinsamer Zeitpunkt für Kopf, Liste, Tabelle und die Zahl in der Leiste. */
export const useNow = (): Date => useSyncExternalStore(subscribeOverview, readMoment);

/** Fällige Messstellen im laufenden Zwölf-Monats-Fenster, ungefiltert. */
export function useDueCount(enabled: boolean): number {
  const now = useNow();
  const { items, asOf } = useOverview(monthWindow(now), enabled);
  const { isDue } = useOpenPoints(now, asOf);
  if (!enabled || items === null) return 0;
  return items.filter(isDue).length;
}
