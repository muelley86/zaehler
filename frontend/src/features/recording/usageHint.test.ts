import { describe, expect, it } from 'vitest';

import { cp } from '@/features/dashboard/testFixtures';
import type { RegisterStateRead } from '@/lib/types';

import { highUsageFactor, scaleMonths, usageNotice } from './usageHint';

const month = (key: string, consumption: string, unit = 'kWh', obis = '1.8.0') =>
  cp(`${key}-01`, consumption, unit, obis);
// Stärkster Monat: 310 kWh in 31 Tagen, also 10 je Tag.
const MONTHS = [month('2026-09', '150'), month('2026-10', '310'), month('2026-11', '300')];

describe('highUsageFactor', () => {
  it('schweigt beim Dreifachen', () => {
    expect(highUsageFactor(300, 10, MONTHS)).toBeNull();
  });
  it('meldet mehr als das Dreifache', () => {
    expect(highUsageFactor(400, 10, MONTHS)).toBe(4);
  });
  it('schweigt unter drei Monatswerten', () => {
    expect(highUsageFactor(400, 10, MONTHS.slice(1))).toBeNull();
  });
  it('unter einem Tag zählt als ein Tag', () => {
    expect(highUsageFactor(30, 0.1, MONTHS)).toBeNull();
    expect(highUsageFactor(40, 0.1, MONTHS)).toBe(4);
  });
  it('schweigt, wenn bisher nichts verbraucht wurde', () => {
    const idle = MONTHS.map((point) => ({ ...point, consumption: '0' }));
    expect(highUsageFactor(400, 10, idle)).toBeNull();
  });
});

it('scaleMonths: nur gleiches Register und gleiche Einheit, ohne den laufenden Monat', () => {
  const points = [
    ...MONTHS,
    month('2027-01', '5'),
    month('2026-10', '9', 'kWh', '2.8.0'),
    month('2026-10', '9', 'm³'),
  ];
  const register = { obis_code: '1.8.0', unit: 'kWh' };
  expect(scaleMonths(points, register, new Date(2027, 0, 1))).toEqual(MONTHS);
});

describe('usageNotice', () => {
  const state = (patch: Partial<RegisterStateRead> = {}): RegisterStateRead => ({
    register_id: 1,
    physical_meter_id: 1,
    obis_code: '1.8.0',
    label: 'Bezug',
    unit: 'kWh',
    is_active: true,
    accepts_deliveries: false,
    last_reading_at: '2026-12-22T12:00:00Z',
    last_reading_value: '100',
    refilled_since: '0',
    current_value: '100',
    ...patch,
  });
  const at = new Date('2027-01-01T12:00:00Z');
  const base = { state: state(), at, transformerFactor: null, months: MONTHS };

  it('rechnet den Wandlerfaktor ein, auch für den Vergleich', () => {
    expect(usageNotice({ ...base, raw: '110,5' })).toEqual({
      amount: 10.5,
      below: false,
      factor: null,
    });
    expect(usageNotice({ ...base, raw: '110', transformerFactor: 40 })).toEqual({
      amount: 400,
      below: false,
      factor: 4,
    });
  });
  it('meldet einen kleineren Stand', () => {
    expect(usageNotice({ ...base, raw: '90' })).toMatchObject({ amount: -10, below: true });
  });
  it('nachfüllbar: Verbrauch aus Bestand samt Lieferungen, nie eine Warnung', () => {
    const tank = state({ accepts_deliveries: true, refilled_since: '500', current_value: '600' });
    expect(usageNotice({ ...base, state: tank, raw: '200' })).toEqual({
      amount: 400,
      below: false,
      factor: null,
    });
    expect(usageNotice({ ...base, state: tank, raw: '700' })).toBeNull();
  });
  it('schweigt ohne gültige Zahl, ohne letzten Stand und vor der letzten Ablesung', () => {
    expect(usageNotice({ ...base, raw: '' })).toBeNull();
    expect(usageNotice({ ...base, raw: '1.2' })).toBeNull();
    expect(usageNotice({ ...base, raw: '110', state: null })).toBeNull();
    expect(usageNotice({ ...base, raw: '90', at: new Date('2026-12-01T12:00:00Z') })).toBeNull();
    expect(usageNotice({ ...base, raw: '90', at: new Date('') })).toBeNull();
  });
});
