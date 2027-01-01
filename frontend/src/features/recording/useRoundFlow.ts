/** Ablauf des Rundgangs auf der Seite: weitergehen, überspringen, nachholen, beenden. */

import { useNavigate } from 'react-router';

import { HOME_PATH, RECORD_PATH } from '@/components/shell/navItems';
import { isItemDue } from '@/features/overview/dueOrder';
import type { OverviewItem } from '@/features/overview/monthTable';
import { isMeasuringPointReadable } from '@/lib/readingDue';
import type { MeasuringPointRead } from '@/lib/types';

import { isHalfSaved } from './formStore';
import { SUMMARY_PATH, recordPath } from './recordAddress';
import {
  markRound,
  nextOpen,
  readRound,
  retrySkipped,
  settleRound,
  undoSaved,
  writeRound,
} from './round';
import type { Round } from './round';
import { useRound } from './useRound';

interface RoundSource {
  userId: number | null;
  points: MeasuringPointRead[] | null;
  /** `null` ohne Übersicht: Dann wird die Fälligkeit nicht abgeglichen. */
  items: OverviewItem[] | null;
}

/** Offene, von denen ein Teil gesichert ist: Am Rest wartet noch ein Wert. */
export const halfSavedIn = (round: Round, userId: number | null): number[] =>
  round.order.filter((mpId) => round.status[mpId] === 'open' && isHalfSaved({ userId, mpId }));

interface Overview {
  userId: number | null;
  /** Ablesbare Messstellen. */
  readable: number[];
  items: OverviewItem[] | null;
  now: Date;
}

/** Was vom Rundgang noch aussteht, für das Weitergehen und für „Rundgang fortsetzen“. */
export function settleWithOverview(round: Round, { userId, readable, items, now }: Overview) {
  const due = items?.filter((item) => isItemDue(item, now)).map(({ id }) => id);
  // Halb Gespeichertes gilt in der Übersicht schon als abgelesen.
  const waiting = due ? new Set([...due, ...halfSavedIn(round, userId)]) : null;
  return settleRound(round, new Set(readable), waiting);
}

function settle(round: Round, { userId, points, items }: RoundSource): Round {
  if (points === null) return round;
  const readable = points.filter(isMeasuringPointReadable).map(({ id }) => id);
  return settleWithOverview(round, { userId, readable, items, now: new Date() });
}

/**
 * Gelesen wird immer der gespeicherte Rundgang, nicht der angezeigte: Nach
 * Mitternacht gibt es ihn nicht mehr, dann geht es zur Auswahl. Alle Wechsel
 * ersetzen den Verlaufseintrag, damit „Zurück“ zur Übersicht führt.
 */
export function useRoundFlow(source: RoundSource) {
  const { userId } = source;
  const round = useRound(userId);
  const navigate = useNavigate();

  const moveOn = (after: number | null, change: (stored: Round) => Round = (r) => r) => {
    const stored = userId === null ? null : readRound(userId);
    if (userId === null || stored === null) {
      void navigate(RECORD_PATH, { replace: true });
      return;
    }
    const settled = settle(change(stored), source);
    const next = nextOpen(settled, after);
    writeRound(userId, settled);
    void navigate(next === null ? SUMMARY_PATH : recordPath(next), { replace: true });
  };

  return {
    round,
    moveOn,
    /** Was schon gespeichert ist, bleibt es. */
    skip: (mpId: number) =>
      moveOn(mpId, (r) => (r.status[mpId] === 'open' ? markRound(r, mpId, 'skipped') : r)),
    retry: () => moveOn(null, retrySkipped),
    end: () => {
      if (userId !== null) writeRound(userId, null);
      void navigate(HOME_PATH, { replace: true });
    },
    /** „Rückgängig“: wieder offen, der Benutzer bleibt, wo er ist. */
    reopen: (mpId: number) => {
      if (userId !== null) undoSaved(userId, mpId);
    },
    /** Ein abgeschlossener Rundgang endet, sobald etwas anderes als der Abschluss kommt. */
    dropFinished: () => {
      const stored = userId === null ? null : readRound(userId);
      if (userId !== null && stored && nextOpen(stored, null) === null) writeRound(userId, null);
    },
  };
}
