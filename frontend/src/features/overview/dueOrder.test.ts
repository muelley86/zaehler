import { describe, expect, it } from 'vitest';

import { dashboardItem } from '@/features/dashboard/testFixtures';

import { inRoundOrder, isItemDue } from './dueOrder';
import type { OverviewItem } from './monthTable';

const NOW = new Date('2027-01-15T12:00');

function item(overrides: Partial<OverviewItem> = {}): OverviewItem {
  return { ...dashboardItem(), pending_reading_at: null, ...overrides };
}

const at = (id: number, name: string, main: string | null, location: string | null): OverviewItem =>
  item({ id, name, main_location_name: main, location_name: location });

describe('inRoundOrder', () => {
  it('fällige nach Hauptstandort, Standort, Name; ohne Angabe zuletzt', () => {
    const items = [
      at(1, 'ohne alles', null, null),
      at(2, 'Zulauf', 'Hof', 'Keller'),
      at(3, 'Abgang', 'Hof', 'Keller'),
      at(4, 'Dach', 'Hof', null),
      at(5, 'Öfen', 'Hof', 'Anbau'),
      at(6, 'Werk', 'Garten', 'Zaun'),
      item({ id: 7, name: 'abgelesen', last_reading_at: '2027-01-14T12:00:00' }),
    ];
    const due = items.filter((one) => isItemDue(one, NOW));
    expect(inRoundOrder(due).map((i) => i.id)).toEqual([6, 5, 3, 2, 4, 1]);
    expect(items[0]!.id).toBe(1);
  });
});

describe('isItemDue', () => {
  it('Offline-Stand zählt als abgelesen', () => {
    const stale = { last_reading_at: '2026-11-01T12:00:00' };
    expect(isItemDue(item(stale), NOW)).toBe(true);
    expect(isItemDue(item({ ...stale, pending_reading_at: '2027-01-14T12:00:00' }), NOW)).toBe(
      false,
    );
    expect(isItemDue(item({ pending_reading_at: '2027-01-14T12:00:00' }), NOW)).toBe(false);
  });

  it('älterer Offline-Stand verdrängt die neuere Server-Ablesung nicht', () => {
    const both = item({
      last_reading_at: '2027-01-14T12:00:00',
      pending_reading_at: '2026-01-01T12:00:00',
    });
    expect(isItemDue(both, NOW)).toBe(false);
  });

  it('ohne aktives Register nie fällig', () => {
    expect(isItemDue(item({ registers: [] }), NOW)).toBe(false);
  });
});
