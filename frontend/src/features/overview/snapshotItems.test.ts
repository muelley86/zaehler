import { describe, expect, it } from 'vitest';

import type { MasterDataSnapshot } from '@/lib/offline/db';

import { snapshot, snapshotPoint } from './testSnapshot';
import { itemsFromSnapshot, mpIdByRegister } from './snapshotItems';

describe('itemsFromSnapshot', () => {
  it('liefert Stammdaten und aktive Register ohne Verbräuche und Summen', () => {
    const [item] = itemsFromSnapshot(snapshot([snapshotPoint(3, [31, 32])]));
    expect(item).toMatchObject({
      id: 3,
      name: 'Messstelle 3',
      location_name: 'Keller',
      last_reading_at: '2026-10-01T10:00:00Z',
      reading_interval_days: 35,
      consumption: [],
      totals: [],
      pending_reading_at: null,
    });
    expect(item!.registers).toEqual([
      { obis_code: '1.8.31', label: 'Bezug', unit: 'kWh' },
      { obis_code: '1.8.32', label: 'Bezug', unit: 'kWh' },
    ]);
  });

  it('lässt ausgebaute Zähler und stillgelegte Register weg', () => {
    const point = snapshotPoint(3, [31, 32]);
    const meter = point.physical_meters[0]!;
    const changed = {
      ...point,
      physical_meters: [
        { ...meter, removed_at: '2026-01-01T00:00:00Z' },
        { ...meter, registers: meter.registers.map((r) => ({ ...r, is_active: r.id === 32 })) },
      ],
    };
    const [item] = itemsFromSnapshot(snapshot([changed]));
    expect(item!.registers.map((r) => r.obis_code)).toEqual(['1.8.32']);
  });

  it('nimmt bei alten Abbildern die letzte Ablesung aus den Ständen', () => {
    const { last_reading_at: _omitted, ...old } = snapshotPoint(3, [31]);
    const data: MasterDataSnapshot = {
      ...snapshot([old]),
      statesByMpId: {
        3: [
          {
            register_id: 31,
            physical_meter_id: 1,
            obis_code: '1.8.31',
            label: 'Bezug',
            unit: 'kWh',
            is_active: true,
            accepts_deliveries: false,
            last_reading_at: '2026-09-09T09:00:00Z',
            last_reading_value: '5',
            refilled_since: '0',
            current_value: '5',
          },
        ],
      },
    };
    expect(itemsFromSnapshot(data)[0]!.last_reading_at).toBe('2026-09-09T09:00:00Z');
  });

  it('ordnet jedes Register seiner Messstelle zu', () => {
    const map = mpIdByRegister(snapshot([snapshotPoint(3, [31, 32]), snapshotPoint(4, [41])]));
    expect([...map]).toEqual([
      [31, 3],
      [32, 3],
      [41, 4],
    ]);
  });
});
