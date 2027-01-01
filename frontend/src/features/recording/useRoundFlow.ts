/** Ablauf des Rundgangs auf der Seite: weitergehen, überspringen, nachholen, beenden. */

import { useMemo, useSyncExternalStore } from 'react';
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
  parseRound,
  readRound,
  retrySkipped,
  settleRound,
  subscribeRound,
  writeRound,
} from './round';
import type { Round } from './round';

interface RoundSource {
  userId: number | null;
  points: MeasuringPointRead[] | null;
  /** `null` ohne Übersicht: Dann wird die Fälligkeit nicht abgeglichen. */
  items: OverviewItem[] | null;
}

/** Der gespeicherte Rundgang; neue Objekte nur bei einer Änderung. */
function useRound(userId: number | null): Round | null {
  const json = useSyncExternalStore(subscribeRound, () =>
    JSON.stringify(userId === null ? null : readRound(userId)),
  );
  return useMemo(() => parseRound(JSON.parse(json)), [json]);
}

function settle(round: Round, { userId, points, items }: RoundSource): Round {
  if (points === null) return round;
  const now = new Date();
  const readable = new Set(points.filter(isMeasuringPointReadable).map(({ id }) => id));
  // Halb Gespeichertes gilt als abgelesen, am Rest wartet aber noch ein Wert.
  const halfSaved = round.order.filter((mpId) => isHalfSaved({ userId, mpId }));
  const due = items?.filter((item) => isItemDue(item, now)).map(({ id }) => id);
  return settleRound(round, readable, due ? new Set([...due, ...halfSaved]) : null);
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
      const stored = userId === null ? null : readRound(userId);
      if (userId !== null && stored) writeRound(userId, markRound(stored, mpId, 'open'));
    },
    /** Ein abgeschlossener Rundgang endet, sobald etwas anderes als der Abschluss kommt. */
    dropFinished: () => {
      const stored = userId === null ? null : readRound(userId);
      if (userId !== null && stored && nextOpen(stored, null) === null) writeRound(userId, null);
    },
  };
}
