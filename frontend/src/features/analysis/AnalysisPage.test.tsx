/** Auswertungen: Umschalter, gemeinsame Filter und die Ansicht „Monate“. */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearDashboardCache } from '@/features/dashboard/useDashboardData';
import { cp, dashboardItem, virtualItem } from '@/features/dashboard/testFixtures';
import { clearOverview } from '@/features/overview/overviewStore';
import { mockDashboard, mockDesktop } from '@/features/overview/testSetup';
import { mockEndpoints, runReport } from '@/features/reports/reportsTestUtils';
import type { ReportConfigRead } from '@/lib/types';

import { renderAnalysis, stripAbortSignal } from './analysisTestSetup';

const NOW = new Date('2027-01-15T12:00');

const STROM = dashboardItem({
  id: 7,
  name: 'Strom Haus',
  location_id: 1,
  location_name: 'Keller',
  last_reading_at: '2026-11-30T23:59:59',
  consumption: [cp('2026-11-01', '120', 'kWh', '1.8.0')],
});
const WASSER = dashboardItem({ id: 8, name: 'Wasser Garten', type: 'water' });
const SALDO = virtualItem({ id: 9, name: 'PV-Saldo' });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  stripAbortSignal();
});

afterEach(() => {
  act(() => clearOverview());
  clearDashboardCache();
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const table = () => screen.findByRole('table', { name: /Verbrauch je Messstelle/ });
const columns = () =>
  screen
    .getAllByRole('columnheader')
    .slice(1)
    .map((th) => th.querySelector(':scope > .sr-only')?.textContent);
const view = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Ansicht' })).getByRole('link', { name });
const older = () => screen.getByRole('button', { name: /^Zurück/ });
const newer = () => screen.getByRole('button', { name: /^Weiter/ });

describe('Umschalter', () => {
  it('/auswertungen zeigt „Monate“, ?ansicht=verbrauch und ?ansicht=bericht die anderen', async () => {
    mockDashboard({ items: [STROM] });
    mockEndpoints();
    renderAnalysis();
    expect(await table()).toBeInTheDocument();
    expect(view('Monate')).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByTestId('global-date-range')).toBeNull();

    fireEvent.click(view('Verbrauch'));
    expect(
      await screen.findByRole('heading', { name: 'Verbrauch im Zeitraum' }),
    ).toBeInTheDocument();
    expect(view('Verbrauch')).toHaveAttribute('aria-current', 'page');
    expect(view('Monate')).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('table', { name: /Verbrauch je Messstelle/ })).toBeNull();

    fireEvent.click(view('Bericht'));
    expect(await screen.findByText('Noch keine Auswertung')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1, name: 'Auswertungen' })).toHaveLength(1);
  });

  it('unbekannte Ansicht fällt auf „Monate“ zurück', async () => {
    mockDashboard({ items: [STROM] });
    renderAnalysis('/auswertungen?ansicht=quatsch');
    expect(await table()).toBeInTheDocument();
    expect(view('Monate')).toHaveAttribute('aria-current', 'page');
  });

  it('ändert nur „ansicht“, „Monate“ steht ohne sie in der Adresse', async () => {
    mockDashboard({ items: [STROM] });
    renderAnalysis('/auswertungen?ansicht=verbrauch&x=1');
    expect(view('Monate')).toHaveAttribute('href', '/auswertungen?x=1');
    expect(view('Bericht')).toHaveAttribute('href', '/auswertungen?ansicht=bericht&x=1');
    fireEvent.click(view('Monate'));
    expect(await table()).toBeInTheDocument();
    expect(view('Bericht')).toHaveAttribute('href', '/auswertungen?x=1&ansicht=bericht');
  });

  it('Wechsel der Ansicht behält Filter, auch ohne „Filter merken“', async () => {
    mockDashboard({ items: [STROM, WASSER] });
    mockEndpoints();
    renderAnalysis();
    await table();
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zählerart' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Wasser' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fertig' }));
    expect(screen.queryByRole('link', { name: 'Strom Haus' })).toBeNull();

    fireEvent.click(view('Verbrauch'));
    expect(await screen.findByRole('button', { name: 'Filter (1 aktiv)' })).toBeInTheDocument();
    fireEvent.click(view('Bericht'));
    await screen.findByText('Noch keine Auswertung');
    fireEvent.click(view('Monate'));
    expect(await screen.findByRole('button', { name: 'Filter (1 aktiv)' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Strom Haus' })).toBeNull();
  });

  it('nur die gezeigte Ansicht lädt', async () => {
    const urls = mockDashboard({ items: [STROM] });
    mockEndpoints();
    renderAnalysis('/auswertungen?ansicht=bericht');
    await screen.findByText('Noch keine Auswertung');
    expect(urls).toHaveLength(0);
    fireEvent.click(view('Verbrauch'));
    await screen.findByRole('heading', { name: 'Verbrauch im Zeitraum' });
    expect(urls.map((u) => u.searchParams.get('from_at'))).toEqual(['2026-12-01']);
  });

  it('Bericht: gespeicherte Auswertung laden und auswerten wie bisher', async () => {
    const config: ReportConfigRead = {
      id: 1,
      name: 'Jahresübersicht',
      dimension: 'owner',
      granularity: 'total',
      period_kind: 'current_year',
      from_date: null,
      to_date: null,
      filters: {
        main_location_ids: [],
        location_ids: [],
        owner_ids: [],
        kostenstellen: [],
        meter_types: [],
      },
      created_at: '2026-01-01T00:00:00Z',
    };
    const calls = mockEndpoints({ configs: [config] });
    renderAnalysis('/auswertungen?ansicht=bericht');
    fireEvent.click(await screen.findByRole('button', { name: /^Jahresübersicht/ }));
    await runReport();
    expect(await screen.findByText('10001')).toBeInTheDocument();
    expect(calls.dimensionCalls).toEqual(['owner']);
  });
});

describe('Monate', () => {
  it('Handy: vier Monate, Blättern in Viererschritten über das Fenster hinaus', async () => {
    const urls = mockDashboard({ items: [STROM] });
    renderAnalysis();
    await table();
    expect(columns()).toEqual([
      'Oktober 2026',
      'November 2026',
      'Dezember 2026',
      'Januar 2027, laufender Monat',
    ]);
    expect(screen.getByRole('status')).toHaveTextContent('Oktober 2026 bis Januar 2027');

    fireEvent.click(older());
    expect(screen.getByRole('status')).toHaveTextContent('Juni bis September 2026');
    fireEvent.click(older());
    expect(urls).toHaveLength(1);
    fireEvent.click(older());
    await waitFor(() => expect(columns()[0]).toBe('Oktober 2025'));
    expect(urls.map((u) => u.searchParams.get('to_at'))).toEqual(['2027-01-31', '2026-01-31']);
    fireEvent.click(newer());
    expect(columns()[0]).toBe('Februar 2026');
  });

  it('ab 768 px zwölf Monate; „Weiter“ ist am laufenden Monat gesperrt', async () => {
    mockDesktop();
    mockDashboard({ items: [STROM] });
    renderAnalysis();
    await table();
    expect(columns()).toHaveLength(12);
    expect(newer()).toBeDisabled();
    fireEvent.click(older());
    await waitFor(() => expect(columns()[0]).toBe('Februar 2025'));
    expect(newer()).toBeEnabled();
    fireEvent.click(newer());
    await waitFor(() => expect(columns()[0]).toBe('Februar 2026'));
    expect(newer()).toBeDisabled();
  });

  it('beim Nachladen bleibt der alte Inhalt stehen, mit Hinweis', async () => {
    mockDesktop();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    mockDashboard({ items: [STROM] }, (url) =>
      url.searchParams.get('to_at') === '2026-01-31' ? gate : undefined,
    );
    renderAnalysis();
    await table();
    fireEvent.click(older());
    expect(columns()[0]).toBe('Februar 2026');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Februar 2026 bis Januar 2027Lädt Februar 2025 bis Januar 2026…',
    );
    release();
    await waitFor(() => expect(columns()[0]).toBe('Februar 2025'));
    expect(screen.getByRole('status')).not.toHaveTextContent('Lädt');
  });

  it('Weiterblättern, während noch geladen wird, führt zum zuletzt gewählten Fenster', async () => {
    mockDesktop();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const answered: (string | null)[] = [];
    mockDashboard({ items: [STROM] }, async (url) => {
      const to = url.searchParams.get('to_at');
      if (to === '2026-01-31') await gate;
      answered.push(to);
      return undefined;
    });
    renderAnalysis();
    await table();
    fireEvent.click(older());
    fireEvent.click(older());
    await waitFor(() => expect(columns()[0]).toBe('Februar 2024'));
    release();
    await waitFor(() => expect(answered).toContain('2026-01-31'));
    expect(columns()[0]).toBe('Februar 2024');
    fireEvent.click(newer());
    await waitFor(() => expect(columns()[0]).toBe('Februar 2025'));
  });

  it('scheitert das Nachladen, bleibt die Tabelle mit Meldung und neuem Versuch', async () => {
    mockDesktop();
    let broken = true;
    mockDashboard({ items: [STROM] }, (url) =>
      broken && url.searchParams.get('to_at') === '2026-01-31'
        ? HttpResponse.json({ title: 'Kaputt' }, { status: 500 })
        : undefined,
    );
    renderAnalysis();
    await table();
    fireEvent.click(older());
    expect(await screen.findByRole('alert')).toHaveTextContent('Februar 2025 bis Januar 2026');
    expect(columns()[0]).toBe('Februar 2026');
    broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    await waitFor(() => expect(columns()[0]).toBe('Februar 2025'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['admin', '/admin/messstellen/7'],
    ['recorder', '/erfassungen?mp=7'],
    ['reader', '/erfassungen?mp=7'],
  ] as const)('%s: Name führt nach %s', async (role, href) => {
    mockDashboard({ items: [STROM], virtual_items: [SALDO] });
    renderAnalysis('/auswertungen', role);
    await table();
    expect(screen.getByRole('link', { name: 'Strom Haus' })).toHaveAttribute('href', href);
    expect(screen.getByRole('link', { name: 'PV-Saldo' })).toHaveAttribute(
      'href',
      '/verrechnung/9',
    );
  });

  it('eine Lücke führt zum Erfassen, für Leser ist sie nicht antippbar', async () => {
    mockDashboard({ items: [STROM] });
    const first = renderAnalysis('/auswertungen', 'recorder');
    const gap = await screen.findByRole('link', { name: 'Stand für Strom Haus nachtragen' });
    expect(gap).toHaveAttribute('href', '/erfassen?mp=7&monat=2026-12');
    first.unmount();
    renderAnalysis('/auswertungen', 'reader');
    await table();
    expect(screen.getByText('Stand fehlt')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /nachtragen/ })).toBeNull();
  });

  it('Erfasser sieht den Hinweis auf unvollständige Summen', async () => {
    mockDashboard({ items: [STROM], partial: true });
    renderAnalysis('/auswertungen', 'recorder');
    await table();
    expect(screen.getByRole('note')).toHaveTextContent(/nur Messstellen mit Zugriff/);
  });

  it('Fehler beim ersten Laden, dann leere Einrichtung', async () => {
    let broken = true;
    mockDashboard({}, () =>
      broken ? HttpResponse.json({ title: 'Kaputt' }, { status: 500 }) : undefined,
    );
    renderAnalysis();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(await screen.findByText('Noch keine Messstellen')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Messstelle anlegen' })).toBeInTheDocument();
  });

  it('kein Treffer für die Filter', async () => {
    window.localStorage.setItem('filters.remember', '1');
    window.sessionStorage.setItem('filters.dashboard.type', '["water"]');
    mockDashboard({ items: [STROM] });
    renderAnalysis();
    expect(await screen.findByText('Keine Messstellen entsprechen dem Filter')).toBeInTheDocument();
  });
});
