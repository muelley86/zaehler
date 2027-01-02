/** Übersicht: laufender Rundgang, gemeinsamer Zeitpunkt und Hinweis für Erfasser. */

import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dashboardItem } from '@/features/dashboard/testFixtures';
import { beginSave, resetRecordFormsForTests } from '@/features/recording/formStore';
import { markRound, readRound, startRound, writeRound } from '@/features/recording/round';

import { pickFilter, railCount, renderOverview } from './overviewTestSetup';
import { clearOverview } from './overviewStore';
import { mockDashboard, mockDesktop } from './testSetup';

const OLD = '2026-11-30T23:59:59';
const RECENT = '2027-01-10T12:00:00';
const STROM = dashboardItem({ id: 7, name: 'Strom', last_reading_at: OLD });
const WASSER = dashboardItem({ id: 8, name: 'Wasser', type: 'water', last_reading_at: OLD });
const GAS = dashboardItem({ id: 5, name: 'Gas', last_reading_at: RECENT });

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

const lead = (name: string) => screen.findByRole('region', { name });
const button = (name: string) => screen.getByRole('button', { name });

/** Ein Register ist gesichert, am zweiten wartet noch ein Wert. */
function halfSave(mpId: number): void {
  const stored = [
    { registerId: 50, label: 'Bezug', readingAt: RECENT, readingId: 1, itemId: null },
  ];
  beginSave({ userId: 1, mpId }, '').finish({ values: { 51: '7' }, stored });
}

describe('Laufender Rundgang', () => {
  it('nach „Rückgängig“ lässt er sich fortsetzen, auch wenn die Übersicht es noch nicht kennt', async () => {
    writeRound(1, markRound(markRound(startRound([5]), 5, 'saved'), 5, 'open'));
    mockDashboard({ items: [GAS] });
    renderOverview();
    await lead('Alles abgelesen');
    expect(button('Rundgang fortsetzen')).toBeInTheDocument();
  });

  it('bleibt erreichbar, wenn die Filter keine Messstelle treffen', async () => {
    writeRound(1, startRound([7]));
    mockDashboard({ items: [STROM] });
    renderOverview();
    await lead('1 Zähler ist fällig');
    await pickFilter('Zählerart', 'Heizung');
    await screen.findByText('Keine Messstellen entsprechen dem Filter');
    expect(button('Rundgang fortsetzen')).toBeInTheDocument();
    expect(screen.queryByText('Alles abgelesen')).toBeNull();
  });

  it('ohne laufenden Rundgang steht dort kein Knopf', async () => {
    mockDashboard({ items: [STROM] });
    renderOverview();
    await lead('1 Zähler ist fällig');
    await pickFilter('Zählerart', 'Heizung');
    await screen.findByText('Keine Messstellen entsprechen dem Filter');
    expect(screen.queryByRole('button', { name: /Rundgang/ })).toBeNull();
  });

  it('„Neu starten“ nimmt halb gespeicherte offene Zähler mit', async () => {
    writeRound(1, startRound([5, 7]));
    halfSave(5);
    mockDashboard({ items: [STROM, GAS] });
    renderOverview();
    await lead('2 Zähler sind fällig');
    fireEvent.click(button('Neu starten'));
    expect(readRound(1)?.order).toEqual([5, 7]);
  });
});

describe('Zeitpunkt', () => {
  /** Am 15. vor 34 Tagen abgelesen, ab dem 16. fällig. */
  const SOON = dashboardItem({ id: 9, name: 'Bald', last_reading_at: '2026-12-12T08:00:00' });
  const becomeVisible = () => act(() => void document.dispatchEvent(new Event('visibilitychange')));

  it.each([false, true])(
    'nach Mitternacht wieder sichtbar: Kopf, Liste oder Tabelle und Leiste stimmen überein (breit: %s)',
    async (wide) => {
      if (wide) mockDesktop();
      mockDashboard({ items: [SOON, WASSER] });
      renderOverview();
      await lead('1 Zähler ist fällig');
      expect(railCount()).toBe('1');
      vi.setSystemTime(new Date('2027-01-16T09:00'));
      becomeVisible();
      await lead('2 Zähler sind fällig');
      expect(railCount()).toBe('2');
      expect(screen.getAllByText('Fällig')).toHaveLength(2);
    },
  );
});

describe('Hinweis für Erfasser', () => {
  const LIST = 'Du siehst nur Messstellen, auf die du Zugriff hast.';

  it('am Handy ohne „Summen“, über der Tabelle wie bisher', async () => {
    mockDashboard({ items: [STROM], partial: true });
    const phone = renderOverview('recorder');
    expect(await screen.findByRole('note')).toHaveTextContent(LIST);
    phone.unmount();
    mockDesktop();
    renderOverview('recorder');
    expect(await screen.findByRole('note')).toHaveTextContent(/die Summen können unvollständig/);
  });
});
