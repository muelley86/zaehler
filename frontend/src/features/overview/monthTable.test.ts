import { describe, expect, it } from 'vitest';

import { cp, dashboardItem, virtualItem } from '@/features/dashboard/testFixtures';

import { buildMonthGroups, formatCell, type MonthRow, type OverviewItem } from './monthTable';
import { monthWindow } from './monthWindow';

const NOW = new Date('2027-01-15T12:00');
const MONTHS = monthWindow(NOW).months;

function item(overrides: Partial<OverviewItem> = {}): OverviewItem {
  return { ...dashboardItem(), pending_reading_at: null, ...overrides };
}

const kwh = (month: string, value: string, obis = '1.8.0') => cp(`${month}-01`, value, 'kWh', obis);

function rowsOf(items: OverviewItem[], months = MONTHS): MonthRow[] {
  return buildMonthGroups(items, [], months, NOW).flatMap((g) => g.rows);
}

function onlyRow(overrides: Partial<OverviewItem>, months = MONTHS): MonthRow {
  const rows = rowsOf([item(overrides)], months);
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

const cell = (row: MonthRow, month: string) => row.cells.find((c) => c.month === month)!;
const states = (row: MonthRow) => row.cells.map((c) => c.state);

describe('Zellzustände', () => {
  it('vollständig, wenn L am Monatsende oder später liegt', () => {
    const row = onlyRow({
      last_reading_at: '2026-12-31T23:59:59',
      consumption: [kwh('2026-12', '10')],
    });
    expect(cell(row, '2026-12')).toMatchObject({ state: 'full', value: 10, share: 1 });
  });

  it('teilweise, wenn L im Monat liegt', () => {
    const row = onlyRow({
      last_reading_at: '2026-12-12T10:00:00',
      consumption: [kwh('2026-12', '10')],
    });
    expect(cell(row, '2026-12')).toMatchObject({ state: 'partial', value: 10, share: null });
  });

  it('L zählt als lokaler Tag: kurz vor Mitternacht UTC ist in Berlin schon Januar', () => {
    const row = onlyRow({
      last_reading_at: '2026-12-31T23:30:00Z',
      consumption: [kwh('2026-12', '10'), kwh('2027-01', '1')],
    });
    expect(cell(row, '2026-12').state).toBe('full');
    expect(cell(row, '2027-01').state).toBe('partial');
  });

  it('Lücke bis zum laufenden Monat, wenn fällig', () => {
    const row = onlyRow({
      last_reading_at: '2026-11-30T12:00:00',
      consumption: [kwh('2026-11', '10')],
    });
    expect(cell(row, '2026-12').state).toBe('gap');
    expect(cell(row, '2027-01').state).toBe('gap');
    expect(row.due).toBe(true);
    expect(row.gapMonth).toBe('2026-12');
  });

  it('offen, wenn nicht fällig', () => {
    const row = onlyRow({
      last_reading_at: '2026-11-30T12:00:00',
      reading_interval_days: 365,
      consumption: [kwh('2026-11', '10')],
    });
    expect(cell(row, '2026-12').state).toBe('open');
    expect(cell(row, '2027-01').state).toBe('open');
    expect(row.due).toBe(false);
    expect(row.gapMonth).toBe('2026-12');
  });

  it('keine Daten vor der ersten Ablesung und im Monat der ersten Ablesung', () => {
    const row = onlyRow({ last_reading_at: '2026-11-30T12:00:00' });
    expect(cell(row, '2026-02').state).toBe('none');
    expect(cell(row, '2026-11')).toEqual({
      month: '2026-11',
      state: 'none',
      value: null,
      share: null,
    });
  });

  it('nur der laufende Monat fehlt: kein Monatsende', () => {
    const row = onlyRow({
      last_reading_at: '2026-12-31T23:59:59',
      consumption: [kwh('2026-12', '10')],
    });
    expect(row.gapMonth).toBeNull();
  });

  it('geblättertes Fenster ganz nach L ist komplett Lücke', () => {
    const { months } = monthWindow(new Date('2026-01-15T12:00'));
    const row = onlyRow({ last_reading_at: '2025-01-31T12:00:00' }, months);
    expect(months).not.toContain('2026-12');
    expect(states(row)).toEqual(Array<string>(12).fill('gap'));
    expect(row.gapMonth).toBe('2026-01');
  });

  it('nie abgelesen: Band nur im laufenden Monat', () => {
    const row = onlyRow({});
    expect(states(row)).toEqual([...Array<string>(11).fill('none'), 'gap']);
    expect(row.gapMonth).toBeNull();
  });

  it('nie abgelesen: im zurückgeblätterten Fenster keine Lücke', () => {
    const row = onlyRow({}, monthWindow(new Date('2026-01-15T12:00')).months);
    expect(states(row)).toEqual(Array<string>(12).fill('none'));
  });

  it('neuer Zähler ohne Stand: Band nach dem letzten Wert', () => {
    const row = onlyRow({ consumption: [kwh('2026-09', '10'), kwh('2026-10', '5')] });
    expect(cell(row, '2026-10')).toMatchObject({ state: 'full', value: 5 });
    expect(states(row).slice(-3)).toEqual(['gap', 'gap', 'gap']);
    expect(cell(row, '2026-08').state).toBe('none');
  });

  it('kein aktives Register: nie Lücke, nie offen', () => {
    const row = onlyRow({
      registers: [],
      last_reading_at: '2026-10-31T12:00:00',
      consumption: [kwh('2026-10', '10')],
    });
    expect(states(row).slice(-4)).toEqual(['full', 'none', 'none', 'none']);
    expect(row.due).toBe(false);
    expect(row.gapMonth).toBeNull();
  });

  it('ausstehender Offline-Stand', () => {
    const row = onlyRow({
      last_reading_at: '2026-11-30T12:00:00',
      pending_reading_at: '2027-01-10T12:00:00',
    });
    expect(cell(row, '2026-12').state).toBe('pending');
    expect(cell(row, '2027-01').state).toBe('pending');
    expect(row.due).toBe(false);
    expect(row.gapMonth).toBeNull();
    expect(row.lastReadingAt).toBe('2026-11-30T12:00:00');
  });

  it('neuer Zähler mit ausstehendem Stand: ausstehend nach dem letzten Wert', () => {
    const row = onlyRow({
      last_reading_at: null,
      pending_reading_at: '2026-12-20T12:00:00',
      consumption: [kwh('2026-10', '10')],
    });
    expect(states(row).slice(-5)).toEqual(['none', 'full', 'pending', 'pending', 'open']);
    expect(row.gapMonth).toBeNull();
  });

  it('nach dem Monat des ausstehenden Stands wieder offen oder Lücke', () => {
    const row = onlyRow({
      last_reading_at: '2026-09-30T12:00:00',
      pending_reading_at: '2026-10-31T12:00:00',
    });
    expect(states(row).slice(-4)).toEqual(['pending', 'gap', 'gap', 'gap']);
    expect(row.gapMonth).toBe('2026-12');
  });
});

describe('Zeile nur aus dem Verbrauch', () => {
  const removedFeedIn = {
    consumption: [kwh('2026-09', '7', '2.8.0'), kwh('2026-10', '10')],
  };

  it.each([
    ['fällig', { last_reading_at: '2026-10-31T12:00:00' }, 'gap'],
    [
      'nicht fällig',
      { last_reading_at: '2026-10-31T12:00:00', reading_interval_days: 365 },
      'open',
    ],
    [
      'ausstehend',
      {
        last_reading_at: '2026-10-31T12:00:00',
        pending_reading_at: '2027-01-10T12:00:00',
      },
      'pending',
    ],
  ])('%s: keine Lücken, die aktive Zeile bleibt wie bisher', (_, overrides, expected) => {
    const [active, removed] = rowsOf([item({ ...removedFeedIn, ...overrides })]);
    expect(states(active!).slice(-4)).toEqual(['full', expected, expected, expected]);
    expect(removed).toMatchObject({ direction: 'einspeisung', due: false, gapMonth: null });
    expect(states(removed!).slice(-5)).toEqual(['full', 'none', 'none', 'none', 'none']);
  });
});

describe('Zeilen', () => {
  it('HT und NT eine Zeile, Einspeisung eigene', () => {
    const rows = rowsOf([
      item({
        registers: [
          { obis_code: '1.8.1', label: 'HT', unit: 'kWh' },
          { obis_code: '1.8.2', label: 'NT', unit: 'kWh' },
          { obis_code: '2.8.0', label: 'Einspeisung', unit: 'kWh' },
        ],
        last_reading_at: '2026-12-31T23:59:59',
        consumption: [
          kwh('2026-12', '100', '1.8.1'),
          kwh('2026-12', '50', '1.8.2'),
          kwh('2026-12', '7', '2.8.0'),
        ],
      }),
    ]);
    expect(rows.map((r) => [r.direction, cell(r, '2026-12').value])).toEqual([
      ['bezug', 150],
      ['einspeisung', 7],
    ]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(2);
  });

  it('Summen ohne Fließkomma-Reste', () => {
    const row = onlyRow({
      consumption: [kwh('2026-12', '0.1', '1.8.1'), kwh('2026-12', '0.2', '1.8.2')],
    });
    expect(cell(row, '2026-12').value).toBe(0.3);
  });

  it('h und L nie addiert', () => {
    const rows = rowsOf([
      item({
        type: 'heating',
        registers: [
          { obis_code: 'hours', label: 'Stunden', unit: 'h' },
          { obis_code: 'oil', label: 'Öl', unit: 'L' },
        ],
        consumption: [cp('2026-12-01', '3', 'h', 'hours'), cp('2026-12-01', '4', 'L', 'oil')],
      }),
    ]);
    expect(rows.map((r) => [r.unit, cell(r, '2026-12').value])).toEqual([
      ['h', 3],
      ['L', 4],
    ]);
  });

  it('Tönung ist der Anteil am Zeilenmaximum', () => {
    const row = onlyRow({
      last_reading_at: '2026-12-31T23:59:59',
      consumption: [kwh('2026-10', '200'), kwh('2026-11', '50'), kwh('2026-12', '-5')],
    });
    expect(cell(row, '2026-10').share).toBe(1);
    expect(cell(row, '2026-11').share).toBe(0.25);
    expect(cell(row, '2026-12').share).toBe(0);
  });
});

describe('Gruppen', () => {
  it('Gruppen alphabetisch, „Ohne Standort“ und dann „Verrechnet“ zuletzt', () => {
    const groups = buildMonthGroups(
      [
        item({ id: 1, name: 'B' }),
        item({ id: 2, name: 'Z', location_id: 5, location_name: 'Zentrale' }),
        item({ id: 3, name: 'Übergabe', location_id: 4, location_name: 'Anbau' }),
        item({ id: 4, name: 'Keller', location_id: 4, location_name: 'Anbau' }),
      ],
      [virtualItem({ id: 1, name: 'Summe' })],
      MONTHS,
      NOW,
    );
    expect(groups.map((g) => g.label)).toEqual([
      'Anbau',
      'Zentrale',
      'Ohne Standort',
      'Verrechnet',
    ]);
    expect(groups[0]!.rows.map((r) => r.name)).toEqual(['Keller', 'Übergabe']);
  });

  it('ohne Messstellen keine Gruppen', () => {
    expect(buildMonthGroups([], [], MONTHS, NOW)).toEqual([]);
  });

  it('verrechnete Zeile ohne Lücken', () => {
    const [group] = buildMonthGroups(
      [],
      [virtualItem({ consumption: [kwh('2026-10', '-3', 'virtual')] })],
      MONTHS,
      NOW,
    );
    const row = group!.rows[0]!;
    expect(row).toMatchObject({
      virtual: true,
      unit: 'kWh',
      due: false,
      lastReadingAt: null,
      gapMonth: null,
    });
    expect(cell(row, '2026-10')).toMatchObject({ state: 'full', value: -3, share: 0 });
    expect(new Set(states(row))).toEqual(new Set(['full', 'none']));
  });
});

describe('formatCell', () => {
  it('formatCell', () => {
    expect(formatCell(1234.5)).toBe('1.235');
    expect(formatCell(12.34)).toBe('12,3');
    expect(formatCell(-5)).toBe('-5,0');
    expect(formatCell(100)).toBe('100');
  });

  it('entscheidet nach dem Runden über die Nachkommastelle', () => {
    expect(formatCell(99.96)).toBe('100');
    expect(formatCell(-99.96)).toBe('-100');
    expect(formatCell(99.94)).toBe('99,9');
    expect(formatCell(99.95)).toBe('100');
  });

  it('rundet nur einmal', () => {
    expect(formatCell(12.35)).toBe('12,4');
    expect(formatCell(0.15)).toBe('0,2');
    expect(formatCell(1.45)).toBe('1,5');
  });

  it('zeigt keine negative Null', () => {
    expect(formatCell(-0.01)).toBe('0,0');
    expect(formatCell(-0.06)).toBe('-0,1');
  });
});

describe('Summe', () => {
  const two = [kwh('2026-10', '0.1'), kwh('2026-11', '0.2'), kwh('2026-12', '5')];

  it('zählt die gezeigten Monate, ohne Fließkomma-Reste', () => {
    expect(onlyRow({ consumption: two }, ['2026-10', '2026-11']).total).toBe(0.3);
  });

  it('zählt den ganzen Zeitraum, auch wenn weniger Monate gezeigt werden', () => {
    const consumption = [kwh('2024-12', '100'), kwh('2025-01', '10'), ...two];
    const total = (first: string) =>
      buildMonthGroups([item({ consumption })], [], ['2026-11'], NOW, {
        span: { first, last: '2026-11' },
      })[0]!.rows[0]!.total;
    expect(total('2025-01')).toBe(10.3);
    expect(total('')).toBe(110.3);
  });

  it('ohne Werte im Zeitraum keine Summe, Null bleibt Null', () => {
    expect(onlyRow({ consumption: two }, ['2027-01']).total).toBeNull();
    expect(onlyRow({ consumption: [kwh('2026-12', '0')] }).total).toBe(0);
  });

  it('getrennt nach Richtung, auch für verrechnete Messstellen', () => {
    const consumption = [...two, kwh('2026-12', '7', '2.8.0')];
    expect(rowsOf([item({ consumption })]).map((row) => row.total)).toEqual([5.3, 7]);
    const [group] = buildMonthGroups([], [virtualItem({ consumption: two })], MONTHS, NOW);
    expect(group!.rows[0]!.total).toBe(5.3);
  });
});
