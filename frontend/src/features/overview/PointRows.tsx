/** Zeilen je Messstelle, für die Übersicht am Handy und die Auswahl beim Erfassen. */

import { useId, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';

import { TypeBadge } from '@/components/ui';
import { formatDateDe } from '@/lib/format';
import type { MeterType } from '@/lib/types';

export function PointSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="text-headline break-words text-label">
        {title}
      </h2>
      <ul className="divide-y divide-separator border-y border-separator">{children}</ul>
    </section>
  );
}

interface PointRowProps {
  to: string;
  /** Für den Verlaufseintrag. */
  state?: unknown;
  onClick?: () => void;
  type: MeterType;
  name: string;
  place?: string;
  /** `null` = noch nie abgelesen; ohne Angabe entfällt die Zeile (verrechnete Messstellen). */
  lastAt?: string | null;
  due?: boolean;
}

/** Namen brechen um statt abgeschnitten zu werden: Sonst wählt man den falschen Zähler. */
export function PointRow(props: PointRowProps) {
  const { to, state, onClick, type, name, place, lastAt, due = false } = props;
  return (
    <li>
      <Link
        to={to}
        state={state}
        onClick={onClick}
        className="flex min-h-14 items-center gap-3 px-1 py-2.5 transition-colors hover:bg-fill active:bg-fill"
      >
        <TypeBadge type={type} />
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold break-words text-label">{name}</span>{' '}
          {place ? <span className="block text-caption text-tertiary">{place}</span> : null}{' '}
          {lastAt === undefined ? null : <LastReading at={lastAt} due={due} />}
        </span>
        <ChevronRight size={18} aria-hidden className="shrink-0 text-tertiary" />
      </Link>
    </li>
  );
}

function LastReading({ at, due }: { at: string | null; due: boolean }) {
  const last = at === null ? 'noch nie abgelesen' : `zuletzt ${formatDateDe(at)}`;
  return (
    <span className="block text-caption text-secondary">
      {due ? (
        <>
          <span className="font-semibold text-warning">Fällig</span>, {last}
        </>
      ) : (
        last.charAt(0).toUpperCase() + last.slice(1)
      )}
    </span>
  );
}
