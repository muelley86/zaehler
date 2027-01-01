import { Button } from '@/components/ui';

import { countRound } from './round';
import type { Round } from './round';

interface RoundSummaryProps {
  round: Round;
  onContinue: () => void;
  onRetry: () => void;
  onEnd: () => void;
}

/** Nach „Rückgängig“ ist im Abschluss wieder etwas offen; das geht vor. */
function mainAction(open: number, skipped: number, props: RoundSummaryProps) {
  if (open > 0) return { label: 'Rundgang fortsetzen', onClick: props.onContinue };
  return skipped > 0 ? { label: 'Übersprungene nachholen', onClick: props.onRetry } : null;
}

/** Abschluss des Rundgangs mit genau einem Hauptknopf. */
export function RoundSummary(props: RoundSummaryProps) {
  const { open, saved, skipped } = countRound(props.round);
  const parts = [
    `${saved} gespeichert`,
    skipped > 0 ? `${skipped} übersprungen` : null,
    open > 0 ? `${open} offen` : null,
  ];
  const main = mainAction(open, skipped, props);
  // Alle Zähler sind entfallen: Jemand anderes war schneller.
  const title =
    props.round.order.length === 0
      ? 'Alles schon abgelesen'
      : parts.filter((part) => part !== null).join(', ');
  return (
    <section aria-label="Abschluss des Rundgangs" className="space-y-5 pt-2">
      <div className="space-y-1">
        <h2 tabIndex={-1} className="text-title-2 text-label outline-hidden">
          {title}
        </h2>
        <p className="text-body text-secondary">
          {main ? 'Der Rundgang ist noch nicht ganz fertig.' : 'Der Rundgang ist fertig.'}
        </p>
      </div>
      <div className="flex flex-col gap-2.5 md:flex-row">
        {main ? (
          <Button variant="filled" size="lg" onClick={main.onClick}>
            {main.label}
          </Button>
        ) : null}
        <Button variant={main ? 'tinted' : 'filled'} size="lg" onClick={props.onEnd}>
          Zur Übersicht
        </Button>
      </div>
    </section>
  );
}
