/** QR-Scan: Warten auf die Auflösung, Scheitern, Abbrechen, Verlauf. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearOverview } from '@/features/overview/overviewStore';
import type { ScannedQr } from '@/features/scanner/parseScannedUrl';
import { api } from '@/lib/api';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { server } from '@/tests/server';

import { isSaving, resetRecordFormsForTests, subscribeForms } from './formStore';
import { readRound, startRound, writeRound } from './round';
import {
  RECENT,
  address,
  atPoint,
  button,
  field,
  mockServer,
  openPage,
  point,
  withNight,
} from './roundTestSetup';

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ me: { id: 1, username: 'admin', role: 'admin', is_active: true } }),
}));
vi.mock('@/features/scanner/QrScanSheet', () => ({
  QrScanSheet: (props: { onScanned: (qr: ScannedQr) => void; onClose: () => void }) => {
    const scan = (qr: ScannedQr) => () => {
      props.onScanned(qr);
      props.onClose();
    };
    return (
      <>
        <button onClick={scan({ kind: 'token', token: 'K7MP3X9F' })}>scan-code</button>
        <button onClick={scan({ kind: 'mp', mp: 3 })}>scan-messstelle</button>
        <button onClick={scan({ kind: 'mp', mp: 1 })}>scan-allgemein</button>
      </>
    );
  },
}));
// Das Modul des Zuordnungsdialogs lädt erst, wenn `sheet.loaded` erfüllt ist.
const sheet = vi.hoisted(() => ({ loaded: Promise.resolve() }));
vi.mock('@/features/scanner/TokenAssignSheet', async () => {
  await sheet.loaded;
  return {
    TokenAssignSheet: (props: { onAssigned: (mpId: number) => void }) => (
      <>
        <button onClick={() => props.onAssigned(1)}>assign-allgemein</button>
        <button onClick={() => props.onAssigned(9)}>assign-werkstatt</button>
      </>
    ),
  };
});

const SAVE_ON = 'Speichern und weiter';
const WAITING = 'QR-Code wird gelesen …';
const SCAN = 'test /erfassen?mp=1&token=K7MP3X9F';
const points = () => [
  point(1, 'Allgemein'),
  point(2, 'Brunnen'),
  point(3, 'Carport'),
  point(9, 'Werkstatt', { last_reading_at: RECENT }),
];
const warning = () => screen.queryByTestId('record-param-warning');
const waiting = () => screen.queryByText(WAITING, { selector: 'p' });

function held() {
  let answer = (_: Response) => {};
  const response = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  return { handler: vi.fn(() => response), answer: (value: Response) => answer(value) };
}
const holdToken = () => {
  const token = held();
  server.use(http.get('/api/v1/qr-tokens/:token/resolve', token.handler));
  return token;
};
const resolved = (mpId: number) =>
  HttpResponse.json({ measuring_point_id: mpId, can_assign: false });
const unknown = () => HttpResponse.json({ title: 'x', status: 404 }, { status: 404 });
const free = () => HttpResponse.json({ measuring_point_id: null, can_assign: true });
const created = () => HttpResponse.json({ id: 1 }, { status: 201 });

/** Alle Folgeschritte einer erfüllten Zusage sind gelaufen; hängt an keiner Frist. */
const microtasksDone = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Schickt die Antwort auf den Code und kehrt zurück, wenn die Seite sie verarbeitet
 * und React alles gerendert hat, was daraus folgt: Danach steht der Endzustand.
 */
async function codeHandled(answer: () => void) {
  const { calls, results } = vi.mocked(api.get).mock;
  const index = calls.map(([path]) => path.includes('/qr-tokens/')).lastIndexOf(true);
  const read: unknown = results[index]?.value;
  expect(read).toBeInstanceOf(Promise);
  await act(async () => {
    answer();
    await Promise.resolve(read).catch(() => undefined);
    await microtasksDone();
  });
}

/** Dasselbe für die Antwort auf das Speichern von Messstelle 1. */
async function saveHandled(answer: () => void) {
  const key = { userId: 1, mpId: 1 };
  expect(isSaving(key)).toBe(true);
  await act(async () => {
    answer();
    await new Promise<void>((resolve) => {
      const stop = subscribeForms(() => {
        if (isSaving(key)) return;
        stop();
        resolve();
      });
    });
  });
}

/** Am Desktop steht der Scanner neben dem Titel, am Handy in der Kopfzeile der App. */
function desktop() {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    Object.assign(new EventTarget(), {
      matches: query.includes('min-width'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
    }),
  );
}

beforeEach(() => {
  vi.spyOn(api, 'get');
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  sessionStorage.clear();
  resetRecordFormsForTests();
  clearOverview();
  mockServer(points());
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function startSave(ids = [1, 2, 3]) {
  const post = held();
  server.use(http.post('/api/v1/readings', post.handler));
  const token = holdToken();
  writeRound(1, startRound(ids));
  const { user, hold, release } = openPage();
  await atPoint('Allgemein');
  await user.type(field(), '5');
  await user.click(button(SAVE_ON));
  await waitFor(() => expect(post.handler).toHaveBeenCalled());
  return { user, post, token, hold, release };
}

/** Speichert A, scannt sofort und lässt beide Antworten offen. */
async function saveThenScan(ids?: number[]) {
  const page = await startSave(ids);
  await page.user.click(button(SCAN));
  await waitFor(() => expect(page.token.handler).toHaveBeenCalled());
  return page;
}
const savedA = () => waitFor(() => expect(readRound(1)?.status[1]).toBe('saved'));

describe('Scan aus dem Formular', () => {
  it('die Antwort auf das Speichern verdrängt den Scan nicht', async () => {
    const { user, post, token } = await saveThenScan();
    post.answer(created());
    await screen.findByTestId('undo-notice');
    await savedA();
    expect(address()).toContain('token=');
    token.answer(resolved(9));
    await atPoint('Werkstatt');
    expect(address()).toBe('/erfassen?mp=9');
    server.use(http.post('/api/v1/readings', created));
    await user.type(field(), '5');
    await user.click(button(SAVE_ON));
    await atPoint('Brunnen');
  });

  it('war A der letzte offene, folgt nach dem gescannten Zähler der Abschluss', async () => {
    const { user, post, token } = await saveThenScan([1]);
    post.answer(created());
    await savedA();
    token.answer(resolved(9));
    await atPoint('Werkstatt');
    server.use(http.post('/api/v1/readings', created));
    await user.type(field(), '5');
    await user.click(button(SAVE_ON));
    await atPoint('1 gespeichert');
  });

  it('solange der Code gelesen wird, ist das Formular gesperrt, aber nicht verworfen', async () => {
    const token = holdToken();
    writeRound(1, startRound([1, 2, 3]));
    const { user } = openPage();
    await atPoint('Allgemein');
    await user.type(field(), '77');
    const input = field();
    await user.click(button(SCAN));
    expect(screen.getByText(WAITING, { selector: 'p' })).toBeVisible();
    expect(screen.getByTestId('record-arrival')).toHaveTextContent(WAITING);
    expect(input).toBeInTheDocument();
    expect(input).not.toBeVisible();
    expect(screen.queryByRole('button', { name: 'Überspringen' })).not.toBeInTheDocument();

    token.answer(unknown());
    await waitFor(() => expect(input).toBeVisible());
    expect(input).toHaveValue('77');
    expect(warning()).toHaveTextContent(/keine Zuordnung gefunden/);
    expect(address()).toBe('/erfassen?mp=1');
  });

  it('scheitert der Code nach gespeichertem A, geht es mit Hinweis beim nächsten weiter', async () => {
    const { post, token } = await saveThenScan();
    post.answer(created());
    await savedA();
    token.answer(unknown());
    await atPoint('Brunnen');
    expect(warning()).toHaveTextContent(/keine Zuordnung gefunden/);
  });

  it('scheitert der Code, während A noch speichert, übersteht der Hinweis das Weitergehen', async () => {
    const { post, token } = await saveThenScan();
    token.answer(unknown());
    await waitFor(() => expect(warning()).toBeInTheDocument());
    post.answer(created());
    await atPoint('Brunnen');
    expect(warning()).toHaveTextContent(/keine Zuordnung gefunden/);
  });

  it('ein gelesener Code ist erledigt: Ein späterer Fehlscan bleibt beim Zähler', async () => {
    const { user, post, token } = await saveThenScan();
    post.answer(created());
    await savedA();
    await codeHandled(() => token.answer(resolved(1)));
    expect(address()).toBe('/erfassen?mp=1');
    expect(field()).toBeVisible();
    server.use(http.get('/api/v1/qr-tokens/:token/resolve', unknown));
    await user.click(button(SCAN));
    await waitFor(() => expect(warning()).toBeInTheDocument());
    await waitFor(() => expect(address()).not.toContain('token='));
    expect(address()).toBe('/erfassen?mp=1');
  });

  it('der Code des gespeicherten Zählers, gelesen vor der Speicherantwort: Der Zähler bleibt offen', async () => {
    const { post, token } = await saveThenScan();
    await codeHandled(() => token.answer(resolved(1)));
    await saveHandled(() => post.answer(created()));
    expect(readRound(1)?.status[1]).toBe('saved');
    expect(address()).toBe('/erfassen?mp=1');
    expect(field()).toBeVisible();
  });

  it('direkter Code des Zählers, der gerade speichert: Der Zähler bleibt offen', async () => {
    desktop();
    const { user, post } = await startSave();
    await user.click(button('QR-Code scannen'));
    await user.click(await screen.findByText('scan-allgemein'));
    await saveHandled(() => post.answer(created()));
    expect(readRound(1)?.status[1]).toBe('saved');
    expect(address()).toBe('/erfassen?mp=1');
    expect(field()).toBeVisible();
  });

  it('endet das Speichern nach dem Fehlscan mit einem Fehler, gilt danach wieder der normale Ablauf', async () => {
    const { user, post, token } = await saveThenScan();
    token.answer(unknown());
    await waitFor(() => expect(warning()).toBeInTheDocument());
    post.answer(HttpResponse.json({ title: 'Nein', status: 400 }, { status: 400 }));
    await screen.findByTestId('record-error');
    server.use(http.post('/api/v1/readings', created));
    await user.click(button(SAVE_ON));
    await atPoint('Brunnen');
    await waitFor(() => expect(field()).toHaveFocus());
    expect(warning()).not.toBeInTheDocument();
  });

  it('wird A nach dem Fehlscan übersprungen, bekommt nach B der nächste Zähler den Fokus', async () => {
    const { user, post, token } = await saveThenScan();
    token.answer(unknown());
    await waitFor(() => expect(warning()).toBeInTheDocument());
    await user.click(button('Überspringen'));
    await atPoint('Brunnen');
    post.answer(created());
    await savedA();
    server.use(http.post('/api/v1/readings', created));
    await user.type(field(), '5');
    await user.click(button(SAVE_ON));
    await atPoint('Carport');
    await waitFor(() => expect(field()).toHaveFocus());
  });

  it('Abbrechen gibt das Formular frei, eine späte Antwort ändert nichts', async () => {
    const token = holdToken();
    writeRound(1, startRound([1, 2, 3]));
    const { user } = openPage('/erfassen?mp=1&token=K7MP3X9F');
    await user.click(await screen.findByRole('button', { name: 'Abbrechen' }));
    await atPoint('Allgemein');
    expect(address()).toBe('/erfassen?mp=1');
    await waitFor(() => expect(field()).toHaveFocus());
    token.answer(resolved(9));
    await user.type(field(), '5');
    expect(address()).toBe('/erfassen?mp=1');
    expect(warning()).not.toBeInTheDocument();
  });

  it('Abbrechen nach gespeichertem A geht zum nächsten offenen', async () => {
    const { user, post } = await saveThenScan();
    post.answer(created());
    await savedA();
    await user.click(button('Abbrechen'));
    await atPoint('Brunnen');
  });
});

describe('Antworten, während der Adresswechsel noch nicht gerendert ist', () => {
  const saveArrives = async (post: ReturnType<typeof held>) => {
    post.answer(created());
    await screen.findByTestId('undo-notice');
  };

  it('Hinweis und freies Formular kommen gemeinsam', async () => {
    const { token, hold, release } = await saveThenScan();
    hold();
    await codeHandled(() => token.answer(unknown()));
    expect(warning() === null).toBe(waiting() !== null);
    release();
    await waitFor(() => expect(warning()).toBeInTheDocument());
    expect(waiting()).not.toBeInTheDocument();
  });

  it('gespeichert nach dem Fehlscan: geht mit Hinweis weiter', async () => {
    const { post, token, hold, release } = await saveThenScan();
    hold();
    await codeHandled(() => token.answer(unknown()));
    await saveArrives(post);
    release();
    await atPoint('Brunnen');
    expect(warning()).toHaveTextContent(/keine Zuordnung gefunden/);
    expect(waiting()).not.toBeInTheDocument();
  });

  it('gespeichert nach dem Abbrechen: geht weiter, mit Fokus', async () => {
    const { user, post, hold, release } = await saveThenScan();
    hold();
    await user.click(button('Abbrechen'));
    await saveArrives(post);
    release();
    await atPoint('Brunnen');
    await waitFor(() => expect(field()).toHaveFocus());
  });

  it.each([
    ['gelesen', () => resolved(9)],
    ['gescheitert', unknown],
  ])('nach dem Abbrechen zählt eine späte Antwort nicht mehr (%s)', async (_, answer) => {
    const { user, token, hold, release } = await saveThenScan();
    hold();
    await user.click(button('Abbrechen'));
    await codeHandled(() => token.answer(answer()));
    release();
    expect(address()).toBe('/erfassen?mp=1');
    expect(warning()).not.toBeInTheDocument();
  });

  it('zweimal „Abbrechen“ verlässt die Seite nicht', async () => {
    holdToken();
    const { user, hold, release } = openPage();
    await user.click(await screen.findByRole('button', { name: 'QR-Code scannen' }));
    await user.click(await screen.findByText('scan-code'));
    const cancel = await screen.findByRole('button', { name: 'Abbrechen' });
    hold();
    await user.click(cancel);
    await user.click(cancel);
    release();
    expect(await screen.findByRole('searchbox')).toBeInTheDocument();
  });

  it('gespeichert, während der gelesene Code schon weiterleitet: der gescannte Zähler gewinnt', async () => {
    const { post, token, hold, release } = await saveThenScan();
    hold();
    await codeHandled(() => token.answer(resolved(9)));
    await saveArrives(post);
    release();
    await atPoint('Werkstatt');
    expect(address()).toBe('/erfassen?mp=9');
  });

  it.each([
    ['scan-code', 'Werkstatt'],
    ['scan-messstelle', 'Carport'],
  ])('gespeichert direkt nach dem Scan: der Scan wird nicht verdrängt (%s)', async (scan, name) => {
    desktop();
    const { user, post, token, hold, release } = await startSave();
    await user.click(button('QR-Code scannen'));
    const scanned = await screen.findByText(scan);
    hold();
    await user.click(scanned);
    await saveArrives(post);
    release();
    token.answer(resolved(9));
    await atPoint(name);
  });
});

describe('Code für A aus einer anderen Ansicht, während A noch speichert', () => {
  const scanCode = async (user: ReturnType<typeof openPage>['user']) => {
    await user.click(button('QR-Code scannen'));
    await user.click(await screen.findByText('scan-code'));
  };
  const staysAtA = async (post: ReturnType<typeof held>) => {
    await atPoint('Allgemein');
    await saveHandled(() => post.answer(created()));
    expect(readRound(1)?.status[1]).toBe('saved');
    expect(address()).toBe('/erfassen?mp=1');
    expect(field()).toBeVisible();
  };

  it('nach „Überspringen“: A bleibt offen', async () => {
    desktop();
    const { user, post, token } = await startSave();
    await user.click(button('Überspringen'));
    await atPoint('Brunnen');
    await scanCode(user);
    await waitFor(() => expect(token.handler).toHaveBeenCalled());
    await codeHandled(() => token.answer(resolved(1)));
    await staysAtA(post);
  });

  it('erst Code für 9, dann Code für A: A bleibt offen', async () => {
    desktop();
    const { user, post, token } = await startSave();
    await scanCode(user);
    await waitFor(() => expect(token.handler).toHaveBeenCalled());
    await codeHandled(() => token.answer(resolved(9)));
    await atPoint('Werkstatt');
    server.use(http.get('/api/v1/qr-tokens/:token/resolve', () => resolved(1)));
    await scanCode(user);
    await staysAtA(post);
  });

  it('aus der Liste: A bleibt offen', async () => {
    const { user, post, token } = await startSave();
    await user.click(button('test /erfassen?ansicht=liste'));
    await screen.findByRole('searchbox');
    await scanCode(user);
    await waitFor(() => expect(token.handler).toHaveBeenCalled());
    await codeHandled(() => token.answer(resolved(1)));
    await staysAtA(post);
  });

  it('direkter Code nach „Überspringen“: A bleibt offen, erneutes Speichern geht weiter', async () => {
    desktop();
    const { user, post } = await startSave();
    await user.click(button('Überspringen'));
    await atPoint('Brunnen');
    await user.click(button('QR-Code scannen'));
    await user.click(await screen.findByText('scan-allgemein'));
    await staysAtA(post);
    server.use(http.post('/api/v1/readings', created));
    await user.type(field(), '6');
    await user.click(button(SAVE_ON));
    await atPoint('Brunnen');
  });

  it('A ist schon fertig gespeichert, als der Code dorthin führt: A bleibt offen', async () => {
    desktop();
    const { user, post } = await startSave();
    await user.click(button('Überspringen'));
    await atPoint('Brunnen');
    await saveHandled(() => post.answer(created()));
    await user.click(button('QR-Code scannen'));
    await user.click(await screen.findByText('scan-allgemein'));
    await atPoint('Allgemein');
    await waitFor(() => expect(field()).toBeVisible());
    await act(microtasksDone);
    expect(address()).toBe('/erfassen?mp=1');
  });
});

describe('Code für A, während dort eine Warnung wartet', () => {
  const warn = () =>
    HttpResponse.json(
      { title: 'x', detail: 'Zu klein.', status: 400, acknowledge_field: 'acknowledge_warnings' },
      { status: 400 },
    );
  const night = () => screen.getByRole('textbox', { name: /^Nacht/ });

  /** Bei A wird „Bezug“ gesichert, für „Nacht“ kommt eine Warnung; die Antworten stehen aus. */
  async function startTwo() {
    const [first, second] = [held(), held()];
    const answers = [first.handler, second.handler];
    const [a, ...others] = points();
    mockServer([withNight(a!), ...others]);
    server.use(http.post('/api/v1/readings', () => answers.shift()?.()));
    const token = holdToken();
    writeRound(1, startRound([1, 2, 3]));
    const { user } = openPage();
    await atPoint('Allgemein');
    await user.type(field(), '5');
    await user.type(night(), '6');
    await user.click(button(SAVE_ON));
    await waitFor(() => expect(first.handler).toHaveBeenCalled());
    const warned = () =>
      saveHandled(() => {
        first.answer(created());
        second.answer(warn());
      });
    return { user, token, warned };
  }
  async function scanned({ user, token }: Awaited<ReturnType<typeof startTwo>>, mpId?: number) {
    await user.click(button(SCAN));
    await waitFor(() => expect(token.handler).toHaveBeenCalled());
    await codeHandled(() => token.answer(mpId === undefined ? unknown() : resolved(mpId)));
  }

  it.each([
    ['nach der Warnung', false],
    ['während des ersten Durchgangs', true],
  ])('Code %s: bleibt dort, „Speichern und weiter“ geht weiter', async (_, early) => {
    const page = await startTwo();
    if (!early) await page.warned();
    await scanned(page, 1);
    if (early) await page.warned();
    expect(await screen.findByText('Zu klein.')).toBeVisible();
    expect(address()).toBe('/erfassen?mp=1');
    await page.user.clear(night());
    expect(address()).toBe('/erfassen?mp=1');
    await page.user.click(button(SAVE_ON));
    await atPoint('Brunnen');
    expect(readRound(1)?.status[1]).toBe('saved');
  });

  it('auch das Verlassen der geleerten Felder geht weiter', async () => {
    const page = await startTwo();
    await page.warned();
    await scanned(page, 1);
    await page.user.click(night());
    await page.user.clear(night());
    await page.user.click(screen.getByRole('heading', { level: 2 }));
    await atPoint('Brunnen');
  });

  it('Code für 9 während des ersten Durchgangs: Die Seite bleibt beim gescannten Zähler', async () => {
    const page = await startTwo();
    await scanned(page, 9);
    await atPoint('Werkstatt');
    await page.warned();
    await act(microtasksDone);
    expect(address()).toBe('/erfassen?mp=9');
    expect(readRound(1)?.status[1]).toBe('open');
  });

  it('ein Fehlscan nach der Warnung wirkt nicht nach: weiter ohne Hinweis, mit Fokus', async () => {
    const page = await startTwo();
    await page.warned();
    await scanned(page);
    await waitFor(() => expect(warning()).toBeInTheDocument());
    await page.user.clear(night());
    await page.user.click(button(SAVE_ON));
    await atPoint('Brunnen');
    expect(warning()).not.toBeInTheDocument();
    await waitFor(() => expect(field()).toHaveFocus());
  });
});

describe('„Rückgängig“, während ein Code ansteht', () => {
  it.each([
    ['Fehlscan', (token: ReturnType<typeof held>) => codeHandled(() => token.answer(unknown()))],
    ['Abbrechen', () => userEvent.click(button('Abbrechen'))],
  ])('danach %s: A ist wieder offen, es geht nicht weiter', async (_, end) => {
    const { user, post, token } = await saveThenScan();
    post.answer(created());
    await savedA();
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    await screen.findByText('Rückgängig gemacht.');
    expect(readRound(1)?.status[1]).toBe('open');
    await end(token);
    await waitFor(() => expect(waiting()).not.toBeInTheDocument());
    expect(address()).toBe('/erfassen?mp=1');
    expect(field()).toBeVisible();
  });
});

describe('Freier Code, den der Benutzer zuordnen darf', () => {
  const dialog = () => screen.queryByText('assign-werkstatt');

  let load = () => {};
  afterEach(() => load());

  // Zuerst: Das Modul wird nur beim ersten Öffnen geladen.
  it('Adresse, Formular und Weitergehen warten nicht auf das Laden des Dialogs', async () => {
    sheet.loaded = new Promise<void>((resolve) => {
      load = resolve;
    });
    const { post, token } = await saveThenScan();
    await codeHandled(() => token.answer(free()));
    expect(address()).toBe('/erfassen?mp=1');
    expect(waiting()).not.toBeInTheDocument();
    expect(field()).toBeVisible();
    expect(dialog()).not.toBeInTheDocument();
    await saveHandled(() => post.answer(created()));
    expect(address()).toBe('/erfassen?mp=2');
    expect(dialog()).not.toBeInTheDocument();
    load();
    expect(await screen.findByText('assign-werkstatt')).toBeInTheDocument();
  });

  it('einem anderen Zähler zugeordnet, während A speichert: Der zugeordnete bleibt offen', async () => {
    const { user, post, token } = await saveThenScan();
    await codeHandled(() => token.answer(free()));
    await user.click(await screen.findByText('assign-werkstatt'));
    await atPoint('Werkstatt');
    await saveHandled(() => post.answer(created()));
    expect(readRound(1)?.status[1]).toBe('saved');
    expect(address()).toBe('/erfassen?mp=9');
    expect(dialog()).not.toBeInTheDocument();
  });

  it('A selbst zugeordnet, während A speichert: A bleibt offen', async () => {
    const { user, post, token } = await saveThenScan();
    await codeHandled(() => token.answer(free()));
    await user.click(await screen.findByText('assign-allgemein'));
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    await saveHandled(() => post.answer(created()));
    expect(readRound(1)?.status[1]).toBe('saved');
    expect(address()).toBe('/erfassen?mp=1');
    expect(field()).toBeVisible();
  });

  it('zugeordnet nach gespeichertem A: Der zugeordnete Zähler bleibt offen', async () => {
    const { user, post, token } = await saveThenScan();
    post.answer(created());
    await savedA();
    await codeHandled(() => token.answer(free()));
    expect(address()).toBe('/erfassen?mp=2'); // Der Code ist gescheitert: weiter wie nach einem Fehlscan.
    await user.click(await screen.findByText('assign-allgemein'));
    await atPoint('Allgemein');
    expect(address()).toBe('/erfassen?mp=1');
  });
});

describe('Scan aus der Liste', () => {
  it('gescheitert bei laufendem Rundgang: zurück zur Liste, kein fremdes Formular', async () => {
    server.use(http.get('/api/v1/qr-tokens/:token/resolve', unknown));
    writeRound(1, startRound([1, 2, 3]));
    const { user } = openPage('/erfassen?ansicht=liste');
    await user.click(await screen.findByRole('button', { name: 'QR-Code scannen' }));
    await user.click(await screen.findByText('scan-code'));
    await waitFor(() => expect(warning()).toHaveTextContent(/keine Zuordnung gefunden/));
    expect(await screen.findByRole('searchbox')).toBeInTheDocument();
    expect(address()).toBe('/erfassen?ansicht=liste');
    await user.click(button('test-zurück'));
    expect(address()).toBe('/'); // Die Liste steht nur einmal im Verlauf.
  });

  it('ein Scan mit direkter Messstelle räumt den alten Hinweis weg', async () => {
    server.use(http.get('/api/v1/qr-tokens/:token/resolve', unknown));
    const { user } = openPage();
    await user.click(await screen.findByRole('button', { name: 'QR-Code scannen' }));
    await user.click(await screen.findByText('scan-code'));
    await waitFor(() => expect(warning()).toBeInTheDocument());
    await user.click(await screen.findByRole('button', { name: 'QR-Code scannen' }));
    await user.click(await screen.findByText('scan-messstelle'));
    await atPoint('Carport');
    expect(warning()).not.toBeInTheDocument();
  });

  it.each(['scan-code', 'scan-messstelle'])(
    '„Andere Messstelle“ führt zur selben Liste zurück (%s)',
    async (scan) => {
      server.use(http.get('/api/v1/qr-tokens/:token/resolve', () => resolved(3)));
      const { user } = openPage();
      await user.click(await screen.findByRole('button', { name: 'QR-Code scannen' }));
      await user.click(await screen.findByText(scan));
      await atPoint('Carport');
      await user.click(button('Andere Messstelle'));
      await screen.findByRole('searchbox');
      await user.click(button('test-zurück'));
      expect(address()).toBe('/');
    },
  );
});
