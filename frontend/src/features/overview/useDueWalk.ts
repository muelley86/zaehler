/** Von einem offenen Zähler zum nächsten, in der Reihenfolge des Rundgangs. */

import { useState, useSyncExternalStore } from 'react';

import { useAuth } from '@/features/auth/auth-context';
import { isInProgress, subscribeForms } from '@/features/recording/formStore';
import { nextOpen } from '@/features/recording/round';

import { inRoundOrder } from './dueOrder';
import type { OverviewItem } from './monthTable';
import type { OpenPoints } from './useOpenPoints';

export interface DueWalkSource {
  item: OverviewItem;
  /** Alle Messstellen: Auch eine ausgeblendete hat ihren Platz in der Reihenfolge. */
  all: OverviewItem[];
  /** Offene der gefilterten Auswahl. */
  open: OverviewItem[];
  isOpen: OpenPoints['isOpen'];
}

export function useDueWalk({ item, all, open, isOpen }: DueWalkSource) {
  const userId = useAuth().me?.id ?? null;
  const { id: mpId } = item;

  // Während des Erfassens wechselt die Fälligkeit; es zählt, wie es begann.
  const inProgress = useSyncExternalStore(subscribeForms, () => isInProgress({ userId, mpId }));
  const [begun, setBegun] = useState({ mpId, wasDue: isOpen(item) });
  const wasDue = begun.mpId === mpId && inProgress ? begun.wasDue : isOpen(item);
  if (begun.mpId !== mpId || begun.wasDue !== wasDue) setBegun({ mpId, wasDue });

  const others = open.filter(({ id }) => id !== mpId);
  const status = Object.fromEntries(others.map(({ id }) => [id, 'open' as const]));
  const next = nextOpen({ order: inRoundOrder(all).map(({ id }) => id), status }, mpId);

  const [lastOne, setLastOne] = useState<number | null>(null);
  return {
    /** Die gezeigte Messstelle war offen, als ihr Erfassen begann. */
    wasDue,
    next,
    /** Hier endete der Weg, und es ist auch nichts dazugekommen. */
    isAllDone: lastOne === mpId && open.length === 0 && !isOpen(item),
    hasStopped: lastOne === mpId,
    stop: () => setLastOne(mpId),
    /** Nach Speichern und „Rückgängig“ geht der Weg wieder weiter. */
    restart: () => setLastOne(null),
  };
}
