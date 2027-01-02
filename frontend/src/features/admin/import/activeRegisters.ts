import type { MeasuringPointRead, RegisterRead } from '@/lib/types';

/** Aktive Register des aktuell eingebauten (nicht ausgebauten) Zählers. */
export function activeRegisters(mp: MeasuringPointRead): RegisterRead[] {
  const meter = mp.physical_meters.find((m) => m.removed_at === null);
  return meter ? meter.registers.filter((r) => r.is_active) : [];
}
