/** Filter der Übersicht: Auswahl, Abhängigkeiten und „Filter merken“. */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dashboardItem, virtualItem } from '@/features/dashboard/testFixtures';

import { clearOverview } from './overviewStore';
import { openFilterSheet, pickFilter, renderOverview } from './overviewTestSetup';
import { mockDashboard, mockDesktop } from './testSetup';

const WASSER = dashboardItem({ id: 1, name: 'Wasser Garten', type: 'water' });
const STROM = dashboardItem({ id: 2, name: 'Strom Haus', type: 'electricity' });
const SALDO = virtualItem({ id: 9, name: 'PV-Saldo' });

const row = (name: string) => screen.queryByRole('link', { name: new RegExp(name) });
const stored = (key: string) => window.sessionStorage.getItem(`filters.${key}`);
const remember = () => window.localStorage.setItem('filters.remember', '1');

beforeEach(() => {
  mockDashboard({ items: [WASSER, STROM], virtual_items: [SALDO] });
});

afterEach(() => {
  act(() => clearOverview());
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('Filter', () => {
  it('Auswahl erscheint als Marke und im Namen des Knopfs; die Marke entfernt sie', async () => {
    renderOverview();
    await pickFilter('Zählerart', 'Wasser');
    expect(screen.getByRole('button', { name: 'Filter (1 aktiv)' })).toBeInTheDocument();
    expect(row('Strom Haus')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Zählerart: Wasser entfernen' }));
    expect(row('Strom Haus')).toBeInTheDocument();
  });

  it('bietet nur Messstellen an, die zur gewählten Zählerart passen', async () => {
    renderOverview();
    await pickFilter('Zählerart', 'Wasser');
    const dialog = await openFilterSheet();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Messstellen' }));
    expect(await screen.findByRole('checkbox', { name: 'Wasser Garten' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Strom Haus' })).toBeNull();
  });

  it('stehen ab 768 px direkt auf der Seite statt im Dialog', async () => {
    mockDesktop();
    renderOverview();
    expect(await screen.findByRole('button', { name: 'Zählerart' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Filter' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('nur eine verrechnete Messstelle gewählt: echte sind ausgeblendet', async () => {
    renderOverview();
    await pickFilter('Verrechnete Messstellen', 'PV-Saldo');
    expect(row('Wasser Garten')).toBeNull();
    expect(row('PV-Saldo')).toBeInTheDocument();
  });

  it('eine echte Messstelle gewählt: verrechnete sind ausgeblendet', async () => {
    renderOverview();
    await pickFilter('Messstellen', 'Wasser Garten');
    expect(row('PV-Saldo')).toBeNull();
    expect(row('Wasser Garten')).toBeInTheDocument();
  });

  it('kein Treffer: sagt es, ohne „Alles abgelesen“ zu behaupten', async () => {
    renderOverview();
    await pickFilter('Zählerart', 'Heizung');
    expect(await screen.findByText('Keine Messstellen entsprechen dem Filter')).toBeInTheDocument();
    expect(screen.queryByText('Alles abgelesen')).toBeNull();
  });
});

describe('Filter merken', () => {
  it.each([
    ['Zählerart', 'Wasser', 'dashboard.type', 'water'],
    ['Messstellen', 'Wasser Garten', 'dashboard.measuringPoint', '1'],
  ])('an: %s steht in der Sitzung', async (dropdown, option, key, value) => {
    remember();
    renderOverview();
    await pickFilter(dropdown, option);
    await waitFor(() => expect(stored(key)).toContain(value));
  });

  it('an: stellt die Auswahl wieder her, Zurücksetzen räumt sie', async () => {
    remember();
    window.sessionStorage.setItem('filters.dashboard.type', '["water"]');
    renderOverview();
    const dialog = await openFilterSheet();
    expect(screen.getByRole('button', { name: 'Zählerart: Wasser entfernen' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Filter zurücksetzen' }));
    expect(screen.queryByRole('button', { name: 'Filter (1 aktiv)' })).toBeNull();
    await waitFor(() => expect(stored('dashboard.type')).toBe('[]'));
  });

  it('aus: nichts bleibt in der Sitzung', async () => {
    renderOverview();
    await pickFilter('Zählerart', 'Wasser');
    expect(screen.getByRole('button', { name: 'Filter (1 aktiv)' })).toBeInTheDocument();
    expect(stored('dashboard.type')).toBeNull();
  });

  it.each([true, false])('„Nur fällige“ übersteht das Verlassen nur, wenn an (%s)', async (on) => {
    if (on) remember();
    mockDesktop();
    const first = renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Nur fällige' }));
    first.unmount();
    renderOverview();
    expect(await screen.findByRole('button', { name: 'Nur fällige' })).toHaveAttribute(
      'aria-pressed',
      String(on),
    );
  });
});
