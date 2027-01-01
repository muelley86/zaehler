/** Kopf der Übersicht: wie viele Zähler fällig sind, wo, und der Rundgang. */

import { useId } from 'react';
import { useNavigate } from 'react-router';

import { RECORD_PATH } from '@/components/shell/navItems';
import { Button } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { isHalfSaved } from '@/features/recording/formStore';
import { nextOpen, startRound, writeRound, type Round } from '@/features/recording/round';
import { useRound } from '@/features/recording/useRound';
import { canRecord } from '@/lib/permissions';

import { isItemDue } from './dueOrder';
import type { OverviewItem } from './monthTable';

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
}

export function DueHeader({ items, selected, due, filtered }: DueHeaderProps) {
  const id = useId();
  const { me } = useAuth();
  const details = [filtered ? FILTERED : '', placesText(due)].filter(Boolean).join(': ');
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-4 px-1 md:flex-row md:items-center md:justify-between"
    >
      <div className="min-w-0 space-y-1">
        <h2 id={id} className="text-title-2 text-label md:text-title-3">
          {headline(selected, due)}
        </h2>
        {details ? <p className="text-body break-words text-secondary">{details}</p> : null}
      </div>
      {me && canRecord(me) ? <RoundButtons userId={me.id} items={items} due={due} /> : null}
    </section>
  );
}

/**
 * Läuft noch, wenn ein offener Zähler auf einen Stand wartet: fällig, oder nur ein
 * Teil seiner Register ist gesichert. Sonst hat ihn inzwischen jemand abgelesen.
 */
function isRunning(round: Round, userId: number, items: OverviewItem[]): boolean {
  if (nextOpen(round, null) === null) return false;
  const now = new Date();
  const waiting = new Set(items.filter((item) => isItemDue(item, now)).map(({ id }) => id));
  return round.order.some(
    (mpId) => round.status[mpId] === 'open' && (waiting.has(mpId) || isHalfSaved({ userId, mpId })),
  );
}

type RoundButtonsProps = Pick<DueHeaderProps, 'items' | 'due'> & { userId: number };

function RoundButtons({ userId, items, due }: RoundButtonsProps) {
  const navigate = useNavigate();
  const round = useRound(userId);
  const running = round !== null && isRunning(round, userId, items);
  const resume = () => void navigate(RECORD_PATH);
  const start = () => {
    writeRound(userId, startRound(due.map(({ id }) => id)));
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
