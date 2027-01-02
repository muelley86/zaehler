/** Rundgang durch die fälligen Zähler: Reihenfolge, Überspringen, Scan, Abschluss, offline. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';

import { clearOverview, refreshOverview } from '@/features/overview/overviewStore';
import { todayIso } from '@/lib/format';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { refreshMasterDataSnapshot } from '@/lib/offline/masterData';
import { listItems } from '@/lib/offline/outbox';
import { server } from '@/tests/server';

import { resetRecordFormsForTests } from './formStore';
import { readDraft } from './recordDraft';
import { markRound, readRound, startRound, writeRound } from './round';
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

const NAMES = ['Allgemein', 'Brunnen', 'Carport'];
const three = () => NAMES.map((name, i) => point(i + 1, name));
const begin = (ids = [1, 2, 3]) => writeRound(1, startRound(ids));
const SAVE_ON = 'Speichern und weiter';
let scrollTo: MockInstance<typeof window.scrollTo>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) });
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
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

async function save(user: ReturnType<typeof openPage>['user'], value = '5') {
  await user.type(field(), value);
  await user.click(button(SAVE_ON));
}

/** Hält den POST an, bis `answer` ihn beantwortet. */
function holdPost() {
  let answer = (_: Response) => {};
  const response = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  const posts = vi.fn(() => response);
  server.use(http.post('/api/v1/readings', posts));
  return { posts, answer: (value: Response) => answer(value) };
}
const created = () => HttpResponse.json({ id: 1 }, { status: 201 });

describe('Rundgang — Weitergehen', () => {
  it('/erfassen setzt den Rundgang beim nächsten offenen fort', async () => {
    mockServer(three());
    writeRound(1, markRound(startRound([1, 2, 3]), 1, 'skipped'));
    const { user } = openPage();
    await atPoint('Brunnen');
    expect(address()).toBe('/erfassen?mp=2');
    expect(screen.getByText('2 von 3')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '1 von 3 erledigt');
    // Erstes Öffnen: keine Bildschirmtastatur.
    expect(field()).not.toHaveFocus();
    await user.click(button('test-zurück'));
    expect(screen.getByText('Übersichtsseite')).toBeInTheDocument();
  });

  it('„Speichern und weiter“ öffnet den nächsten, Anzeige „2 von 7“', async () => {
    const points = Array.from({ length: 7 }, (_, i) => point(i + 1, `Zähler ${i + 1}`));
    const api = mockServer(points);
    begin(points.map(({ id }) => id));
    const { user } = openPage();
    await atPoint('Zähler 1');
    await save(user);

    await atPoint('Zähler 2');
    expect(address()).toBe('/erfassen?mp=2');
    expect(screen.getByText('2 von 7')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByTestId('record-arrival')).toHaveTextContent('Zähler 2, 2 von 7');
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
    await waitFor(() => expect(field()).toHaveFocus());
    expect(field()).toHaveValue('');
    // Die Meldung gehört zur vorigen Messstelle und bleibt stehen.
    expect(screen.getByTestId('undo-notice')).toHaveTextContent('Zähler 1');
    expect(api.posted).toHaveLength(1);

    await user.click(button('test-zurück'));
    expect(address()).toBe('/');
  });

  it('Überspringen lässt Eingaben als Entwurf stehen und geht weiter', async () => {
    mockServer(three());
    begin();
    const { user } = openPage();
    await atPoint('Allgemein');
    await user.type(field(), '12');
    await user.click(button('Überspringen'));
    await atPoint('Brunnen');
    expect(readRound(1)?.status[1]).toBe('skipped');
    expect(readDraft(1, 1, todayIso())?.values).toEqual({ 10: '12' });
  });

  it('inzwischen von anderen abgelesene Messstelle wird übergangen', async () => {
    const api = mockServer(three());
    api.lastAt.set(1, RECENT);
    begin();
    const { user } = openPage();
    await atPoint('Brunnen');
    expect(screen.getByText('1 von 2')).toBeInTheDocument();
    api.lastAt.set(3, RECENT);
    await act(() => refreshOverview());
    expect(address()).toBe('/erfassen?mp=2');
    await save(user);
    await atPoint('1 gespeichert');
    expect(readRound(1)?.order).toEqual([2]);
    expect(screen.queryByTestId('record-param-warning')).not.toBeInTheDocument();
  });

  it('gelöschte oder entzogene Messstelle wird ohne Meldung übergangen', async () => {
    mockServer(three().slice(1));
    begin();
    openPage('/erfassen?mp=1');
    await atPoint('Brunnen');
    expect(screen.queryByTestId('record-param-warning')).not.toBeInTheDocument();
  });

  it('nimmt die geöffnete Messstelle nicht weg, auch wenn sie nicht mehr fällig ist', async () => {
    const api = mockServer(three());
    api.lastAt.set(1, RECENT);
    begin();
    openPage('/erfassen?mp=1');
    await atPoint('Allgemein');
    await waitFor(() => expect(api.dashboardLoads).toBeGreaterThan(0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(address()).toBe('/erfassen?mp=1');
    expect(screen.getByText('1 von 3')).toBeInTheDocument();
  });

  it('ohne Übersicht wird nicht abgeglichen', async () => {
    mockServer(three());
    server.use(
      http.get('/api/v1/dashboard', () => HttpResponse.json({ title: 'x' }, { status: 500 })),
    );
    begin();
    openPage();
    await atPoint('Allgemein');
    expect(screen.getByText('1 von 3')).toBeInTheDocument();
  });

  it('scheitert ein späteres Laden der Übersicht, bleibt die Ansicht stehen', async () => {
    mockServer(three());
    const fail = () => HttpResponse.json({ title: 'x' }, { status: 500 });
    server.use(http.get('/api/v1/dashboard', fail));
    openPage();
    const search = await screen.findByRole('searchbox');
    let answer = () => {};
    const gate = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const second = vi.fn(() => gate.then(fail));
    server.use(http.get('/api/v1/dashboard', second));
    let reload = Promise.resolve();
    act(() => {
      reload = refreshOverview();
    });
    await waitFor(() => expect(second).toHaveBeenCalled());
    expect(search).toBeInTheDocument();
    answer();
    await act(() => reload);
    expect(search).toBeInTheDocument();
  });

  it('Lieferung: Meldung, aber nicht abgelesen und nicht weiter', async () => {
    const tank = point(1, 'Tank');
    const [meter] = tank.physical_meters;
    const registers = meter!.registers.map((r) => ({ ...r, accepts_deliveries: true }));
    mockServer([{ ...tank, physical_meters: [{ ...meter!, registers }] }, point(2, 'Brunnen')]);
    server.use(
      http.post('/api/v1/registers/10/deliveries', () =>
        HttpResponse.json(
          { id: 1, register_id: 10, amount: '500', delivery_at: RECENT },
          { status: 201 },
        ),
      ),
    );
    begin([1, 2]);
    const { user } = openPage();
    await atPoint('Tank');
    await user.click(button('Lieferung'));
    await user.type(screen.getByLabelText(/^Menge/), '500');
    await user.click(button('Lieferung speichern'));
    expect(await screen.findByText(/^Lieferung gespeichert/)).toBeInTheDocument();
    expect(address()).toBe('/erfassen?mp=1');
    expect(readRound(1)?.status[1]).toBe('open');
  });
});

describe('Rundgang — laufendes Speichern und neuer Tag', () => {
  it('während des Speicherns übersprungen: zählt am Ende als gespeichert', async () => {
    mockServer(three());
    const { posts, answer } = holdPost();
    begin();
    const { user } = openPage();
    await atPoint('Allgemein');
    await save(user);
    await waitFor(() => expect(posts).toHaveBeenCalled());
    await user.click(button('Überspringen'));
    await atPoint('Brunnen');
    expect(readRound(1)?.status[1]).toBe('skipped');
    answer(created());
    await waitFor(() => expect(readRound(1)?.status[1]).toBe('saved'));
    expect(address()).toBe('/erfassen?mp=2');
  });

  it('scheitert das Speichern, bleibt sie übersprungen', async () => {
    mockServer(three());
    const { posts, answer } = holdPost();
    begin();
    const { user } = openPage();
    await atPoint('Allgemein');
    await save(user);
    await waitFor(() => expect(posts).toHaveBeenCalled());
    await user.click(button('Überspringen'));
    await atPoint('Brunnen');
    answer(HttpResponse.json({ title: 'Abgelehnt', status: 409 }, { status: 409 }));
    await waitFor(() => expect(readDraft(1, 1, todayIso())?.time.kind).toBe('now'));
    expect(readRound(1)?.status[1]).toBe('skipped');
  });

  it('am nächsten Tag führt „Überspringen“ zur Auswahl statt festzuhängen', async () => {
    mockServer(three());
    begin();
    openPage();
    await atPoint('Allgemein');
    vi.setSystemTime(new Date(2027, 0, 2, 0, 5));
    fireEvent.click(button('Überspringen'));
    expect(await screen.findByRole('heading', { name: /^Fällig/ })).toBeInTheDocument();
  });
});

describe('Rundgang — halb gespeichert', () => {
  it('übersprungen, während ein Register noch eine Warnung hat: „nachholen“ führt dorthin zurück', async () => {
    const mp = point(1, 'Allgemein');
    const [meter] = mp.physical_meters;
    const [register] = meter!.registers;
    const registers = [register!, { ...register!, id: 11, label: 'Einspeisung' }];
    const api = mockServer([{ ...mp, physical_meters: [{ ...meter!, registers }] }]);
    server.use(
      http.post('/api/v1/readings', async ({ request }) => {
        const body = (await request.json()) as { register_id: number };
        if (body.register_id === 10) {
          api.lastAt.set(1, new Date().toISOString());
          return HttpResponse.json({ id: 1 }, { status: 201 });
        }
        return HttpResponse.json(
          {
            title: 'x',
            detail: 'Zu klein.',
            status: 400,
            acknowledge_field: 'acknowledge_warnings',
          },
          { status: 400 },
        );
      }),
    );
    begin([1]);
    const { user } = openPage();
    await atPoint('Allgemein');
    await user.type(field(), '5');
    await user.type(screen.getByRole('textbox', { name: /^Einspeisung/ }), '7');
    await user.click(button(SAVE_ON));
    await screen.findByText('Zu klein.');
    await user.click(button('Überspringen'));
    await atPoint('0 gespeichert, 1 übersprungen');
    await user.click(button('Übersprungene nachholen'));
    await atPoint('Allgemein');
    expect(screen.getByRole('textbox', { name: /^Einspeisung/ })).toHaveValue('7');
  });
});

describe('Rundgang — Rückgängig', () => {
  it('Rückgängig öffnet die Messstelle im Rundgang wieder', async () => {
    mockServer(three());
    begin();
    const { user } = openPage();
    await atPoint('Allgemein');
    await save(user);
    await atPoint('Brunnen');
    await user.click(button('Rückgängig'));
    await screen.findByText('Rückgängig gemacht.');
    expect(readRound(1)?.status[1]).toBe('open');
    expect(address()).toBe('/erfassen?mp=2'); // Der Benutzer bleibt, wo er ist.
  });

  it('der Abgleich entfernt sie nicht, solange die Übersicht das Löschen nicht kennt', async () => {
    const api = mockServer(three());
    server.use(
      // Der Server antwortet der Übersicht weiter mit dem alten Stand.
      http.delete('/api/v1/readings/:id', () => new HttpResponse(null, { status: 204 })),
    );
    begin([1, 2]);
    const { user } = openPage();
    await atPoint('Allgemein');
    await save(user);
    await atPoint('Brunnen');
    const loads = api.dashboardLoads;
    await user.click(button('Rückgängig'));
    await screen.findByText('Rückgängig gemacht.');
    await waitFor(() => expect(api.dashboardLoads).toBeGreaterThan(loads));
    await user.click(button('Überspringen'));
    await atPoint('Allgemein');
  });

  it('nur das zweite Erfassen zurückgenommen: bleibt gespeichert', async () => {
    mockServer(three());
    begin();
    const { user } = openPage();
    await atPoint('Allgemein');
    await save(user);
    await atPoint('Brunnen');
    await user.click(button('test-zurück'));
    openPage('/erfassen?mp=1');
    await atPoint('Allgemein');
    await save(user, '6');
    await atPoint('Brunnen');
    await user.click(button('Rückgängig'));
    await screen.findByText('Rückgängig gemacht.');
    expect(readRound(1)?.status[1]).toBe('saved');
  });

  it('im Abschluss zurückgenommen: der Rundgang lässt sich fortsetzen', async () => {
    mockServer(three());
    begin([1]);
    const { user } = openPage();
    await atPoint('Allgemein');
    await save(user);
    await atPoint('1 gespeichert');
    await user.click(button('Rückgängig'));
    await atPoint('0 gespeichert, 1 offen');
    await user.click(button('Rundgang fortsetzen'));
    await atPoint('Allgemein');
  });
});

describe('Rundgang — Scan', () => {
  it('Scan eines Zählers außerhalb der Reihe: danach geht es beim nächsten offenen weiter', async () => {
    mockServer([...three(), point(9, 'Werkstatt', { last_reading_at: RECENT })]);
    server.use(
      http.get('/api/v1/qr-tokens/:token/resolve', () =>
        HttpResponse.json({ measuring_point_id: 9, can_assign: false }),
      ),
    );
    begin();
    const { user } = openPage();
    await atPoint('Allgemein');
    await user.click(button('test /erfassen?token=K7MP3X9F'));
    await atPoint('Werkstatt');
    expect(address()).toBe('/erfassen?mp=9');
    expect(screen.getByText('Außer der Reihe, noch 3 offen')).toBeInTheDocument();
    await save(user);
    await atPoint('Allgemein');
    expect(screen.getByText('1 von 3')).toBeInTheDocument();
  });

  it('Scan ohne Netz und ohne gespeicherte Zuordnung: Hinweis mit Weg zur Liste', async () => {
    mockServer(three());
    server.use(http.get('/api/v1/qr-tokens/:token/resolve', () => HttpResponse.error()));
    begin();
    const { user } = openPage('/erfassen?mp=2&token=K7MP3X9F');
    expect(await screen.findByTestId('record-param-warning')).toHaveTextContent(
      /Ohne Verbindung .* noch nie gescannt/,
    );
    // Die Messstelle von vorher steht noch da, der Token ist aus der Adresse.
    await atPoint('Brunnen');
    await waitFor(() => expect(address()).toBe('/erfassen?mp=2'));
    await user.click(button('Zur Liste'));
    expect(await screen.findByRole('link', { name: /Carport/ })).toBeInTheDocument();
    await user.click(button('Rundgang fortsetzen'));
    await atPoint('Allgemein');
    expect(screen.queryByTestId('record-param-warning')).not.toBeInTheDocument();
  });
});

describe('Rundgang — Abschluss', () => {
  const almostDone = () => {
    const round = [1, 2, 3].reduce(
      (r, id) => markRound(r, id, 'saved'),
      startRound([1, 2, 3, 4, 5]),
    );
    writeRound(1, markRound(round, 4, 'skipped'));
  };
  const five = () => [1, 2, 3, 4, 5].map((id) => point(id, `Zähler ${id}`));

  it('Abschluss „4 gespeichert, 1 übersprungen“ mit „Übersprungene nachholen“', async () => {
    mockServer(five());
    almostDone();
    const { user } = openPage();
    await atPoint('Zähler 5');
    await save(user);
    const title = await atPoint('4 gespeichert, 1 übersprungen');
    await waitFor(() => expect(title).toHaveFocus());
    expect(button('Übersprungene nachholen')).toHaveClass('bg-action');
    expect(button('Zur Übersicht')).not.toHaveClass('bg-action');

    await user.click(button('Übersprungene nachholen'));
    await atPoint('Zähler 4');
    expect(screen.getByText('4 von 5')).toBeInTheDocument();
  });

  it('ohne Übersprungene nur der Weg zur Übersicht', async () => {
    mockServer(three());
    begin([2]);
    const { user } = openPage();
    await atPoint('Brunnen');
    await save(user);
    await atPoint('1 gespeichert');
    expect(screen.queryByRole('button', { name: /nachholen/ })).not.toBeInTheDocument();
    expect(button('Zur Übersicht')).toHaveClass('bg-action');
    await user.click(button('Zur Übersicht'));
    expect(address()).toBe('/');
  });

  it('alle inzwischen von anderen abgelesen: sagt das statt „0 gespeichert“', async () => {
    const api = mockServer(three());
    for (const id of [1, 2, 3]) api.lastAt.set(id, RECENT);
    begin();
    openPage();
    await atPoint('Alles schon abgelesen');
  });

  it('danach zeigt „Erfassen“ wieder die Auswahl', async () => {
    mockServer(three());
    begin([2]);
    const { user } = openPage();
    await atPoint('Brunnen');
    await save(user);
    await atPoint('1 gespeichert');
    await user.click(button('test /erfassen'));
    expect(await screen.findByRole('searchbox')).toBeInTheDocument();
    expect(readRound(1)).toBeNull();
  });

  it('Beenden verlässt den Rundgang und führt zur Übersicht', async () => {
    mockServer(three());
    begin();
    const { user } = openPage();
    await atPoint('Allgemein');
    await user.type(field(), '12');
    await user.click(button('Beenden'));
    expect(address()).toBe('/');
    expect(readRound(1)).toBeNull();
    expect(readDraft(1, 1, todayIso())?.values).toEqual({ 10: '12' });
  });
});

describe('Rückgängig nach abgebrochenem Senden', () => {
  it('der Stand kam an, die Antwort nicht: meldet keinen Erfolg', async () => {
    const posts = vi.fn(() => HttpResponse.error());
    mockServer(three());
    server.use(http.post('/api/v1/readings', posts));
    begin();
    const { user } = openPage();
    await atPoint('Allgemein');
    await save(user);
    await atPoint('Brunnen');
    await user.click(button('Rückgängig'));
    expect(await screen.findByTestId('undo-result')).toHaveTextContent(
      /^Aus der Warteschlange entfernt\. Die Verbindung brach beim Senden ab/,
    );
    expect(await listItems(1)).toHaveLength(0);
    expect(posts).toHaveBeenCalledTimes(1);
    expect(readRound(1)?.status[1]).toBe('open');
  });
});

describe('Rundgang — offline', () => {
  it('ganzer Rundgang offline aus dem Stammdaten-Abbild', async () => {
    mockServer(three());
    await refreshMasterDataSnapshot(1);
    server.use(
      http.get('/api/v1/measuring-points', () => HttpResponse.error()),
      http.get('/api/v1/measuring-points/:id/state', () => HttpResponse.error()),
      http.get('/api/v1/measuring-points/:id/notes', () => HttpResponse.error()),
      http.get('/api/v1/dashboard', () => HttpResponse.error()),
      http.post('/api/v1/readings', () => HttpResponse.error()),
    );
    begin();
    const { user } = openPage();
    for (const name of NAMES) {
      await atPoint(name);
      await save(user);
    }
    await atPoint('3 gespeichert');
    expect(await listItems(1)).toHaveLength(3);
    fireEvent.click(button('test /erfassen'));
    expect(await screen.findByText('Alles abgelesen.')).toBeInTheDocument();
  });
});
