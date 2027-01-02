/** Monatstabelle: Aufbau, Zellzustände und Bedienung aus Sicht der Nutzer. */

import { act, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cp, dashboardItem, virtualItem } from '@/features/dashboard/testFixtures';

import { MonthTable } from './MonthTableView';
import { buildMonthGroups, type MonthGroup, type MonthRow, type OverviewItem } from './monthTable';
import { monthWindow } from './monthWindow';

const NOW = new Date('2027-01-15T12:00');
const MONTHS = monthWindow(NOW).months;
const YEARLY = { reading_interval_days: 365 };

beforeEach(() => vi.useFakeTimers({ now: NOW, toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

const kwh = (month: string, value: string, obis = '1.8.0') => cp(`${month}-01`, value, 'kWh', obis);

/** Abgelesen bis Ende November, Dezember und Januar fehlen. */
function item(overrides: Partial<OverviewItem> = {}): OverviewItem {
  return {
    ...dashboardItem({
      id: 7,
      name: 'Strom Werkstatt',
      location_id: 1,
      location_name: 'Anbau',
      last_reading_at: '2026-11-30T23:59:59',
      consumption: [kwh('2026-10', '1234.567'), kwh('2026-11', '617.25')],
    }),
    pending_reading_at: null,
    ...overrides,
  };
}

const groupsOf = (items: OverviewItem[], virtual = [] as ReturnType<typeof virtualItem>[]) =>
  buildMonthGroups(items, virtual, MONTHS, NOW);

const rowHref = (row: MonthRow) =>
  row.virtual ? `/admin/virtual/${row.mpId}` : `/?mp=${row.mpId}`;
const gapHref = (row: MonthRow) => `/erfassen?mp=${row.mpId}&monat=${row.gapMonth ?? ''}`;

interface Options {
  selectedMpId?: number | null;
  rowHref?: typeof rowHref;
  gapHref?: typeof gapHref | null;
  months?: string[];
}

function table(groups: MonthGroup[], options: Options = {}) {
  return (
    <MemoryRouter>
      <MonthTable
        groups={groups}
        months={MONTHS}
        rowHref={rowHref}
        gapHref={gapHref}
        {...options}
      />
    </MemoryRouter>
  );
}

const show = (items: OverviewItem[], options?: Options) => render(table(groupsOf(items), options));

const rowNamed = (name: RegExp) => screen.getByRole('row', { name });
const allCells = (row: HTMLElement) => within(row).getAllByRole('cell');
/** Die Monate: Zellen zwischen Zeilenkopf und Summe. */
const cellsIn = (row: HTMLElement) => allCells(row).slice(0, -1);

describe('Aufbau', () => {
  it('der laufende Monat wechselt mit dem gemeinsamen Zeitpunkt', () => {
    show([item()]);
    expect(screen.getByText('Januar 2027, laufender Monat')).toBeInTheDocument();
    vi.setSystemTime(new Date('2027-02-01T08:00'));
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(screen.queryByText(/laufender Monat/)).toBeNull();
  });

  it('eine Tabelle mit Spaltenköpfen je Monat und Zeilenkopf je Messstelle', () => {
    show([item()]);
    expect(screen.getByRole('table', { name: /Verbrauch je Messstelle und Monat/ })).toBeVisible();
    const columns = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(columns).toHaveLength(14);
    expect(screen.getByRole('columnheader', { name: 'Summe des Zeitraums' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Februar 2026' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: /Strom Werkstatt/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Strom Werkstatt' })).toHaveAttribute('href', '/?mp=7');
  });

  it('Jahr steht beim ersten Monat und im Januar, der laufende Monat ist benannt', () => {
    show([item()]);
    const first = screen.getByRole('columnheader', { name: 'Februar 2026' });
    expect(within(first).getByText('2026')).toBeInTheDocument();
    const march = screen.getByRole('columnheader', { name: 'März 2026' });
    expect(within(march).queryByText('2026')).not.toBeInTheDocument();
    const current = screen.getByRole('columnheader', { name: 'Januar 2027, laufender Monat' });
    expect(within(current).getByText('2027')).toBeInTheDocument();
  });

  it('jede Gruppe ist ein eigener Tabellenkörper mit Gruppenkopf', () => {
    show([item(), item({ id: 8, name: 'Wasser Hof', location_id: 2, location_name: 'Hof' })]);
    const head = screen.getByText('Hof');
    expect(head).toHaveAttribute('scope', 'rowgroup');
    const body = head.closest('tbody')!;
    expect(within(body).getByRole('link', { name: 'Wasser Hof' })).toBeInTheDocument();
    expect(within(body).queryByText('Strom Werkstatt')).not.toBeInTheDocument();
  });

  it('am Handy nur die übergebenen Monate', () => {
    const months = MONTHS.slice(-4);
    render(table(buildMonthGroups([item()], [], months, NOW), { months }));
    expect(screen.getAllByRole('columnheader')).toHaveLength(6);
  });

  it('Fußzeile erklärt die taggenaue Verteilung', () => {
    show([item()]);
    expect(screen.getByText(/taggenau/)).toBeInTheDocument();
  });
});

describe('Zeilenkopf', () => {
  const twoWay = {
    registers: [
      { obis_code: '1.8.0', label: 'Bezug', unit: 'kWh' },
      { obis_code: '2.8.0', label: 'Einspeisung', unit: 'kWh' },
    ],
  };

  it('nennt Art, Einheit und Fälligkeit in Worten', () => {
    show([item()]);
    const head = screen.getByRole('rowheader', { name: /Strom Werkstatt/ });
    expect(within(head).getByRole('img', { name: 'Strom' })).toBeInTheDocument();
    expect(within(head).getByText('kWh')).toBeInTheDocument();
    expect(within(head).getByText('Fällig')).toBeInTheDocument();
  });

  it('mehrere Zeilen: Einspeisung ist benannt, „Fällig“ steht nur an der ersten', () => {
    show([item(twoWay)]);
    const [bezug, einspeisung] = screen.getAllByRole('rowheader', { name: /Strom Werkstatt/ });
    expect(within(bezug!).queryByText('Einspeisung')).not.toBeInTheDocument();
    expect(within(bezug!).getByText('Fällig')).toBeInTheDocument();
    expect(within(einspeisung!).getByText('Einspeisung')).toBeInTheDocument();
    expect(within(einspeisung!).queryByText('Fällig')).not.toBeInTheDocument();
  });

  it('„Fällig“ steht an der ersten fälligen Zeile, wenn davor ein ausgebauter Zähler steht', () => {
    show([item({ registers: [{ obis_code: '2.8.0', label: 'Einspeisung', unit: 'kWh' }] })]);
    const [removed, active] = screen.getAllByRole('rowheader', { name: /Strom Werkstatt/ });
    expect(within(removed!).queryByText('Fällig')).not.toBeInTheDocument();
    expect(within(active!).getByText('Fällig')).toBeInTheDocument();
  });

  it('ohne Register steht nur der Name da', () => {
    show([item({ registers: [], consumption: [] })]);
    expect(screen.getByRole('rowheader', { name: /Strom Werkstatt/ })).toHaveTextContent(
      /^Strom Werkstatt$/,
    );
  });

  it('gewählte Zeile trägt aria-current, eine verrechnete mit gleicher Nummer nicht', () => {
    const groups = groupsOf(
      [item(), item({ id: 8, name: 'Strom Büro' })],
      [virtualItem({ id: 7, name: 'Summe' })],
    );
    render(table(groups, { selectedMpId: 7 }));
    const current = (name: string) =>
      screen.getByRole('link', { name }).getAttribute('aria-current');
    expect(current('Strom Werkstatt')).toBe('true');
    expect(current('Strom Büro')).toBeNull();
    expect(current('Summe')).toBeNull();
  });

  it('verrechnete Zeile führt zu ihrer Detailseite', () => {
    render(table(groupsOf([], [virtualItem({ id: 3, name: 'Summe' })])));
    expect(screen.getByText('Verrechnet')).toHaveAttribute('scope', 'rowgroup');
    expect(screen.getByRole('link', { name: 'Summe' })).toHaveAttribute('href', '/admin/virtual/3');
  });
});

describe('Zellen', () => {
  it('Band ist eine Zelle über alle fehlenden Monate mit einem Plus', () => {
    show([item()]);
    const link = screen.getByRole('link', { name: 'Stand für Strom Werkstatt nachtragen' });
    expect(link).toHaveAttribute('href', '/erfassen?mp=7&monat=2026-12');
    expect(link.querySelectorAll('svg')).toHaveLength(1);
    expect(link.closest('td')).toHaveAttribute('colspan', '2');
    expect(cellsIn(rowNamed(/Strom Werkstatt/))).toHaveLength(11);
  });

  it('offene Monate sind leer und führen ebenfalls zum Erfassen', () => {
    show([item(YEARLY)]);
    const links = screen.getAllByRole('link', { name: /^Stand für Strom Werkstatt nachtragen/ });
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'Stand für Strom Werkstatt nachtragen, Dezember 2026 offen',
      'Stand für Strom Werkstatt nachtragen, Januar 2027 offen',
    ]);
    for (const link of links) {
      expect(link).toHaveAttribute('href', '/erfassen?mp=7&monat=2026-12');
      expect(link).toHaveTextContent(/^$/);
      expect(link.closest('td')).not.toHaveAttribute('colspan');
    }
    // Per Tab nur einmal anhalten, sonst wären es bei jährlicher Ablesung bis zu zwölf Stopps.
    expect(links.map((link) => link.tabIndex)).toEqual([0, -1]);
  });

  it('Leser: Band sichtbar, aber kein Link', () => {
    show([item()], { gapHref: null });
    const cells = cellsIn(rowNamed(/Strom Werkstatt/));
    expect(cells.at(-1)).toHaveAttribute('colspan', '2');
    expect(cells.at(-1)).toHaveTextContent('Stand fehlt');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('Leser: offene Monate sind benannt, aber kein Link', () => {
    show([item(YEARLY)], { gapHref: null });
    expect(cellsIn(rowNamed(/Strom Werkstatt/)).at(-1)).toHaveTextContent('noch nicht abgelesen');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('teilweiser Monat nennt „bis 12.12.“', () => {
    show([
      item({
        last_reading_at: '2026-12-12T10:00:00',
        consumption: [kwh('2026-12', '45.67')],
      }),
    ]);
    const cell = screen.getByText('bis 12.12.').closest('td')!;
    expect(within(cell).getByText('45,7')).toBeInTheDocument();
    expect(within(cell).getByText('45,67 kWh')).toBeInTheDocument();
    expect(within(cell).getByTitle('45,67 kWh, bis 12.12.')).toBeInTheDocument();
  });

  it('genauer Wert mit Einheit steht für Vorleseprogramme', () => {
    show([item()]);
    const exact = screen.getByText('1.234,567 kWh');
    expect(exact).toHaveClass('sr-only');
    const cell = exact.closest('td')!;
    expect(within(cell).getByText('1.235')).toHaveAttribute('aria-hidden', 'true');
    expect(within(cell).getByTitle('1.234,567 kWh')).toBeInTheDocument();
  });

  it('Tönung folgt dem Anteil am Zeilenmaximum', () => {
    show([item()]);
    const share = (value: string) => screen.getByTitle(value).style.getPropertyValue('--share');
    expect(share('1.234,567 kWh')).toBe('100%');
    expect(share('617,25 kWh')).toBe('50%');
  });

  it('ausstehender Monat nennt den Offline-Stand', () => {
    show([item({ pending_reading_at: '2027-01-10T12:00:00' })]);
    const cell = cellsIn(rowNamed(/Strom Werkstatt/)).at(-1)!;
    expect(within(cell).getByText('…')).toBeInTheDocument();
    expect(within(cell).getByText('Offline erfasst, noch nicht übertragen')).toBeInTheDocument();
    expect(within(cell).getByTitle('Offline erfasst, noch nicht übertragen')).toBeInTheDocument();
  });

  it('Monat ohne Daten zeigt einen Strich und heißt „keine Daten“', () => {
    show([item()]);
    const cell = cellsIn(rowNamed(/Strom Werkstatt/))[0]!;
    expect(within(cell).getByText('–')).toHaveAttribute('aria-hidden', 'true');
    expect(within(cell).getByText('keine Daten')).toHaveClass('sr-only');
  });
});

describe('Summe', () => {
  const sumOf = (name: RegExp) => allCells(rowNamed(name)).at(-1)!;

  it('steht als letzte Zelle, gerundet sichtbar und genau für Vorleseprogramme', () => {
    show([item()]);
    const cell = sumOf(/Strom Werkstatt/);
    expect(within(cell).getByText('1.852')).toHaveAttribute('aria-hidden', 'true');
    expect(within(cell).getByText('1.851,817 kWh')).toHaveClass('sr-only');
  });

  it('ohne Werte ein Strich', () => {
    show([item({ consumption: [] })]);
    expect(sumOf(/Strom Werkstatt/)).toHaveTextContent('–keine Daten');
  });

  it('nicht geladen ist nicht „keine Daten“', () => {
    render(
      table(buildMonthGroups([item({ consumption: [] })], [], MONTHS, NOW, { loaded: false })),
    );
    expect(sumOf(/Strom Werkstatt/)).toHaveTextContent('–nicht geladen');
  });
});

describe('Neuzeichnen', () => {
  it('bei gleichen Angaben gar nicht, bei neuer Auswahl nur die betroffenen Zeilen', () => {
    const groups = groupsOf([1, 2, 3, 4].map((id) => item({ id, name: `Zähler ${id}` })));
    const spy = vi.fn(rowHref);
    const drawn = () => spy.mock.calls.map(([row]) => row.mpId);

    const { rerender } = render(table(groups, { rowHref: spy, selectedMpId: 1 }));
    expect(drawn()).toEqual([1, 2, 3, 4]);

    spy.mockClear();
    rerender(table(groups, { rowHref: spy, selectedMpId: 1 }));
    expect(drawn()).toEqual([]);

    rerender(table(groups, { rowHref: spy, selectedMpId: 2 }));
    expect(drawn()).toEqual([1, 2]);
  });
});
