/** Fälligkeit und Reihenfolge des Rundgangs. */

import { isReadingDue } from '@/lib/readingDue';

import type { OverviewItem } from './monthTable';

/** Jüngeres von Server-Ablesung und noch nicht übertragenem Stand. */
export function latestReadingAt(item: OverviewItem): string | null {
  const { last_reading_at: server, pending_reading_at: pending } = item;
  if (server === null) return pending;
  if (pending === null) return server;
  return new Date(pending).getTime() > new Date(server).getTime() ? pending : server;
}

/** `registers` sind die aktiven Register: ohne sie gibt es nichts abzulesen. */
export function isItemDue(item: OverviewItem, now: Date): boolean {
  return (
    item.registers.length > 0 &&
    isReadingDue(latestReadingAt(item), item.reading_interval_days, now)
  );
}

/** Deutsche Sortierung, fehlende Angaben zuletzt. */
export function compareNames(a: string | null, b: string | null): number {
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  return a.localeCompare(b, 'de');
}

/** Nach Hauptstandort, Standort und Name. */
export const inRoundOrder = (items: OverviewItem[]): OverviewItem[] =>
  [...items].sort(
    (a, b) =>
      compareNames(a.main_location_name, b.main_location_name) ||
      compareNames(a.location_name, b.location_name) ||
      compareNames(a.name, b.name),
  );

export const dueInRoundOrder = (items: OverviewItem[], now: Date): OverviewItem[] =>
  inRoundOrder(items.filter((item) => isItemDue(item, now)));
