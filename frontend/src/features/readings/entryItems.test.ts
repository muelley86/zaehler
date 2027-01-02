import { describe, expect, it } from 'vitest';

import type { EntryRead, Me, MeasuringPointRead } from '@/lib/types';

import { entriesToCsv } from './entriesCsv';
import {
  buildRegisterIndex,
  dayLabel,
  entriesToItems,
  groupByDay,
  itemDelta,
  itemEditable,
  type EntryItem,
  codeLabel,
  type RegisterInfo,
} from './entryItems';
import { deltaText, isSuspicious } from './entryText';

const NOW = new Date('2027-01-02T12:00:00+01:00');

function points(
  meter: { transformer_factor?: number | null; accepts_deliveries?: boolean } = {},
): MeasuringPointRead[] {
  return [
    {
      id: 1,
      name: '=Tank; Nord',
      type: 'heating',
      location_id: 3,
      location_name: 'Heizraum',
      physical_meters: [
        {
          id: 10,
          serial_number: 'SN-1',
          transformer_factor: meter.transformer_factor ?? null,
          registers: [
            {
              id: 100,
              obis_code: '1.8.0',
              label: 'Bezug',
              unit: 'kWh',
              accepts_deliveries: meter.accepts_deliveries ?? false,
            },
          ],
        },
      ],
    },
  ] as unknown as MeasuringPointRead[];
}

function reading(at: string, over: Record<string, unknown> = {}): EntryRead {
  return {
    kind: 'reading',
    previous_value: '100.5',
    delivery: null,
    reading: {
      id: 5,
      register_id: 100,
      value: '112.75',
      reading_at: at,
      note: null,
      created_at: '2027-01-02T08:00:00Z',
      created_by_user_id: 7,
      created_by_username: 'erfasser',
      photos: [],
    },
    ...over,
  } as unknown as EntryRead;
}

const DELIVERY = {
  kind: 'delivery',
  previous_value: null,
  reading: null,
  delivery: {
    id: 5,
    register_id: 100,
    amount: '1500.5',
    delivery_at: '2026-12-30T10:00:00Z',
    note: 'Rechnung "A"',
    created_at: '2026-12-30T11:00:00Z',
    created_by_user_id: 7,
    created_by_username: 'erfasser',
  },
} as unknown as EntryRead;

const toItems = (entries: EntryRead[], meter = {}) =>
  entriesToItems(entries, buildRegisterIndex(points(meter)));
const only = (entry: EntryRead, meter = {}): EntryItem => toItems([entry], meter)[0]!;
const user = (role: string, id = 7) => ({ id, role }) as unknown as Me;

describe('entriesToItems', () => {
  it('trennt Stände und Lieferungen mit gleicher Nummer und lässt Unbekanntes weg', () => {
    const unknown = reading('2027-01-02T08:00:00Z', { reading: { register_id: 999 } });
    expect(toItems([reading('2027-01-02T08:00:00Z'), DELIVERY, unknown]).map((i) => i.key)).toEqual(
      ['r-5', 'd-5'],
    );
  });

  it('ordnet nach Ortszeit dem Tag zu', () => {
    expect(only(reading('2026-12-31T23:30:00Z')).day).toBe('2027-01-01');
  });
});

describe('codeLabel', () => {
  const info = (mpId: number, obisCode: string, label: string) =>
    ({ mpId, obisCode, label }) as unknown as RegisterInfo;
  const index = new Map([
    [1, info(1, 'heat.0', 'Tankstand')],
    [2, info(2, 'heat.0', 'Betriebsstunden')],
    [3, info(3, '1.8.0', 'Bezug')],
  ]);

  it('nennt alle Bezeichnungen, wenn ein interner Code Verschiedenes heißt', () => {
    expect(codeLabel('heat.0', index)).toBe('Tankstand / Betriebsstunden');
    expect(codeLabel('heat.0', index, new Set([2]))).toBe('Betriebsstunden');
    expect(codeLabel('1.8.0', index)).toBe('1.8.0');
    expect(codeLabel('heat.9', index)).toBe('heat.9');
  });
});

describe('itemDelta', () => {
  it('rechnet den Wandlerfaktor ein', () => {
    const item = only(reading('2027-01-02T08:00:00Z'), { transformer_factor: 40 });
    expect(itemDelta(item)).toBe(490);
    expect(deltaText(item)).toBe('+490');
  });

  it.each(['correction', 'delivery'])('%s hat keinen Verbrauch', (kind) => {
    const entry =
      kind === 'delivery' ? DELIVERY : reading('2027-01-02T08:00:00Z', { kind: 'correction' });
    expect(itemDelta(only(entry))).toBeNull();
  });

  it('ein sinkender Stand fällt nur auf, wenn sich nichts nachfüllen lässt', () => {
    const falling = reading('2027-01-02T08:00:00Z', { previous_value: '200' });
    expect(isSuspicious(only(falling))).toBe(true);
    expect(isSuspicious(only(falling, { accepts_deliveries: true }))).toBe(false);
  });
});

describe('itemEditable', () => {
  const item = only(reading('2027-01-02T08:00:00Z'));
  const created = new Date('2027-01-02T08:00:00Z').getTime();
  const DAY = 24 * 3600_000;

  it('Erfasser: nur eigene, bis 24 Stunden danach', () => {
    expect(itemEditable(item, user('recorder'), created + DAY)).toBe(true);
    expect(itemEditable(item, user('recorder'), created + DAY + 1)).toBe(false);
    expect(itemEditable(item, user('recorder', 8), created)).toBe(false);
  });

  it('Admin immer, Leser nie, Lieferungen nur Admin', () => {
    expect(itemEditable(item, user('admin', 1), created + 99 * DAY)).toBe(true);
    expect(itemEditable(item, user('reader'), created)).toBe(false);
    expect(itemEditable(only(DELIVERY), user('recorder'), created)).toBe(false);
    expect(itemEditable(only(DELIVERY), user('admin'), created)).toBe(true);
  });
});

describe('Tage', () => {
  it('gruppiert, neueste zuerst', () => {
    const items = toItems([DELIVERY, reading('2027-01-02T08:00:00Z')]);
    expect(groupByDay(items).map(([day, group]) => [day, group.length])).toEqual([
      ['2027-01-02', 1],
      ['2026-12-30', 1],
    ]);
  });

  it('nennt immer das Datum', () => {
    expect(dayLabel('2027-01-02', NOW)).toBe('Heute, 02.01.2027');
    expect(dayLabel('2027-01-01', NOW)).toBe('Gestern, 01.01.2027');
    expect(dayLabel('2026-12-30', NOW)).toBe('30.12.2026');
  });

  it('trifft „Gestern“ auch am Tag nach der Zeitumstellung', () => {
    expect(dayLabel('2026-03-28', new Date('2026-03-29T23:30:00+02:00'))).toBe(
      'Gestern, 28.03.2026',
    );
  });
});

describe('entriesToCsv', () => {
  it('schützt Formeln und Trennzeichen und schreibt Werte mit Komma', () => {
    const [header, first, second] = entriesToCsv(
      toItems([reading('2027-01-02T08:00:00Z'), DELIVERY]),
    ).split('\n');
    expect(header).toMatch(/^Datum;Art;Messstelle;Standort;Typ;/);
    expect(first).toContain(`Erfassung;"'=Tank; Nord";Heizraum;`);
    expect(first).toContain(';112,75;kWh;;erfasser;');
    expect(second).toContain(';Lieferung;');
    expect(second).toContain(';1500,5;kWh;"Rechnung ""A""";erfasser;');
  });
});
