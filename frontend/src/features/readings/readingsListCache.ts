/**
 * Letzter Stand der Erfassungsliste je Verlaufseintrag. Nach „Zurück“ stehen Einträge und Filter
 * sofort wieder da, und die Seite ist hoch genug für die alte Scrollposition.
 * Nur im Arbeitsspeicher; `AuthProvider` leert ihn beim Abmelden.
 */

import type { EntryRead, MeasuringPointRead, MeterType } from '@/lib/types';

export type ItemKind = 'reading' | 'correction' | 'delivery';

export interface ReadingsListSnapshot {
  /** Abfrage, zu der `entries` gehören; `null`, solange nichts geladen war. */
  query: string | null;
  entries: EntryRead[];
  total: number;
  nextCursor: string | null;
  servedAt: Date | null;
  fromCache: boolean;
  points: MeasuringPointRead[] | null;
  /** Filterstand beim Verlassen; darf neuer sein als `query`. */
  filters: {
    location: Set<number | null>;
    type: Set<MeterType>;
    mp: Set<number>;
    obis: Set<string>;
    kind: Set<ItemKind>;
    search: string;
  };
}

/** Die Stände können groß sein („Alle anzeigen“), daher nur die letzten. */
const MAX_SNAPSHOTS = 5;

/** Je Verlaufseintrag (`location.key`), der zuletzt benutzte am Ende. */
const snapshots = new Map<string, ReadingsListSnapshot>();

export function readReadingsListSnapshot(key: string): ReadingsListSnapshot | null {
  return snapshots.get(key) ?? null;
}

export function saveReadingsListSnapshot(key: string, next: ReadingsListSnapshot): void {
  snapshots.delete(key);
  snapshots.set(key, next);
  for (const oldest of snapshots.keys()) {
    if (snapshots.size <= MAX_SNAPSHOTS) break;
    snapshots.delete(oldest);
  }
}

export function clearReadingsListCache(): void {
  snapshots.clear();
}
