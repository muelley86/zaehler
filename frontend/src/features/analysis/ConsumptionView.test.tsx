/** Ansicht „Verbrauch“: Zeitraum, Kennzahlen, Balken, Abweichungen und Ranking. */

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearDashboardCache } from '@/features/dashboard/useDashboardData';
import { cp, dashboardItem, virtualItem } from '@/features/dashboard/testFixtures';
import { mockDashboard } from '@/features/overview/testSetup';
import type { DashboardMeasuringPoint, MeterType, UserRole } from '@/lib/types';
import { server } from '@/tests/server';

import { renderAnalysis, stripAbortSignal } from './analysisTestSetup';

function point(id: number, name: string, type: MeterType, unit: string, current: string) {
  return dashboardItem({
    id,
    name,
    type,
    consumption: [cp('2026-12-01', current, unit, '1.8.0')],
    totals: [{ obis_code: '1.8.0', unit, direction: 'bezug', current, previous: '100' }],
  });
}

const HAUS = point(1, 'Strom Haus', 'electricity', 'kWh', '200');
const STALL = point(2, 'Strom Stall', 'electricity', 'kWh', '110');
const GARTEN = point(3, 'Wasser Garten', 'water', 'm³', '101');

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-15T12:00'), toFake: ['Date'] });
  stripAbortSignal();
});

afterEach(() => {
  clearDashboardCache();
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const show = (role: UserRole = 'admin') => renderAnalysis('/auswertungen?ansicht=verbrauch', role);
const block = (name: string) => screen.findByRole('region', { name });
const types = () => screen.getByRole('group', { name: 'Zählerart der Balken' });
const barTable = (name: string) => screen.findByRole('table', { name });
const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent);

describe('Verbrauch', () => {
  it('Zeitraum-Auswahl, Kennzahlen mit Vergleich, Balken, Abweichungen, größte Verbraucher', async () => {
    mockDashboard({ items: [HAUS, STALL, GARTEN] });
    show();
    expect(screen.getByTestId('global-date-range')).toBeInTheDocument();
    const totals = await block('Verbrauch im Zeitraum');
    expect(totals).toHaveTextContent('310 kWh');
    expect(totals).toHaveTextContent('Vergleich mit 01.06.2026 – 31.07.2026');
    expect(rowsOf(await barTable('Strom · kWh je Monat'))).toEqual([
      'Dezember 2026310 kWh',
      'Januar 2027keine Daten',
    ]);
    expect(screen.getByText('Ohne Daten: Januar 2027')).toBeInTheDocument();
    const deviations = await block('Abweichungen über 30 %');
    expect(within(deviations).getAllByRole('listitem')).toHaveLength(1);
    expect(deviations).toHaveTextContent('Strom Haus: +100 %');
    expect(await block('Größte Verbraucher')).toHaveTextContent('1. Strom Haus');
    expect(screen.queryByText(/[Ff]ällig/)).toBeNull();
  });

  it('Zählerarten: nur vorhandene, beginnt mit der ersten, bleibt beim Filtern gültig', async () => {
    mockDashboard({ items: [GARTEN, HAUS] });
    show();
    await barTable('Strom · kWh je Monat');
    expect(
      within(types())
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Strom', 'Wasser']);
    fireEvent.click(within(types()).getByRole('button', { name: 'Wasser' }));
    await barTable('Wasser · m³ je Monat');

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Zählerart' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Strom' }));
    expect(await barTable('Strom · kWh je Monat')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Wasser · m³ je Monat' })).toBeNull();
  });

  it('Einspeisung und Einheiten bekommen eigene Diagramme mit Überschrift', async () => {
    const pv = dashboardItem({
      id: 4,
      consumption: [cp('2026-12-01', '5', 'kWh', '1.8.0'), cp('2026-12-01', '8', 'kWh', '2.8.0')],
    });
    mockDashboard({ items: [pv] });
    show();
    expect(await screen.findByRole('heading', { name: 'Strom · kWh' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Strom · Einspeisung · kWh' })).toBeInTheDocument();
  });

  it('nur verrechnete Messstellen: Kennzahl ja, Balken sagen, warum nichts da ist', async () => {
    const saldo = virtualItem({
      id: 9,
      name: 'PV-Saldo',
      totals: [
        { obis_code: 'virtual', unit: 'kWh', direction: 'bezug', current: '5', previous: '4' },
      ],
    });
    mockDashboard({ virtual_items: [saldo] });
    show();
    expect(await screen.findByRole('link', { name: /PV-Saldo/ })).toBeInTheDocument();
    expect(await block('Verbrauch je Monat')).toHaveTextContent('Keine Monatswerte');
  });

  it('Erfasser sieht den Hinweis auf unvollständige Summen', async () => {
    mockDashboard({ items: [HAUS], partial: true });
    show('recorder');
    expect(await screen.findByRole('note')).toHaveTextContent(
      'Als Erfasser werden nur Messstellen mit Zugriff einbezogen — die Summen können unvollständig sein.',
    );
  });

  it('neuer Zeitraum: alte Zahlen bleiben, ein Fehler sagt, für wann sie gelten', async () => {
    let broken = false;
    const items: DashboardMeasuringPoint[] = [HAUS, STALL];
    const urls = mockDashboard({ items }, () =>
      broken ? HttpResponse.json({ title: 'Kaputt' }, { status: 500 }) : undefined,
    );
    show();
    await block('Verbrauch im Zeitraum');
    broken = true;
    fireEvent.click(screen.getByRole('button', { name: 'Einen Monat zurück' }));
    expect(screen.getByText('Aktualisiere…')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Kaputt Die Zahlen gelten für 01.12.2026 – 31.01.2027.',
    );
    expect(await block('Verbrauch im Zeitraum')).toHaveTextContent('310 kWh');
    expect(urls.at(-1)?.searchParams.get('from_at')).toBe('2026-11-01');
    broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('verdrehter Zeitraum: nennt den Grund des Servers in verständlichen Worten', async () => {
    mockDashboard({ items: [HAUS, STALL] }, (url) =>
      url.searchParams.get('from_at') === '2026-11-01'
        ? HttpResponse.json(
            { title: 'Validation failed', detail: 'from_at darf nicht nach to_at liegen.' },
            { status: 422 },
          )
        : undefined,
    );
    show();
    await block('Verbrauch im Zeitraum');
    fireEvent.click(screen.getByRole('button', { name: 'Einen Monat zurück' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Das Von-Datum darf nicht nach dem Bis-Datum liegen. Die Zahlen gelten für 01.12.2026 – 31.01.2027.',
    );
  });

  it('scheitert nur das Aktualisieren, bleiben die Zahlen mit Meldung', async () => {
    mockDashboard({ items: [HAUS, STALL] });
    const first = show();
    await block('Verbrauch im Zeitraum');
    first.unmount();
    // Die Antwort wartet, bis „Aktualisiere…“ geprüft ist.
    let fail = () => {};
    const broken = new Promise<Response>((resolve) => {
      fail = () => resolve(HttpResponse.json({ title: 'Kaputt' }, { status: 500 }));
    });
    server.use(http.get('/api/v1/dashboard', () => broken));
    show();
    expect(await screen.findByText('Aktualisiere…')).toBeInTheDocument();
    fail();
    expect(await screen.findByRole('alert')).toHaveTextContent('Kaputt');
    expect(screen.queryByText('Aktualisiere…')).toBeNull();
    expect(await block('Verbrauch im Zeitraum')).toHaveTextContent('310 kWh');
  });

  it('ohne Kennzahlen: sagt, dass Werte fehlen, nicht dass nichts verbraucht wurde', async () => {
    mockDashboard({ items: [dashboardItem({ id: 5 })] });
    show();
    expect(await screen.findByText('Keine Verbrauchswerte im Zeitraum.')).toBeInTheDocument();
  });

  it('sagt dazu, wenn die Vorperiode auf die abgelesenen Tage gekürzt ist', async () => {
    const totals = HAUS.totals.map((total) => ({ ...total, previous_shortened: true }));
    mockDashboard({ items: [{ ...HAUS, totals }] });
    show();
    expect(
      await screen.findByText(
        'Vergleich mit 01.06.2026 – 31.07.2026, davon nur so viele Tage, wie aktuell abgelesen sind',
      ),
    ).toBeInTheDocument();
  });

  it('Fehler beim ersten Laden und leere Einrichtung ohne Rechte', async () => {
    let broken = true;
    mockDashboard({}, () =>
      broken ? HttpResponse.json({ title: 'Kaputt' }, { status: 500 }) : undefined,
    );
    show('recorder');
    expect(screen.getByRole('status', { name: 'Wird geladen' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(await screen.findByText(/noch keine Messstelle freigegeben/)).toBeInTheDocument();
  });
});
