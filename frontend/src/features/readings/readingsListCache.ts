/**
 * Letzter Stand der Erfassungsliste. Nach „Zurück“ stehen Einträge und Filter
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

let snapshot: ReadingsListSnapshot | null = null;

export function readReadingsListSnapshot(): ReadingsListSnapshot | null {
  return snapshot;
}

export function saveReadingsListSnapshot(next: ReadingsListSnapshot): void {
  snapshot = next;
}

export function clearReadingsListCache(): void {
  snapshot = null;
}
