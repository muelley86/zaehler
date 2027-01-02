/** Spalte ab 1200 px: Ablesungen und Verbrauch unter dem Formular, Rollen. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cp, dashboardItem, virtualItem } from '@/features/dashboard/testFixtures';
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

import {
  heldAnswer,
  WIDE,
  entriesPage,
  entry,
  mockEntries,
  mockWidth,
  openOverview,
} from './columnTestSetup';
import { clearOverview } from './overviewStore';
import { mockDashboard } from './testSetup';

const SAVE_ON = 'Speichern und weiter';
const points = () => [
  point(1, 'Allgemein', { last_reading_at: RECENT }),
  point(2, 'Brunnen'),
  point(3, 'Carport'),
  point(4, 'Dach'),
];
const row = (name: string) =>
  within(screen.getByRole('table', { name: /Messstelle und Monat/ })).getByRole('link', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  mockWidth(WIDE);
  mockServer(points());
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

async function save(user: UserEvent, label = SAVE_ON): Promise<void> {
  await user.type(field(), '5');
  await user.click(button(label));
}
describe('Unter dem Formular', () => {
  it('Verbrauch je Monat aus den geladenen Daten, mit Werten für Vorleseprogramme', async () => {
    mockDashboard({
      items: [
        dashboardItem({
          id: 2,
          name: 'Brunnen',
          last_reading_at: '2026-11-30T23:59:59',
          consumption: [
            cp('2026-10-01', '120.5', 'kWh', '1.8.0'),
            cp('2026-11-01', '80', 'kWh', '1.8.0'),
          ],
        }),
      ],
    });
    openOverview();
    const table = await screen.findByRole('table', { name: 'Verbrauch in kWh je Monat' });
    expect(within(table).getByRole('row', { name: 'Oktober 2026 120,5 kWh' })).toBeInTheDocument();
    expect(
      within(table).getByRole('row', { name: 'Dezember 2026 keine Daten' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Am meisten im Oktober 2026: 120,5 kWh')).toBeInTheDocument();
  });

  it('die letzten fünf Ablesungen, Verbrauch je Monat und für Admins die Detailseite', async () => {
    const seen = mockEntries(() => entriesPage([entry(1, 20, '1234.5', '2026-12-01T10:00:00')]));
    openOverview();
    await atPoint('Brunnen');
    expect(await screen.findByText('01.12.2026')).toBeInTheDocument();
    expect(screen.getByText(/1\.234,5/)).toBeInTheDocument();
    expect(seen).toContain('?measuring_point_id=2&kind=reading&limit=5');
    expect(screen.getByRole('heading', { name: 'Verbrauch je Monat' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zur Detailseite' })).toHaveAttribute(
      'href',
      '/admin/messstellen/2',
    );
  });

  it('Erfasser sehen den Link zur Detailseite nicht', async () => {
    openOverview('/', 'recorder');
    await atPoint('Brunnen');
    expect(screen.queryByRole('link', { name: 'Zur Detailseite' })).toBeNull();
  });

  it('eine Antwort zur abgewählten Messstelle zählt nicht', async () => {
    let late = (_: Response) => {};
    const held = new Promise<Response>((resolve) => (late = resolve));
    mockEntries((mpId) => (mpId === 2 ? held : entriesPage([entry(4, 40, '44', RECENT)])));
    const { user } = openOverview();
    await atPoint('Brunnen');
    await user.click(row('Dach'));
    await screen.findByText(/^44/);
    await act(async () => {
      late(entriesPage([entry(2, 20, '22', RECENT)]));
      await held;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.queryByText(/^22/)).toBeNull();
    expect(screen.getByText(/^44/)).toBeInTheDocument();
  });

  it('eine überholte Antwort ersetzt die neuere nicht', async () => {
    const old = heldAnswer();
    mockEntries(() => old.handler());
    const { user } = openOverview('/?mp=1');
    await atPoint('Allgemein');
    await waitFor(() => expect(old.handler).toHaveBeenCalled());
    mockEntries(() => entriesPage([entry(2, 10, '55', RECENT)]));
    await save(user, 'Speichern');
    await screen.findByText(/^55/);
    await act(async () => {
      old.answer(entriesPage([entry(1, 10, '11', RECENT)]));
      await old.handler();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.queryByText(/^11/)).toBeNull();
    expect(screen.getByText(/^55/)).toBeInTheDocument();
  });

  it('lädt nach Speichern und „Rückgängig“ neu', async () => {
    const seen = mockEntries();
    const { user } = openOverview('/?mp=1');
    await atPoint('Allgemein');
    await waitFor(() => expect(seen).toHaveLength(1));
    await save(user, 'Speichern');
    await waitFor(() => expect(seen).toHaveLength(2));
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(seen).toHaveLength(3));
  });

  it('Fehler mit „Erneut versuchen“, offline ein Satz', async () => {
    let answer = (): Response => HttpResponse.json({ title: 'Kaputt' }, { status: 500 });
    mockEntries(() => answer());
    const { user } = openOverview();
    expect(await screen.findByText('Kaputt')).toBeInTheDocument();
    answer = () => entriesPage();
    await user.click(button('Erneut versuchen'));
    expect(await screen.findByText('Noch keine Ablesung.')).toBeInTheDocument();
    answer = () => HttpResponse.error();
    await user.click(row('Dach'));
    expect(await screen.findByText(/Ohne Verbindung sind die letzten/)).toBeInTheDocument();
  });
});

describe('Ohne Formular', () => {
  it('eine Messstelle ohne aktives Register sagt es', async () => {
    mockDashboard({ items: [dashboardItem({ id: 2, name: 'Brunnen', registers: [] })] });
    openOverview('/?mp=2');
    await atPoint('Brunnen');
    expect(screen.getByText(/hat kein aktives Register/)).toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).toBeNull();
    // Gelb ist nur der Knopf zum Speichern eines Standes.
    expect(button('Notiz hinzufügen')).not.toHaveClass('bg-action');
  });

  it('verrechnete Messstellen führen zur Detailseite statt in die Spalte', async () => {
    mockDashboard({
      items: [dashboardItem({ id: 2, name: 'Brunnen' })],
      virtual_items: [virtualItem({ id: 9, name: 'Saldo' })],
    });
    const { user } = openOverview();
    await atPoint('Brunnen');
    await user.click(row('Saldo'));
    await screen.findByText('andere Seite');
    expect(address()).toBe('/verrechnung/9');
  });
});

describe('Rollen', () => {
  it('Leser: Notizen statt Formular, ohne Scanner und ohne Lücken', async () => {
    server.use(
      http.get('/api/v1/measuring-points/:id/notes', () =>
        HttpResponse.json([
          {
            id: 1,
            text: 'Schlüssel im Büro',
            created_at: RECENT,
            created_by_username: 'a',
            created_by_user_id: 2,
          },
        ]),
      ),
    );
    const { user } = openOverview('/', 'reader');
    await atPoint('Brunnen');
    expect(await screen.findByText('Schlüssel im Büro')).toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).toBeNull();
    expect(screen.queryByRole('button', { name: /QR-Code/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /nachtragen/ })).toBeNull();
    act(() => row('Dach').focus());
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: 'Dach' })).toHaveFocus(),
    );
  });
});
