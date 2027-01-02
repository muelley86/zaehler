/** Balken je Monat: Summen je Zählerart, getrennt nach Einheit und Richtung. */

import { describe, expect, it } from 'vitest';

import { cp, dashboardItem } from '@/features/dashboard/testFixtures';

import { monthAxis, monthlyByType, presentTypes, withGaps } from './monthlyByType';

const kwh = (month: string, value: string, obis = '1.8.0') => cp(`${month}-01`, value, 'kWh', obis);

describe('monthlyByType', () => {
  it('Balken trennen Einheiten und Einspeisung', () => {
    const heating = (id: number, unit: string, value: string) =>
      dashboardItem({ id, type: 'heating', consumption: [cp('2026-11-01', value, unit, 'x')] });
    const electricity = dashboardItem({
      id: 1,
      consumption: [kwh('2026-11', '100'), kwh('2026-11', '40', '2.8.0')],
    });
    const items = [electricity, heating(2, 'L', '7'), heating(3, 'h', '9')];

    expect(monthlyByType(items, 'electricity')).toEqual([
      { unit: 'kWh', direction: 'bezug', months: [{ month: '2026-11', value: 100 }] },
      { unit: 'kWh', direction: 'einspeisung', months: [{ month: '2026-11', value: 40 }] },
    ]);
    expect(monthlyByType(items, 'heating')).toEqual([
      { unit: 'h', direction: 'bezug', months: [{ month: '2026-11', value: 9 }] },
      { unit: 'L', direction: 'bezug', months: [{ month: '2026-11', value: 7 }] },
    ]);
  });

  it('summiert HT, NT und mehrere Messstellen je Monat, Monate aufsteigend', () => {
    const items = [
      dashboardItem({
        id: 1,
        consumption: [kwh('2026-12', '5'), kwh('2026-11', '1.5', '1.8.1'), kwh('2026-11', '2')],
      }),
      dashboardItem({ id: 2, consumption: [kwh('2026-11', '10')] }),
    ];
    expect(monthlyByType(items, 'electricity')[0]?.months).toEqual([
      { month: '2026-11', value: 13.5 },
      { month: '2026-12', value: 5 },
    ]);
  });

  it('eine gemessene 0 bleibt, ungültige Werte zählen nicht mit', () => {
    const items = [dashboardItem({ consumption: [kwh('2026-11', '0'), kwh('2026-12', 'x')] })];
    expect(monthlyByType(items, 'electricity')[0]?.months).toEqual([
      { month: '2026-11', value: 0 },
    ]);
  });

  it('ohne Werte der Zählerart gibt es keine Gruppe', () => {
    expect(monthlyByType([dashboardItem()], 'electricity')).toEqual([]);
    expect(monthlyByType([dashboardItem({ consumption: [kwh('2026-11', '1')] })], 'water')).toEqual(
      [],
    );
  });
});

describe('Monate ohne Wert', () => {
  const months = [
    { month: '2026-11', value: 3 },
    { month: '2027-01', value: 0 },
  ];

  it('stehen über den ganzen Zeitraum als Lücke, nicht als 0', () => {
    const [group] = [{ unit: 'kWh', direction: 'bezug' as const, months }];
    const axis = monthAxis('2026-10-15', '2027-02-28', [group]);
    expect(withGaps(months, axis)).toEqual([
      { month: '2026-10', value: null },
      { month: '2026-11', value: 3 },
      { month: '2026-12', value: null },
      { month: '2027-01', value: 0 },
      { month: '2027-02', value: null },
    ]);
  });

  it('offene und unsinnig lange Zeiträume reichen nur so weit wie die Werte', () => {
    const groups = [{ unit: 'kWh', direction: 'bezug' as const, months }];
    const dataOnly = ['2026-11', '2026-12', '2027-01'];
    expect(monthAxis(null, null, groups)).toEqual(dataOnly);
    expect(monthAxis('0002-01-01', '2027-01-31', groups)).toEqual(dataOnly);
    expect(monthAxis('2026-11-01', '2027-01-31', [])).toEqual([]);
  });
});

it('presentTypes nennt nur vorhandene Zählerarten in fester Reihenfolge', () => {
  const items = [dashboardItem({ type: 'heating' }), dashboardItem({ id: 2 })];
  expect(presentTypes(items)).toEqual(['electricity', 'heating']);
});
