import type { MeasuringPointRead } from '@/lib/types';

/**
 * Register, die der neue Zähler beim Tausch bekommt (Regel wie `registers_for` im
 * Backend). Nach dem Umschalten auf Doppeltarif sind das andere als beim alten:
 * Dessen Stände gelten noch für 1.8.0, die neuen für 1.8.1 und 1.8.2.
 */
export function newMeterObisCodes(
  mp: Pick<MeasuringPointRead, 'type' | 'has_dual_tariff' | 'is_bidirectional'>,
  oldCodes: string[],
): string[] {
  if (mp.type !== 'electricity') return oldCodes;
  const directions = mp.is_bidirectional ? ['1.8', '2.8'] : ['1.8'];
  const tariffs = mp.has_dual_tariff ? ['1', '2'] : ['0'];
  return directions.flatMap((d) => tariffs.map((t) => `${d}.${t}`));
}
