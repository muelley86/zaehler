/** Die letzten fünf Ablesungen der gewählten Messstelle. */

import { useEffect, useState, useSyncExternalStore } from 'react';

import { Button, Skeleton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useOnlineStatus } from '@/features/offline/offline-context';
import { isSaving, subscribeForms } from '@/features/recording/formStore';
import { READINGS_CHANGED_EVENT } from '@/features/recording/useRecordData';
import { NetworkError, api, errorMessage } from '@/lib/api';
import { formatDateDe, formatDe } from '@/lib/format';
import { SYNCED_EVENT } from '@/lib/offline/syncEngine';
import type { EntriesPage, MeasuringPointRead, ReadingRead } from '@/lib/types';

import { ColumnSection } from './ColumnSection';

const LIMIT = 5;
const OFFLINE = 'Ohne Verbindung sind die letzten Ablesungen nicht verfügbar.';

interface Loaded {
  readings: ReadingRead[] | null;
  /** `offline`: kein Fehler, den ein neuer Versuch gleich behebt. */
  failure: { text: string; offline: boolean } | null;
}

/** Lädt neu nach jedem Speichern, „Rückgängig“, Synchronisieren und zurück im Netz. */
function useRecentReadings(mpId: number) {
  const userId = useAuth().me?.id ?? null;
  const { isOnline } = useOnlineStatus();
  const saving = useSyncExternalStore(subscribeForms, () => isSaving({ userId, mpId }));
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>({ readings: null, failure: null });

  useEffect(() => {
    const reload = () => setAttempt((count) => count + 1);
    const events = [SYNCED_EVENT, READINGS_CHANGED_EVENT];
    for (const name of events) window.addEventListener(name, reload);
    return () => {
      for (const name of events) window.removeEventListener(name, reload);
    };
  }, []);

  useEffect(() => {
    if (saving) return;
    let left = false;
    api
      .get<EntriesPage>(`/entries?measuring_point_id=${mpId}&kind=reading&limit=${LIMIT}`)
      .then(({ items }) => {
        if (!left) setLoaded({ readings: items.flatMap((e) => e.reading ?? []), failure: null });
      })
      .catch((err: unknown) => {
        if (left) return;
        const offline = err instanceof NetworkError;
        const text = offline ? OFFLINE : errorMessage(err, 'Konnte Ablesungen nicht laden.');
        setLoaded(({ readings }) => ({ readings, failure: { text, offline } }));
      });
    return () => {
      left = true;
    };
  }, [mpId, saving, isOnline, attempt]);

  return { ...loaded, retry: () => setAttempt((count) => count + 1) };
}

/** Mit `key={mpId}` einhängen: Die Liste beginnt mit jeder Messstelle neu. */
export function RecentReadings({ mpId, mp }: { mpId: number; mp: MeasuringPointRead | undefined }) {
  const { readings, failure, retry } = useRecentReadings(mpId);
  return (
    <ColumnSection title="Letzte Ablesungen">
      {failure ? (
        <div className="space-y-2">
          <p
            role={failure.offline ? 'note' : 'alert'}
            className={failure.offline ? 'text-body-sm text-secondary' : 'text-body-sm text-danger'}
          >
            {failure.text}
          </p>
          {failure.offline ? null : (
            <Button size="sm" onClick={retry}>
              Erneut versuchen
            </Button>
          )}
        </div>
      ) : null}
      {readings ? (
        <ReadingList readings={readings} mp={mp} />
      ) : failure ? null : (
        <div role="status" aria-label="Ablesungen werden geladen" className="space-y-2">
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-full" />
        </div>
      )}
    </ColumnSection>
  );
}

interface ReadingListProps {
  readings: ReadingRead[];
  mp: MeasuringPointRead | undefined;
}

function ReadingList({ readings, mp }: ReadingListProps) {
  if (readings.length === 0) {
    return <p className="text-body-sm text-secondary">Noch keine Ablesung.</p>;
  }
  const registers = new Map(
    mp?.physical_meters.flatMap((meter) => meter.registers.map((r) => [r.id, r] as const)),
  );
  // Der Name des Registers hilft nur, wenn es mehrere gibt.
  const hasSeveral = new Set([...registers.values()].map(({ label }) => label)).size > 1;
  return (
    <ul className="divide-y divide-separator border-y border-separator">
      {readings.map(({ id, register_id, reading_at, value }) => {
        const register = registers.get(register_id);
        return (
          <li key={id} className="flex items-baseline gap-3 py-1.5 text-body-sm">
            <span className="num shrink-0 text-secondary">{formatDateDe(reading_at)}</span>
            <span className="min-w-0 flex-1 truncate text-tertiary">
              {hasSeveral ? register?.label : null}
            </span>
            <span className="num shrink-0 text-right text-label">
              {formatDe(value)} <span className="text-tertiary">{register?.unit}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
