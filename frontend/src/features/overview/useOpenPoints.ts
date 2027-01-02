/**
 * Was noch abzulesen ist: fällig laut Übersicht, berichtigt um das, was die
 * Formulare schon besser wissen. Tippen ändert das Ergebnis nicht.
 */

import { useMemo, useSyncExternalStore } from 'react';

import { useAuth } from '@/features/auth/auth-context';
import { halfSavedIds, subscribeForms } from '@/features/recording/formStore';
import { storedSince, subscribeStored } from '@/features/recording/savedMarks';

import { isItemDue } from './dueOrder';
import type { OverviewItem } from './monthTable';

const idsIn = (joined: string): ReadonlySet<number> =>
  new Set(joined === '' ? [] : joined.split(',').map(Number));

export interface OpenPoints {
  /** Fällig oder halb gespeichert: Am Rest wartet noch ein Wert. */
  isDue: (item: OverviewItem) => boolean;
  /** Wie `isDue`, ohne das, was nur die Übersicht noch nicht als gespeichert kennt. */
  isOpen: (item: OverviewItem) => boolean;
}

/** `asOf`: Stand der Übersicht, aus der die Messstellen stammen. */
export function useOpenPoints(now: Date, asOf: number): OpenPoints {
  const userId = useAuth().me?.id ?? null;
  // Als Text verglichen: gleicher Inhalt, kein neues Zeichnen.
  const half = useSyncExternalStore(subscribeForms, () => halfSavedIds(userId).join());
  const stored = useSyncExternalStore(subscribeStored, () => storedSince(userId, asOf).join());
  return useMemo(() => {
    const halfSaved = idsIn(half);
    const saved = idsIn(stored);
    return {
      isDue: (item) => halfSaved.has(item.id) || isItemDue(item, now),
      isOpen: (item) => halfSaved.has(item.id) || (isItemDue(item, now) && !saved.has(item.id)),
    };
  }, [half, stored, now]);
}
