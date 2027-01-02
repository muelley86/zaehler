/** Auswahl der Messstelle: QR-Scanner, Suche und Liste, Fällige zuerst. */

import { useRef } from 'react';
import { QrCode } from 'lucide-react';

import { Button, TextField } from '@/components/ui';
import { compareNames, inRoundOrder, latestReadingAt } from '@/features/overview/dueOrder';
import type { OverviewItem } from '@/features/overview/monthTable';
import { PointRow, PointSection } from '@/features/overview/PointRows';
import type { MeasuringPointRead } from '@/lib/types';

import { FROM_LIST, recordPath } from './recordAddress';

interface RecordPickerProps {
  /** Ablesbare Messstellen. */
  points: MeasuringPointRead[];
  items: OverviewItem[];
  /** Dieselbe Regel wie in der Übersicht, siehe `useOpenPoints`. */
  isDue: (item: OverviewItem) => boolean;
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
function splitByDue(points: MeasuringPointRead[], dueItems: OverviewItem[]) {
  const byId = new Map(points.map((mp) => [mp.id, mp]));
  const due = inRoundOrder(dueItems).flatMap(({ id }) => byId.get(id) ?? []);
  const dueIds = new Set(due.map(({ id }) => id));
  const others = points
    .filter(({ id }) => !dueIds.has(id))
    .sort((a, b) => compareNames(a.name, b.name));
  return { due, others };
}

export function RecordPicker(props: RecordPickerProps) {
  const { points, items, isDue, query, onQuery, onScan, onPick } = props;
  const searchRef = useRef<HTMLInputElement>(null);
  const found = points.filter((mp) => matches(mp, query.trim()));
  const { due, others } = splitByDue(found, items.filter(isDue));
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
    <PointSection title={title}>
      {points.map((mp) => (
        <PointRow
          key={mp.id}
          to={recordPath(mp.id)}
          state={FROM_LIST}
          onClick={onPick}
          type={mp.type}
          name={mp.name}
          place={[mp.main_location_name, mp.location_name].filter(Boolean).join(' · ')}
          lastAt={readAt.get(mp.id) ?? mp.last_reading_at ?? null}
          due={due}
        />
      ))}
    </PointSection>
  );
}
