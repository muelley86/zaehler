/** Inhalte der Monatszellen: Wert, Strich, Offline-Stand, offener Monat und Lückenband. */

import type { CSSProperties } from 'react';
import { Plus } from 'lucide-react';
import { Link, type LinkProps } from 'react-router';

import { cx } from '@/components/ui/cx';
import { formatDateDe, formatDe } from '@/lib/format';

import { formatCell, type MonthCell, type MonthRow } from './monthTable';
import { monthLabel } from './monthWindow';

const PENDING_HINT = 'Offline erfasst, noch nicht übertragen';
const UNLOADED = 'nicht geladen';
/** So viele Stellen behält die Summe in `monthTable.ts`. */
const EXACT = { maximumFractionDigits: 6 };

/** Der helle Rand links trennt auch sechsstellige Nachbarn; 40 px passen zum Finger. */
const VALUE_BOX =
  'flex min-h-10 flex-col items-end justify-center border-l pr-(--cell-pad) text-right';
const TINT = 'bg-[color-mix(in_srgb,var(--primary-soft)_var(--share),transparent)]';

const recordLabel = (name: string): string => `Stand für ${name} nachtragen`;

const exactText = (value: number, unit: string): string =>
  [formatDe(value, EXACT), unit].filter(Boolean).join(' ');

interface MonthValueProps {
  cell: MonthCell;
  unit: string;
  lastReadingAt: string | null;
}

/** Monat mit Wert, mit ausstehendem Stand oder ohne Daten. */
export function MonthValue({ cell, unit, lastReadingAt }: MonthValueProps) {
  const { state, value, share } = cell;
  if (value === null) {
    const hint = state === 'pending' ? PENDING_HINT : state === 'unloaded' ? UNLOADED : undefined;
    return (
      <div className={cx(VALUE_BOX, 'border-bg text-tertiary')} title={hint}>
        <span aria-hidden>{state === 'pending' ? '…' : '–'}</span>
        <span className="sr-only">{hint ?? 'keine Daten'}</span>
      </div>
    );
  }
  const exact = exactText(value, unit);
  const until = state === 'partial' ? `bis ${formatDateDe(lastReadingAt).slice(0, 6)}` : null;
  const title = until ? `${exact}, ${until}` : exact;
  const style: CSSProperties & Record<'--share', string> = {
    '--share': `${Math.round((share ?? 0) * 100)}%`,
  };
  return (
    <div className={cx(VALUE_BOX, 'border-bg', share !== null && TINT)} style={style} title={title}>
      <span aria-hidden>{formatCell(value)}</span>
      <span className="sr-only">{exact}</span>
      {until ? (
        // Schnitt und Laufweite so, dass der Zusatz ab 47 px Platz einzeilig bleibt, bei zwölf schmalen Spalten ab 43 px.
        <span className="text-[11px] leading-3 font-normal tracking-[-0.04em] whitespace-nowrap text-tertiary @min-[30rem]:@max-[42rem]:text-[10px] @min-[30rem]:@max-[42rem]:tracking-[-0.06em] @min-[58rem]:tracking-normal">
          {until}
        </span>
      ) : null}
    </div>
  );
}

/** Summe des Zeitraums; der Strich davor trennt sie von den Monaten. */
export function RowTotal({ row: { total, unit, cells } }: { row: MonthRow }) {
  const box = cx(VALUE_BOX, 'border-border-strong font-bold @min-[42rem]:pr-1.5');
  if (total === null) {
    const unloaded = cells.some(({ state }) => state === 'unloaded');
    return (
      <div className={cx(box, 'text-tertiary')} title={unloaded ? UNLOADED : undefined}>
        <span aria-hidden>–</span>
        <span className="sr-only">{unloaded ? UNLOADED : 'keine Daten'}</span>
      </div>
    );
  }
  const exact = exactText(total, unit);
  return (
    <div className={box} title={exact}>
      <span aria-hidden>{formatCell(total)}</span>
      <span className="sr-only">{exact}</span>
    </div>
  );
}

interface RecordLinkProps {
  name: string;
  /** null = nur lesen. */
  to: string | null;
  link: Partial<LinkProps>;
}

interface OpenMonthProps extends RecordLinkProps {
  month: string;
  tabbable: boolean;
}

/** Noch nicht fällig: leer, das Plus erscheint erst beim Zeigen oder Ansteuern. */
export function OpenMonth({ name, month, to, link, tabbable }: OpenMonthProps) {
  if (to === null) return <span className="sr-only">noch nicht abgelesen</span>;
  return (
    <Link
      {...link}
      to={to}
      aria-label={`${recordLabel(name)}, ${monthLabel(month)} offen`}
      tabIndex={tabbable ? 0 : -1}
      className="group flex min-h-10 items-center justify-center rounded-badge text-secondary transition-colors hover:bg-fill active:bg-fill"
    >
      <Plus
        size={16}
        aria-hidden
        className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
      />
    </Link>
  );
}

/** Ein Band über alle fehlenden Monate: Eine Ablesung füllt sie gemeinsam. */
export function GapBand({ name, to, link }: RecordLinkProps) {
  const band =
    'mx-0.5 flex min-h-10 items-center justify-center rounded-badge border border-dashed border-tertiary bg-bg-wash text-secondary';
  if (to === null) {
    return (
      <div className={band}>
        <span className="sr-only">Stand fehlt</span>
      </div>
    );
  }
  return (
    <Link
      {...link}
      to={to}
      aria-label={recordLabel(name)}
      className={cx(band, 'transition-colors hover:bg-fill active:bg-fill')}
    >
      <Plus size={18} aria-hidden />
    </Link>
  );
}
