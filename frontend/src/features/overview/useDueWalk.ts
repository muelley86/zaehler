/** Von einem fälligen Zähler zum nächsten, in der Reihenfolge des Rundgangs. */

import { useState, useSyncExternalStore } from 'react';

import { useAuth } from '@/features/auth/auth-context';
import { isInProgress, subscribeForms } from '@/features/recording/formStore';
import { nextOpen } from '@/features/recording/round';

import { inRoundOrder, isItemDue } from './dueOrder';
import type { OverviewItem } from './monthTable';

const NONE: ReadonlySet<number> = new Set();

interface DueWalkSource {
  item: OverviewItem;
  /** Alle Messstellen: Auch eine ausgeblendete hat ihren Platz in der Reihenfolge. */
  all: OverviewItem[];
  /** Fällige der gefilterten Auswahl. */
  due: OverviewItem[];
  now: Date;
  /** Die Übersicht ist frisch vom Server und kennt alles Gespeicherte. */
  isUpToDate: boolean;
}

export function useDueWalk({ item, all, due, now, isUpToDate }: DueWalkSource) {
  const userId = useAuth().me?.id ?? null;
  const { id: mpId } = item;
  // Gespeichert, in der Übersicht aber vielleicht noch fällig.
  const [saved, setSaved] = useState(NONE);
  if (isUpToDate && saved.size > 0) setSaved(NONE);
  const open = due.filter(({ id }) => !saved.has(id));

  // Ist erst ein Register gesichert, gilt die Messstelle schon als abgelesen.
  const inProgress = useSyncExternalStore(subscribeForms, () => isInProgress({ userId, mpId }));
  const [begunDue, setBegunDue] = useState<number | null>(null);
  const isDue = isItemDue(item, now) && !saved.has(mpId);
  const wasDue = isDue || (inProgress && begunDue === mpId);
  if (begunDue !== (wasDue ? mpId : null)) setBegunDue(wasDue ? mpId : null);

  const others = open.filter(({ id }) => id !== mpId);
  const status = Object.fromEntries(others.map(({ id }) => [id, 'open' as const]));
  const next = nextOpen({ order: inRoundOrder(all).map(({ id }) => id), status }, mpId);

  const [lastOne, setLastOne] = useState<number | null>(null);
  return {
    /** Die gezeigte Messstelle war fällig, als ihr Erfassen begann. */
    wasDue,
    next,
    /** Hier endete der Weg, und es ist auch nichts dazugekommen. */
    isAllDone: lastOne === mpId && open.length === 0 && !isDue,
    hasStopped: lastOne === mpId,
    stop: () => setLastOne(mpId),
    markSaved: () => {
      setSaved((before) => new Set([...before, mpId]));
      setLastOne(null);
    },
    markUndone: (id: number) => {
      setSaved((before) => new Set([...before].filter((other) => other !== id)));
      setLastOne(null);
    },
  };
}
