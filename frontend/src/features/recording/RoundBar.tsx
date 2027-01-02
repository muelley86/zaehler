import { Button } from '@/components/ui';

import { countRound, roundPosition } from './round';
import type { Round } from './round';

interface RoundBarProps {
  round: Round;
  mpId: number;
  onSkip: () => void;
  onEnd: () => void;
}

/** Die Zahl nennt die Stelle in der Reihenfolge, der Balken das Erledigte. */
export function RoundBar({ round, mpId, onSkip, onEnd }: RoundBarProps) {
  const { open } = countRound(round);
  const total = round.order.length;
  const done = total - open;
  return (
    <section aria-label="Rundgang" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="num text-headline text-label">{roundPosition(round, mpId)}</p>
        <div className="-mr-3.5 flex">
          <Button variant="plain" size="sm" onClick={onSkip}>
            Überspringen
          </Button>
          <Button variant="plain" size="sm" onClick={onEnd}>
            Beenden
          </Button>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Erledigte Zähler"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={`${done} von ${total} erledigt`}
        className="h-1.5 overflow-hidden rounded-full bg-fill-strong"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out motion-reduce:transition-none"
          style={{ width: `${total === 0 ? 0 : (done / total) * 100}%` }}
        />
      </div>
    </section>
  );
}
