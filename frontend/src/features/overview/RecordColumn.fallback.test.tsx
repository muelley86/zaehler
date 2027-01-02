/** Die Spalte steht, solange es eine Messstelle gibt: ohne Übersicht und ohne sichtbare Zeile. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resetRecordFormsForTests } from '@/features/recording/formStore';
import {
  RECENT,
  address,
  atPoint,
  button,
  field,
  mockServer,
  point,
} from '@/features/recording/roundTestSetup';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { server } from '@/tests/server';

import { TABLET, WIDE, column, mockEntries, mockWidth, openOverview, row } from './columnTestSetup';
import { clearOverview } from './overviewStore';
import { chooseRange } from './testSetup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  mockEntries();
});
afterEach(() => {
  act(() => clearOverview());
  resetRecordFormsForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

const points = () => [point(1, 'Allgemein', { last_reading_at: RECENT }), point(2, 'Brunnen')];
const broken = () => HttpResponse.json({ title: 'Kaputt' }, { status: 500 });

describe('Übersicht gescheitert', () => {
  /** `/dashboard` scheitert, bis `repair` gerufen wird. */
  function breakDashboard() {
    let isBroken = true;
    server.use(http.get('/api/v1/dashboard', () => (isBroken ? broken() : undefined)));
    return { repair: () => (isBroken = false) };
  }

  it('die Messstellen kommen aus der Liste, erfassen geht, die Tabelle sagt, was fehlt', async () => {
    mockWidth(WIDE);
    const state = mockServer(points());
    const { repair } = breakDashboard();
    const { user } = openOverview('/erfassen?mp=2');
    await atPoint('Brunnen');
    expect(address()).toBe('/?mp=2');
    expect(row('Allgemein')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Kaputt');
    expect(screen.getByText(/Verbräuche fehlen/)).toBeInTheDocument();
    await user.type(field(), '5');
    await user.click(button('Speichern'));
    await screen.findByTestId('undo-notice');
    expect(state.posted).toHaveLength(1);

    repair();
    await user.click(await screen.findByRole('button', { name: 'Erneut versuchen' }));
    await waitFor(() => expect(screen.queryByText(/Verbräuche fehlen/)).toBeNull());
    expect(screen.queryByText('Kaputt')).toBeNull();
    await atPoint('Brunnen');
  });

  it.each([
    ['Serverfehler', broken],
    ['Netzfehler', () => HttpResponse.error()],
  ])('%s: Tabelle und Spalte sagen „nicht geladen“ statt „keine Daten“', async (_, answer) => {
    mockWidth(WIDE);
    chooseRange('2026-02-01', '2027-01-31');
    mockServer(points());
    let isBroken = true;
    server.use(http.get('/api/v1/dashboard', () => (isBroken ? answer() : undefined)));
    const { user } = openOverview('/?mp=2');
    await atPoint('Brunnen');
    const cells = row('Brunnen').closest('tr')!;
    expect(within(cells).getAllByText('nicht geladen').length).toBeGreaterThan(0);
    expect(within(cells).queryByText('keine Daten')).toBeNull();
    const usage = () => within(column()).getByRole('region', { name: 'Verbrauch je Monat' });
    expect(usage()).toHaveTextContent('Die Monatswerte sind nicht geladen.');
    expect(usage()).not.toHaveTextContent('Keine Monatswerte');

    isBroken = false;
    await user.click(button('Erneut versuchen'));
    await waitFor(() => expect(usage()).toHaveTextContent('Keine Monatswerte in diesem Zeitraum.'));
    expect(screen.queryByText('nicht geladen')).toBeNull();
  });

  it('scheitern auch die Messstellen, bleibt nur die Meldung', async () => {
    mockWidth(WIDE);
    mockServer(points());
    breakDashboard();
    server.use(http.get('/api/v1/measuring-points', broken));
    openOverview('/?mp=2');
    expect(await screen.findByRole('alert')).toHaveTextContent('Kaputt');
    expect(button('Erneut versuchen')).toBeInTheDocument();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('beim Wechsel des Zeitraums bleiben die geladenen Monate stehen', async () => {
    mockWidth(WIDE);
    chooseRange('2026-02-01', '2026-03-31');
    mockServer(points());
    const { user } = openOverview();
    await atPoint('Brunnen');
    breakDashboard();
    await user.click(button('Einen Monat zurück'));
    expect(await screen.findByText(/^Januar bis Februar 2026: Kaputt/)).toBeInTheDocument();
    expect(screen.queryByText(/Verbräuche fehlen/)).toBeNull();
  });

  it('am Handy lässt sich der Rundgang starten', async () => {
    mockWidth(TABLET);
    mockServer(points());
    breakDashboard();
    openOverview();
    expect(await screen.findByRole('button', { name: 'Rundgang starten' })).toBeInTheDocument();
  });
});

describe('Keine Zeile sichtbar', () => {
  const resolveTo = (mpId: number | null) => {
    const handler = vi.fn(() =>
      mpId === null
        ? HttpResponse.json({ title: 'x', status: 404 }, { status: 404 })
        : HttpResponse.json({ measuring_point_id: mpId, can_assign: false }),
    );
    server.use(http.get('/api/v1/qr-tokens/:token/resolve', handler));
    return handler;
  };
  const hint = () => within(column()).getByText(/nicht in der gefilterten Auswahl/);

  /** Beide Wege zu einer leeren Tabelle; gemerkte Filter wie nach einem Neuladen. */
  beforeEach(() => window.localStorage.setItem('filters.remember', '1'));
  const cases: [string, () => void][] = [
    [
      '„Nur fällige“ ohne Fällige',
      () => {
        mockServer(points().map((mp) => ({ ...mp, last_reading_at: RECENT })));
        window.sessionStorage.setItem('filters.overview.dueOnly', '1');
      },
    ],
    [
      'Filter ohne Treffer',
      () => {
        mockServer(points());
        window.sessionStorage.setItem('filters.dashboard.type', '["heating"]');
      },
    ],
  ];

  it.each(cases)('%s: die Spalte steht mit Hinweis und Scanner', async (_, prepare) => {
    mockWidth(WIDE);
    prepare();
    openOverview();
    await atPoint('Allgemein');
    expect(screen.queryByRole('table', { name: /Messstelle und Monat/ })).toBeNull();
    expect(hint()).toBeInTheDocument();
    expect(button('QR-Code scannen')).toBeInTheDocument();
  });

  it.each(cases)('%s: Code und Link wirken', async (_, prepare) => {
    mockWidth(WIDE);
    prepare();
    const resolve = resolveTo(2);
    const page = openOverview('/erfassen?token=K7MP3X9F');
    await atPoint('Brunnen');
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(address()).toBe('/?mp=2');
    expect(hint()).toBeInTheDocument();
    page.unmount();

    resolveTo(null);
    openOverview('/erfassen?token=K7MP3X9F');
    expect(await screen.findByTestId('record-param-warning')).toHaveTextContent('Ungültiger');
  });
});
