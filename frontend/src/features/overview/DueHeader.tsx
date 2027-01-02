/** Kopf der Übersicht: wie viele Zähler fällig sind, wo, und der Rundgang. */

import { useId } from 'react';
import { useNavigate } from 'react-router';

import { RECORD_PATH } from '@/components/shell/navItems';
import { Button } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { nextOpen, startRound, writeRound, type Round } from '@/features/recording/round';
import { useRound } from '@/features/recording/useRound';
import { halfSavedIn, settleWithOverview } from '@/features/recording/useRoundFlow';
import { canRecord } from '@/lib/permissions';

import { inRoundOrder } from './dueOrder';
import type { OverviewItem } from './monthTable';
import { useNow } from './useOverview';

const MAX_PLACES = 3;
const NO_PLACE = 'ohne Standort';
const FILTERED = 'In der gefilterten Auswahl';

/** „Garten, Hof, Keller und 2 weitere“, in der Reihenfolge des Rundgangs. */
function placesText(due: OverviewItem[]): string {
  const named = due.flatMap(({ location_name: name }) => name ?? []);
  const places = [...new Set(named), ...(named.length < due.length ? [NO_PLACE] : [])];
  const rest = places.length - MAX_PLACES;
  const shown = places.slice(0, MAX_PLACES).join(', ');
  return rest > 0 ? `${shown} und ${rest} ${rest === 1 ? 'weiterer' : 'weitere'}` : shown;
}

function headline(selected: OverviewItem[], due: OverviewItem[]): string {
  if (due.length === 1) return '1 Zähler ist fällig';
  if (due.length > 1) return `${due.length} Zähler sind fällig`;
  return selected.some(({ registers }) => registers.length > 0)
    ? 'Alles abgelesen'
    : 'Nichts abzulesen';
}

interface DueHeaderProps {
  /** Alle Messstellen, ohne Filter. */
  items: OverviewItem[];
  /** Messstellen der gefilterten Auswahl. */
  selected: OverviewItem[];
  /** Davon die fälligen, in der Reihenfolge des Rundgangs. */
  due: OverviewItem[];
  filtered: boolean;
  /** Ab 1200 px führt die Spalte von einem Zähler zum nächsten. */
  withRound: boolean;
}

export function DueHeader({ items, selected, due, filtered, withRound }: DueHeaderProps) {
  const id = useId();
  const details = [filtered ? FILTERED : '', placesText(due)].filter(Boolean).join(': ');
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between"
    >
      <div className="min-w-0 space-y-1">
        <h2 id={id} className="text-title-2 text-label md:text-title-3">
          {headline(selected, due)}
        </h2>
        {details ? <p className="text-body break-words text-secondary">{details}</p> : null}
      </div>
      {withRound ? <RoundButtons items={items} due={due} /> : null}
    </section>
  );
}

type RoundButtonsProps = Pick<DueHeaderProps, 'items' | 'due'>;

/** Ohne Fällige nur, um einen laufenden Rundgang fortzusetzen. */
export function RoundButtons(props: RoundButtonsProps) {
  const { me } = useAuth();
  return me && canRecord(me) ? <StartOrResume userId={me.id} {...props} /> : null;
}

function StartOrResume({ userId, items, due }: RoundButtonsProps & { userId: number }) {
  const navigate = useNavigate();
  const now = useNow();
  const round = useRound(userId);
  const running = round !== null && isRunning(round, { userId, items, now });
  const resume = () => void navigate(RECORD_PATH);
  const start = () => {
    // Am Rest eines halb gespeicherten Zählers wartet noch ein Wert.
    const wanted = new Set(round ? halfSavedIn(round, userId) : []);
    for (const { id } of due) wanted.add(id);
    const order = inRoundOrder(items.filter(({ id }) => wanted.has(id)));
    writeRound(userId, startRound(order.map(({ id }) => id)));
    resume();
  };

  if (!running && due.length === 0) return null;
  return (
    <div className="flex shrink-0 flex-wrap gap-2 *:grow md:*:grow-0">
      <Button variant="filled" onClick={running ? resume : start}>
        {running ? 'Rundgang fortsetzen' : 'Rundgang starten'}
      </Button>
      {running && due.length > 0 ? <Button onClick={start}>Neu starten</Button> : null}
    </div>
  );
}

/** Läuft noch, wenn beim Weitergehen ein offener Zähler übrig bliebe. */
function isRunning(
  round: Round,
  { userId, items, now }: { userId: number; items: OverviewItem[]; now: Date },
): boolean {
  const readable = items.filter(({ registers }) => registers.length > 0).map(({ id }) => id);
  return nextOpen(settleWithOverview(round, { userId, readable, items, now }), null) !== null;
}
