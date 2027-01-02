/** Übersicht: Fällige, Rundgang, Liste am Handy, Monatstabelle ab 768 px, Rollen. */

import { act, fireEvent, screen, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cp, dashboardItem, virtualItem } from '@/features/dashboard/testFixtures';
import { beginSave, resetRecordFormsForTests } from '@/features/recording/formStore';
import { markRound, readRound, startRound, writeRound } from '@/features/recording/round';
import type { DashboardMeasuringPoint } from '@/lib/types';

import { address, pickFilter, railCount, renderOverview } from './overviewTestSetup';
import { clearOverview } from './overviewStore';
import { chooseRange, mockDashboard, mockDesktop } from './testSetup';

const OLD = '2026-11-30T23:59:59';
const RECENT = '2027-01-10T12:00:00';

function point(id: number, name: string, place: string | null, lastAt: string | null = OLD) {
  return dashboardItem({
    id,
    name,
    location_id: place === null ? null : place.charCodeAt(0),
    location_name: place,
    last_reading_at: lastAt,
  });
}

const STROM = dashboardItem({
  ...point(7, 'Strom Haus', 'Keller'),
  consumption: [cp('2026-11-01', '120', 'kWh', '1.8.0')],
});
const WASSER = { ...point(8, 'Wasser Garten', 'Garten', null), type: 'water' as const };
const GAS = point(5, 'Gas', 'Keller', RECENT);
const LOSE = point(6, 'Lose', null);
const SALDO = virtualItem({ id: 9, name: 'PV-Saldo' });
const ALL = [STROM, WASSER, GAS, LOSE];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-15T12:00'), toFake: ['Date'] });
});

afterEach(() => {
  act(() => clearOverview());
  vi.restoreAllMocks();
  vi.useRealTimers();
  resetRecordFormsForTests();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const lead = (name: string | RegExp) => screen.findByRole('region', { name });
const button = (name: string) => screen.getByRole('button', { name });
const roundButton = () => screen.queryByRole('button', { name: /Rundgang/ });
const table = () => screen.findByRole('table', { name: /Verbrauch je Messstelle/ });
const firstColumn = () =>
  screen.getAllByRole('columnheader')[1]?.querySelector(':scope > .sr-only')?.textContent;

describe('Fällige', () => {
  it('Handy: „3 Zähler sind fällig“, Orte, „Rundgang starten“', async () => {
    mockDashboard({ items: ALL });
    renderOverview();
    const box = await lead('3 Zähler sind fällig');
    expect(box).toHaveTextContent('Garten, Keller, ohne Standort');
    expect(within(box).getByRole('button', { name: 'Rundgang starten' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('Einzahl: „1 Zähler ist fällig“', async () => {
    mockDashboard({ items: [STROM, GAS] });
    renderOverview();
    expect(await lead('1 Zähler ist fällig')).toHaveTextContent('Keller');
  });

  it.each([
    [4, 'A, B, C und 1 weiterer'],
    [5, 'A, B, C und 2 weitere'],
  ])('%i Orte: höchstens drei Namen', async (count, text) => {
    const items = [...'ABCDE'].slice(0, count).map((place, i) => point(i + 1, place, place));
    mockDashboard({ items: [...items, point(9, 'Zweiter in A', 'A')] });
    renderOverview();
    expect(await lead(`${count + 1} Zähler sind fällig`)).toHaveTextContent(text);
  });

  it('ohne Fällige: „Alles abgelesen“ ohne Knopf', async () => {
    mockDashboard({ items: [GAS] });
    renderOverview();
    expect(await lead('Alles abgelesen')).toBeInTheDocument();
    expect(roundButton()).toBeNull();
  });

  it('ohne ablesbare Messstelle behauptet sie nicht, alles sei abgelesen', async () => {
    mockDashboard({ items: [{ ...STROM, registers: [] }], virtual_items: [SALDO] });
    renderOverview();
    expect(await lead('Nichts abzulesen')).toBeInTheDocument();
  });

  it('mit Filter zählt nur die Auswahl und sagt das; die Leiste zählt alle', async () => {
    mockDashboard({ items: ALL });
    renderOverview();
    await lead('3 Zähler sind fällig');
    await pickFilter('Zählerart', 'Wasser');
    expect(await lead('1 Zähler ist fällig')).toHaveTextContent(
      'In der gefilterten Auswahl: Garten',
    );
    expect(railCount()).toBe('3');
  });

  it('Handy: ein früherer Zeitraum ändert nichts, hier stehen keine Monate', async () => {
    chooseRange('2020-01-01', '2020-12-31');
    const urls = mockDashboard({ items: ALL });
    renderOverview();
    await lead('3 Zähler sind fällig');
    expect(urls.map((url) => url.searchParams.get('from_at'))).toEqual(['2026-02-01']);
  });

  it('fällig bleibt fällig, auch wenn ein früherer Zeitraum gewählt ist', async () => {
    mockDesktop();
    chooseRange('2020-01-01', '2020-12-31');
    mockDashboard({ items: ALL });
    renderOverview();
    await table();
    expect(firstColumn()).toBe('Januar 2020');
    expect(await lead('3 Zähler sind fällig')).toBeInTheDocument();
    expect(railCount()).toBe('3');
  });

  it('lädt für Leiste und Seite nur einmal', async () => {
    const urls = mockDashboard({ items: ALL });
    renderOverview();
    await lead('3 Zähler sind fällig');
    expect(urls.map((url) => url.search)).toEqual([
      '?granularity=month&from_at=2026-02-01&to_at=2027-01-31',
    ]);
  });
});

describe('Rundgang', () => {
  it('übernimmt Reihenfolge und Filter', async () => {
    mockDashboard({ items: ALL });
    renderOverview('recorder');
    await lead('3 Zähler sind fällig');
    await pickFilter('Zählerart', 'Strom');
    await lead('2 Zähler sind fällig');
    fireEvent.click(button('Rundgang starten'));
    expect(address()).toBe('/erfassen');
    expect(readRound(1)?.order).toEqual([7, 6]);
  });

  it('läuft er schon, setzt der Knopf ihn ohne Neustart fort', async () => {
    writeRound(1, markRound(startRound([7, 8]), 7, 'skipped'));
    mockDashboard({ items: ALL });
    renderOverview();
    await lead('3 Zähler sind fällig');
    expect(screen.queryByRole('button', { name: 'Rundgang starten' })).toBeNull();
    fireEvent.click(button('Rundgang fortsetzen'));
    expect(address()).toBe('/erfassen');
    expect(readRound(1)?.status).toEqual({ 7: 'skipped', 8: 'open' });
  });

  it('„Neu starten“ beginnt mit allen Fälligen von vorn', async () => {
    writeRound(1, markRound(startRound([7, 8]), 7, 'skipped'));
    mockDashboard({ items: ALL });
    renderOverview();
    await lead('3 Zähler sind fällig');
    fireEvent.click(button('Neu starten'));
    expect(address()).toBe('/erfassen');
    expect(readRound(1)?.status).toEqual({ 8: 'open', 7: 'open', 6: 'open' });
  });

  it('ist im laufenden nichts mehr fällig, startet der Knopf einen neuen', async () => {
    writeRound(1, startRound([5]));
    mockDashboard({ items: ALL });
    renderOverview();
    await lead('3 Zähler sind fällig');
    expect(button('Rundgang starten')).toBeInTheDocument();
  });

  it('wartet nur noch das zweite Register auf seinen Stand, lässt er sich fortsetzen', async () => {
    writeRound(1, startRound([5]));
    const stored = [
      { registerId: 50, label: 'Bezug', readingAt: RECENT, readingId: 1, itemId: null },
    ];
    beginSave({ userId: 1, mpId: 5 }, '').finish({ values: { 51: '7' }, stored });
    mockDashboard({ items: [GAS] });
    renderOverview();
    await lead('1 Zähler ist fällig');
    expect(button('Rundgang fortsetzen')).toBeInTheDocument();
  });

  it('trifft der Filter nichts Fälliges, lässt sich der laufende nur fortsetzen', async () => {
    writeRound(1, startRound([8]));
    mockDashboard({ items: [WASSER, GAS] });
    renderOverview();
    await lead('1 Zähler ist fällig');
    await pickFilter('Zählerart', 'Strom');
    await lead('Alles abgelesen');
    expect(button('Rundgang fortsetzen')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Neu starten' })).toBeNull();
  });
});

describe('Liste am Handy', () => {
  it('nach Standort, „Ohne Standort“ und „Verrechnet“ zuletzt, fällig in Worten', async () => {
    mockDashboard({ items: ALL, virtual_items: [SALDO] });
    renderOverview();
    await lead('3 Zähler sind fällig');
    const headings = screen.getAllByRole('heading', { level: 2 }).slice(1);
    expect(headings.map((h) => h.textContent)).toEqual([
      'Garten',
      'Keller',
      'Ohne Standort',
      'Verrechnet',
    ]);
    const cellar = within(screen.getByRole('region', { name: 'Keller' })).getAllByRole('link');
    expect(cellar.map((link) => link.textContent)).toEqual([
      expect.stringMatching(/^Gas.*Zuletzt 10\.01\.2027$/),
      expect.stringMatching(/^Strom Haus.*Fällig, zuletzt 30\.11\.2026$/),
    ]);
    expect(screen.getByRole('link', { name: /Wasser Garten/ })).toHaveTextContent(
      'Fällig, noch nie abgelesen',
    );
    expect(screen.getByRole('link', { name: /PV-Saldo/ })).toHaveAttribute(
      'href',
      '/verrechnung/9',
    );
  });

  it.each([
    ['admin', '/erfassen?mp=7'],
    ['recorder', '/erfassen?mp=7'],
    ['reader', '/erfassungen?mp=7'],
  ] as const)('Antippen öffnet für %s %s', async (role, href) => {
    mockDashboard({ items: ALL });
    renderOverview(role);
    expect(await screen.findByRole('link', { name: /Strom Haus/ })).toHaveAttribute('href', href);
  });

  it('zeigt beim Aktualisieren die alten Daten mit Hinweis', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    mockDashboard({ items: [STROM] });
    const first = renderOverview();
    await lead('1 Zähler ist fällig');
    first.unmount();
    vi.setSystemTime(new Date('2027-01-15T12:05'));
    mockDashboard({ items: [GAS] }, () => gate);
    renderOverview();
    expect(await lead('1 Zähler ist fällig')).toBeInTheDocument();
    expect(screen.getByText('Aktualisiere…')).toBeInTheDocument();
    release();
    expect(await lead('Alles abgelesen')).toBeInTheDocument();
    expect(screen.queryByText('Aktualisiere…')).toBeNull();
  });
});

describe('Rollen', () => {
  it.each([false, true])('Leser sieht weder Rundgang noch Erfassen (breit: %s)', async (wide) => {
    if (wide) mockDesktop();
    writeRound(1, startRound([7]));
    mockDashboard({ items: ALL });
    renderOverview('reader');
    await lead('3 Zähler sind fällig');
    expect(roundButton()).toBeNull();
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('href')).not.toContain('/erfassen?');
    }
  });

  it('Erfasser sieht den Hinweis „nur Messstellen mit Zugriff“, sonst niemand', async () => {
    mockDashboard({ items: ALL, partial: true });
    const first = renderOverview('recorder');
    expect(await screen.findByRole('note')).toHaveTextContent(
      'Du siehst nur Messstellen, auf die du Zugriff hast.',
    );
    first.unmount();
    act(() => clearOverview());
    mockDashboard({ items: ALL });
    renderOverview();
    await lead('3 Zähler sind fällig');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('leere Installation: Admin darf anlegen', async () => {
    mockDashboard();
    renderOverview();
    expect(await screen.findByText('Noch keine Messstellen')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Messstelle anlegen' })).toHaveAttribute(
      'href',
      '/admin/messstellen',
    );
    expect(screen.queryByText('Alles abgelesen')).toBeNull();
  });

  it.each(['recorder', 'reader'] as const)(
    'leere Installation: %s wird an den Admin verwiesen',
    async (role) => {
      mockDashboard();
      renderOverview(role);
      expect(await screen.findByText('Noch keine Messstellen')).toBeInTheDocument();
      expect(screen.getByText(/wende dich an einen Admin/)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Messstelle anlegen' })).toBeNull();
    },
  );
});

describe('Monatstabelle ab 768 px', () => {
  beforeEach(() => mockDesktop());

  it('Monate des Zeitraums, Rundgang und ohne Liste', async () => {
    mockDashboard({ items: ALL, virtual_items: [SALDO] });
    renderOverview();
    await table();
    expect(firstColumn()).toBe('Dezember 2026');
    expect(screen.getAllByRole('link', { name: /Strom Haus/ })[0]).toHaveAttribute(
      'href',
      '/erfassen?mp=7',
    );
    expect(screen.getByRole('link', { name: 'PV-Saldo' })).toHaveAttribute(
      'href',
      '/verrechnung/9',
    );
    expect(button('Rundgang starten')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Keller' })).toBeNull();
    fireEvent.click(button('Einen Monat zurück'));
    expect(firstColumn()).toBe('November 2026');
  });

  it('„Nur fällige“ blendet den Rest aus, die Überschrift bleibt', async () => {
    mockDashboard({ items: ALL, virtual_items: [SALDO] });
    renderOverview();
    await table();
    const toggle = button('Nur fällige');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('link', { name: 'Gas' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'PV-Saldo' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Strom Haus' })).toBeInTheDocument();
    expect(await lead('3 Zähler sind fällig')).toBeInTheDocument();
  });

  it('„Nur fällige“ ohne Fällige: ein Satz statt einer leeren Tabelle', async () => {
    mockDashboard({ items: [GAS] });
    renderOverview();
    await table();
    fireEvent.click(button('Nur fällige'));
    expect(screen.getByText('Keine Messstelle ist fällig.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(button('Nur fällige'));
    expect(await table()).toBeInTheDocument();
  });

  it('Lücke führt zu /erfassen?mp=7&monat=2026-12, für Leser nirgendwohin', async () => {
    mockDashboard({ items: [STROM] });
    const first = renderOverview('recorder');
    expect(
      await screen.findByRole('link', { name: 'Stand für Strom Haus nachtragen' }),
    ).toHaveAttribute('href', '/erfassen?mp=7&monat=2026-12');
    first.unmount();
    renderOverview('reader');
    await table();
    expect(screen.getByText('Stand fehlt')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /nachtragen/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Strom Haus' })).toHaveAttribute(
      'href',
      '/erfassungen?mp=7',
    );
  });
});

describe('Laden und Fehler', () => {
  it('Ladezustand und Fehler behalten den Seitentitel', async () => {
    let broken = true;
    const items: DashboardMeasuringPoint[] = [STROM];
    mockDashboard({ items }, () =>
      broken ? HttpResponse.json({ title: 'Kaputt' }, { status: 500 }) : undefined,
    );
    renderOverview();
    const title = () => screen.getByRole('heading', { level: 1, name: 'Übersicht' });
    expect(screen.getByRole('status', { name: 'Wird geladen' })).toBeInTheDocument();
    expect(title()).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Kaputt');
    expect(title()).toBeInTheDocument();
    broken = false;
    fireEvent.click(button('Erneut versuchen'));
    expect(await lead('1 Zähler ist fällig')).toBeInTheDocument();
  });
});
