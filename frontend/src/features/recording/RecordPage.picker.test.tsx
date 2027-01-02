/** Auswahl der Messstelle und Adresse der Seite „Erfassen“. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearOverview } from '@/features/overview/overviewStore';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { server } from '@/tests/server';

import { resetRecordFormsForTests } from './formStore';
import {
  RECENT,
  address,
  atPoint,
  button,
  field,
  mockServer,
  openPage,
  point,
} from './roundTestSetup';

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ me: { id: 1, username: 'admin', role: 'admin', is_active: true } }),
}));

const points = () => [
  point(1, 'Zisterne', { last_reading_at: RECENT }),
  point(2, 'Werkstatt', { main_location_name: 'Hof', last_reading_at: null }),
  point(3, 'Anbau', { main_location_name: 'Scheune' }),
  point(4, 'Öltank', { last_reading_at: RECENT, location_name: 'Heizraum' }),
  point(5, 'Ausgebaut', { physical_meters: [] }),
];
const names = () => screen.getAllByRole('link').map((link) => link.textContent);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  sessionStorage.clear();
  resetRecordFormsForTests();
  clearOverview();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Auswahl', () => {
  it('ohne Auswahl: QR-Scanner, Suche und Liste, fällige zuerst', async () => {
    mockServer(points());
    openPage();
    const search = await screen.findByRole('searchbox', { name: 'Messstelle suchen' });
    expect(search).not.toHaveFocus();
    expect(button('QR-Code scannen')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Fällig (2)' })).toBeInTheDocument();
    const [first, second, third, fourth, ...rest] = names();
    expect(first).toMatch(/Werkstatt.*Fällig, noch nie abgelesen/);
    expect(second).toMatch(/Anbau.*Fällig, zuletzt 01\.10\.2026/);
    expect(third).toMatch(/Öltank.*Zuletzt 30\.12\.2026/);
    expect(fourth).toMatch(/Zisterne/);
    expect(rest).toEqual([]); // ohne aktives Register nicht ablesbar
  });

  it.each([
    ['ölt', 'Öltank'],
    ['heizraum', 'Öltank'],
    ['SN-3', 'Anbau'],
    ['hof werk', 'Werkstatt'],
  ])('Suche „%s“ findet %s', async (query, name) => {
    mockServer(points());
    const { user } = openPage();
    await user.type(await screen.findByRole('searchbox'), query);
    expect(names()).toHaveLength(1);
    expect(screen.getByRole('link', { name: new RegExp(name) })).toBeInTheDocument();
  });

  it('kein Treffer: sagt es und leert die Suche auf Wunsch', async () => {
    mockServer(points());
    const { user } = openPage();
    await user.type(await screen.findByRole('searchbox'), 'xyz');
    expect(screen.getByText('Keine Messstelle passt zu „xyz“.')).toBeInTheDocument();
    await user.click(button('Suche leeren'));
    expect(names()).toHaveLength(4);
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('Auswahl steht in der Adresse und übersteht das Neuladen', async () => {
    mockServer(points());
    const first = openPage();
    await first.user.click(await screen.findByRole('link', { name: /Anbau/ }));
    await atPoint('Anbau');
    expect(address()).toBe('/erfassen?mp=3');
    await first.user.type(field(), '12');
    first.unmount();
    resetRecordFormsForTests(); // wie ein App-Update

    openPage('/erfassen?mp=3');
    await atPoint('Anbau');
    expect(field()).toHaveValue('12');
  });

  it('zurück und „Andere Messstelle“ führen zur Liste', async () => {
    mockServer(points());
    const { user } = openPage();
    await user.click(await screen.findByRole('link', { name: /Anbau/ }));
    await atPoint('Anbau');
    expect(button('Speichern')).toBeInTheDocument();
    await user.click(button('test-zurück'));
    await user.click(await screen.findByRole('link', { name: /Zisterne/ }));
    await user.click(await screen.findByRole('button', { name: 'Andere Messstelle' }));
    await screen.findByRole('searchbox');
    await user.click(button('test-zurück'));
    expect(address()).toBe('/');
  });

  it('lädt die Messstellen einmal', async () => {
    mockServer(points());
    const loads = vi.fn(() => HttpResponse.json(points()));
    server.use(http.get('/api/v1/measuring-points', loads));
    openPage('/erfassen?mp=3');
    await atPoint('Anbau');
    expect(loads).toHaveBeenCalledTimes(1);
  });
});

describe('Adresse', () => {
  it.each([
    ['999', /ID 999 wurde nicht gefunden/],
    ['5', /„Ausgebaut“ hat keine aktiven Register/],
    ['abc', /keine gültige Messstelle/],
    ['-1', /keine gültige Messstelle/],
    ['1e3', /keine gültige Messstelle/],
    ['', /keine gültige Messstelle/],
  ])('unbekannte oder nicht ablesbare Messstelle: Hinweis und Liste (mp=%s)', async (mp, text) => {
    mockServer(points());
    const { user } = openPage(`/erfassen?mp=${mp}`);
    expect(await screen.findByTestId('record-param-warning')).toHaveTextContent(text);
    expect(names()).toHaveLength(4);
    await user.click(button('OK, Hinweis schließen'));
    expect(screen.queryByTestId('record-param-warning')).not.toBeInTheDocument();
    expect(names()).toHaveLength(4);
  });

  it('?monat= bietet das Monatsende an', async () => {
    mockServer(points());
    openPage('/erfassen?mp=3&monat=2026-12');
    await atPoint('Anbau');
    expect(button('Stand vom 31.12.')).toBeInTheDocument();
  });

  it.each(['2027-01', '2027-02', '2026-13', 'x', '2026-12-31'])(
    '?monat= mit laufendem, künftigem oder unlesbarem Monat wird ignoriert (%s)',
    async (month) => {
      mockServer(points());
      openPage(`/erfassen?mp=3&monat=${month}&fremd=1`);
      await atPoint('Anbau');
      expect(screen.queryByRole('button', { name: /^Stand vom/ })).not.toBeInTheDocument();
    },
  );
});

describe('QR-Code', () => {
  const resolve = (answer: () => Response) => {
    const tokens: string[] = [];
    server.use(
      http.get('/api/v1/qr-tokens/:token/resolve', ({ params }) => {
        tokens.push(String(params['token']));
        return answer();
      }),
    );
    return tokens;
  };

  it('?token= wird durch ?mp= ersetzt', async () => {
    mockServer(points());
    resolve(() => HttpResponse.json({ measuring_point_id: 4, can_assign: false }));
    const { user } = openPage('/erfassen?token=K7MP3X9F');
    await atPoint('Öltank');
    expect(address()).toBe('/erfassen?mp=4');
    await user.click(button('test-zurück'));
    expect(address()).toBe('/');
  });

  it.each([
    [404, /keine Zuordnung gefunden/],
    [500, /konnte nicht aufgelöst werden/],
  ])('Antwort %i: Hinweis und Liste', async (status, text) => {
    mockServer(points());
    resolve(() => HttpResponse.json({ title: 'x', status }, { status }));
    openPage('/erfassen?token=K7MP3X9F');
    expect(await screen.findByTestId('record-param-warning')).toHaveTextContent(text);
    expect(await screen.findByRole('searchbox')).toBeInTheDocument();
    expect(address()).toBe('/erfassen');
  });

  it('ungültiges Format geht nicht an den Server', async () => {
    mockServer(points());
    const tokens = resolve(() => HttpResponse.json({ measuring_point_id: 4, can_assign: false }));
    openPage('/erfassen?token=..%2f..%2fusers');
    expect(await screen.findByTestId('record-param-warning')).toHaveTextContent(
      'Ungültiger QR-Code.',
    );
    expect(tokens).toEqual([]);
  });

  it('freier Code: zuordnen und danach erfassen', async () => {
    mockServer(points());
    resolve(() => HttpResponse.json({ measuring_point_id: null, can_assign: true }));
    const assigned = vi.fn();
    server.use(
      http.post('/api/v1/qr-tokens/:token/assign', async ({ request }) => {
        assigned(await request.json());
        return HttpResponse.json({});
      }),
    );
    const { user } = openPage('/erfassen?token=K7MP3X9F');
    const dialog = within(await screen.findByRole('dialog', { name: 'QR-Code zuordnen' }));
    await user.selectOptions(dialog.getByLabelText('Messstelle'), 'Anbau');
    await user.click(dialog.getByRole('button', { name: 'Zuordnen' }));
    await atPoint('Anbau');
    expect(assigned).toHaveBeenCalledWith({ measuring_point_id: 3 });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
