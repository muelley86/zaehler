/** Sofortmeldung am Feld: Verbrauch seit der letzten Ablesung und was daran auffällt. */

import { monthKey } from '@/features/overview/monthWindow';
import { parseDe } from '@/lib/format';
import type { ConsumptionPoint, RegisterRead, RegisterStateRead } from '@/lib/types';

const MIN_MONTHS = 3;
const HIGH_USAGE_FACTOR = 3;
const MS_PER_DAY = 86_400_000;

const monthOf = (point: ConsumptionPoint): string => point.period_start.slice(0, 7);

function perDay(point: ConsumptionPoint): number {
  const [year, month] = monthOf(point).split('-').map(Number);
  return Number(point.consumption) / new Date(year ?? 0, month ?? 0, 0).getDate();
}

/** null, wenn Maßstab fehlt (unter drei Monatswerte, nachfüllbar) oder nichts auffällt. */
export function highUsageFactor(
  delta: number,
  days: number,
  months: ConsumptionPoint[],
): number | null {
  if (months.length < MIN_MONTHS) return null;
  const strongest = Math.max(...months.map(perDay));
  if (!(strongest > 0)) return null;
  const factor = delta / Math.max(days, 1) / strongest;
  return factor > HIGH_USAGE_FACTOR ? factor : null;
}

/**
 * Monatswerte eines Registers als Maßstab. `register_id` ist in der Übersicht
 * nur ein Stellvertreter; der laufende Monat ist noch unvollständig.
 */
export function scaleMonths(
  points: ConsumptionPoint[],
  register: Pick<RegisterRead, 'obis_code' | 'unit'>,
  now: Date,
): ConsumptionPoint[] {
  const current = monthKey(now);
  return points.filter(
    (point) =>
      point.obis_code === register.obis_code &&
      point.unit === register.unit &&
      monthOf(point) !== current,
  );
}

export interface UsageNotice {
  /** Verbrauch samt Wandlerfaktor, nur für die Anzeige. */
  amount: number;
  /** Kleiner als der letzte Stand. */
  below: boolean;
  /** Vielfaches des stärksten Monats, wenn es auffällt. */
  factor: number | null;
}

interface UsageInput {
  state: RegisterStateRead | null;
  /** Eingabe, wie getippt. */
  raw: string;
  /** Gewählter Zeitpunkt; vor der letzten Ablesung gibt es nichts zu vergleichen. */
  at: Date;
  transformerFactor: number | null;
  months: ConsumptionPoint[];
}

function valueOf(raw: string): number | null {
  try {
    return Number(parseDe(raw));
  } catch {
    return null; // Noch keine Zahl; den Fehler meldet das Speichern.
  }
}

export function usageNotice(input: UsageInput): UsageNotice | null {
  const { state, raw, at, transformerFactor, months } = input;
  const value = valueOf(raw);
  if (value === null || !state?.last_reading_at || state.last_reading_value === null) return null;
  const elapsed = at.getTime() - Date.parse(state.last_reading_at);
  if (!(elapsed > 0)) return null;
  if (state.accepts_deliveries) {
    // Nachfüllbar: Bestand samt Lieferungen minus neuer Stand.
    const used = Number(state.current_value ?? state.last_reading_value) - value;
    return used < 0 ? null : { amount: used, below: false, factor: null };
  }
  const amount = (value - Number(state.last_reading_value)) * (transformerFactor ?? 1);
  return {
    amount,
    below: amount < 0,
    factor: highUsageFactor(amount, elapsed / MS_PER_DAY, months),
  };
}
