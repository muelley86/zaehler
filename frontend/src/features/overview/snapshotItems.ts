/** Das Stammdaten-Abbild in der Form der Übersicht, für den Fall ohne Netz. */

import type { MasterDataSnapshot } from '@/lib/offline/db';
import { DEFAULT_READING_INTERVAL_DAYS } from '@/lib/readingDue';
import type { MeasuringPointRead, RegisterRead, RegisterStateRead } from '@/lib/types';

import type { OverviewItem } from './monthTable';

/** Aktive Register des eingebauten Zählers, wie sie auch `/dashboard` liefert. */
export const activeRegisters = (mp: MeasuringPointRead): RegisterRead[] =>
  mp.physical_meters
    .filter((meter) => meter.removed_at === null)
    .flatMap((meter) => meter.registers.filter((r) => r.is_active));

/** Abbilder von vor `last_reading_at` kennen die letzte Ablesung nur je Register. */
function newestStateAt(states: RegisterStateRead[], registers: RegisterRead[]): string | null {
  const active = new Set(registers.map((r) => r.id));
  const times = states
    .filter((s) => active.has(s.register_id))
    .flatMap((s) => (s.last_reading_at === null ? [] : [s.last_reading_at]));
  return times.sort().at(-1) ?? null;
}

function toItem(mp: MeasuringPointRead, states: RegisterStateRead[]): OverviewItem {
  const registers = activeRegisters(mp);
  return {
    id: mp.id,
    name: mp.name,
    type: mp.type,
    heating_source: mp.heating_source,
    main_location_id: mp.main_location_id,
    main_location_name: mp.main_location_name,
    location_id: mp.location_id,
    location_name: mp.location_name,
    current_owner_id: mp.current_owner_id,
    current_owner_name: mp.current_owner_name,
    kostenstelle: mp.kostenstelle,
    installation_location: mp.installation_location,
    reading_interval_days: mp.reading_interval_days ?? DEFAULT_READING_INTERVAL_DAYS,
    registers: registers.map(({ obis_code, label, unit }) => ({ obis_code, label, unit })),
    last_reading_at:
      mp.last_reading_at !== undefined ? mp.last_reading_at : newestStateAt(states, registers),
    consumption: [],
    totals: [],
    pending_reading_at: null,
  };
}

export function itemsFromSnapshot(snapshot: MasterDataSnapshot): OverviewItem[] {
  return snapshot.points.map((mp) => toItem(mp, snapshot.statesByMpId[mp.id] ?? []));
}

/** Ohne Übersicht und Abbild: Fälligkeit aus der Liste der Messstellen. */
export const pointsAsItems = (points: MeasuringPointRead[]): OverviewItem[] =>
  points.map((mp) => toItem(mp, []));

export function mpIdByRegister(snapshot: MasterDataSnapshot): Map<number, number> {
  return new Map(
    snapshot.points.flatMap((mp) =>
      mp.physical_meters.flatMap((meter) =>
        meter.registers.map((r): [number, number] => [r.id, mp.id]),
      ),
    ),
  );
}
