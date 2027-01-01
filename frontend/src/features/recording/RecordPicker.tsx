/** Auswahl der Messstelle: QR-Scanner, Suche und Liste, Fällige zuerst. */

import { useRef } from 'react';
import { ChevronRight, QrCode } from 'lucide-react';
import { Link } from 'react-router';

import { Button, TextField, TypeBadge } from '@/components/ui';
import { compareNames, dueInRoundOrder, latestReadingAt } from '@/features/overview/dueOrder';
import type { OverviewItem } from '@/features/overview/monthTable';
import { formatDateDe } from '@/lib/format';
import type { MeasuringPointRead } from '@/lib/types';

import { FROM_LIST, recordPath } from './recordAddress';

interface RecordPickerProps {
  /** Ablesbare Messstellen. */
  points: MeasuringPointRead[];
  items: OverviewItem[];
  query: string;
  onQuery: (query: string) => void;
  onScan: () => void;
  onPick: () => void;
}

/** Jedes Wort muss in Name, Standort, Einbauort oder Zählernummer vorkommen. */
function matches(mp: MeasuringPointRead, query: string): boolean {
  const serials = mp.physical_meters
    .filter(({ removed_at }) => removed_at === null)
    .map(({ serial_number }) => serial_number);
  const text = [
    mp.name,
    mp.main_location_name,
    mp.location_name,
    mp.installation_location,
    ...serials,
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('de');
  return query
    .toLocaleLowerCase('de')
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** Fällige in der Reihenfolge des Rundgangs, die übrigen nach Name. */
function splitByDue(points: MeasuringPointRead[], items: OverviewItem[]) {
  const byId = new Map(points.map((mp) => [mp.id, mp]));
  const due = dueInRoundOrder(items, new Date()).flatMap(({ id }) => byId.get(id) ?? []);
  const dueIds = new Set(due.map(({ id }) => id));
  const others = points
    .filter(({ id }) => !dueIds.has(id))
    .sort((a, b) => compareNames(a.name, b.name));
  return { due, others };
}

export function RecordPicker(props: RecordPickerProps) {
  const { points, items, query, onQuery, onScan, onPick } = props;
  const searchRef = useRef<HTMLInputElement>(null);
  const found = points.filter((mp) => matches(mp, query.trim()));
  const { due, others } = splitByDue(found, items);
  const readAt = new Map(items.map((item) => [item.id, latestReadingAt(item)]));
  const searching = query.trim() !== '';

  function clearSearch() {
    onQuery('');
    searchRef.current?.focus();
  }

  return (
    <div className="space-y-5">
      <Button variant="bordered" fullWidth leftIcon={<QrCode size={20} />} onClick={onScan}>
        QR-Code scannen
      </Button>
      <TextField
        ref={searchRef}
        label="Messstelle suchen"
        type="search"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        placeholder="Name, Standort oder Zählernummer"
        autoComplete="off"
      />
      {found.length === 0 ? <NoMatch query={query.trim()} onClear={clearSearch} /> : null}
      {!searching && due.length === 0 ? (
        <p className="text-body text-secondary">Alles abgelesen.</p>
      ) : null}
      <PointList title={`Fällig (${due.length})`} points={due} due {...{ readAt, onPick }} />
      <PointList title="Weitere Messstellen" points={others} {...{ readAt, onPick }} />
    </div>
  );
}

function NoMatch({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <div className="space-y-3">
      <p role="status" className="text-body break-words text-secondary">
        Keine Messstelle passt zu „{query}“.
      </p>
      <Button onClick={onClear}>Suche leeren</Button>
    </div>
  );
}

interface PointListProps {
  title: string;
  points: MeasuringPointRead[];
  due?: boolean;
  readAt: ReadonlyMap<number, string | null>;
  onPick: () => void;
}

function PointList({ title, points, due = false, readAt, onPick }: PointListProps) {
  if (points.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-headline text-label">{title}</h2>
      <ul className="divide-y divide-separator border-y border-separator">
        {points.map((mp) => (
          <li key={mp.id}>
            <PointLink
              mp={mp}
              due={due}
              lastAt={readAt.get(mp.id) ?? mp.last_reading_at ?? null}
              onPick={onPick}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

interface PointLinkProps {
  mp: MeasuringPointRead;
  due: boolean;
  lastAt: string | null;
  onPick: () => void;
}

/** Namen brechen um statt abgeschnitten zu werden: Sonst wählt man den falschen Zähler. */
function PointLink({ mp, due, lastAt, onPick }: PointLinkProps) {
  const place = [mp.main_location_name, mp.location_name].filter(Boolean).join(' · ');
  const last = lastAt === null ? 'noch nie abgelesen' : `zuletzt ${formatDateDe(lastAt)}`;
  return (
    <Link
      to={recordPath(mp.id)}
      state={FROM_LIST}
      onClick={onPick}
      className="flex min-h-14 items-center gap-3 px-1 py-2.5 transition-colors hover:bg-fill active:bg-fill"
    >
      <TypeBadge type={mp.type} />
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold break-words text-label">{mp.name}</span>{' '}
        {place ? <span className="block text-caption text-tertiary">{place}</span> : null}{' '}
        <span className="block text-caption text-secondary">
          {due ? (
            <>
              <span className="font-semibold text-warning">Fällig</span>, {last}
            </>
          ) : (
            last.charAt(0).toUpperCase() + last.slice(1)
          )}
        </span>
      </span>
      <ChevronRight size={18} aria-hidden className="shrink-0 text-tertiary" />
    </Link>
  );
}
