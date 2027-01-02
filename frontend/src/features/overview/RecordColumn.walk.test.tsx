/** Weitergehen in der Spalte, wenn sich Speichern, Auswahl und Übersicht überschneiden. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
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
  withNight,
} from '@/features/recording/roundTestSetup';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { server } from '@/tests/server';

import {
  PHONE,
  TABLET,
  WIDE,
  column,
  heldAnswer,
  mockEntries,
  mockWidth,
  openOverview,
  row,
} from './columnTestSetup';
import * as cells from './MonthTableCells';
import { clearOverview, refreshOverview } from './overviewStore';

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

const SAVE_ON = 'Speichern und weiter';
const created = () => HttpResponse.json({ id: 1 }, { status: 201 });
const warning = () =>
  HttpResponse.json(
    { title: 'Warnung', detail: 'Kleiner', status: 400, acknowledge_field: 'acknowledge_warnings' },
    { status: 400 },
  );
const holdDashboard = () =>
  server.use(http.get('/api/v1/dashboard', () => new Promise<Response>(() => {})));

async function filterPoint(user: UserEvent, option: string): Promise<void> {
  await user.click(button('Messstellen'));
  await user.click(await screen.findByRole('checkbox', { name: option }));
  await user.keyboard('{Escape}');
}
async function save(user: UserEvent, label: string): Promise<void> {
  await user.type(field(), '5');
  await user.click(button(label));
}

describe('Antwort nach dem Wechsel', () => {
  /** Brunnen speichert noch, Carport ist schon gewählt. */
  async function leaveWhileSaving() {
    const post = heldAnswer();
    server.use(http.post('/api/v1/readings', post.handler, { once: true }));
    const page = openOverview('/?mp=2');
    await atPoint('Brunnen');
    holdDashboard();
    await save(page.user, SAVE_ON);
    await waitFor(() => expect(post.handler).toHaveBeenCalled());
    await page.user.click(row('Carport'));
    await atPoint('Carport');
    return { ...page, post };
  }

  it('der gespeicherte Zähler kommt nicht wieder, solange die Übersicht noch lädt', async () => {
    mockWidth(WIDE);
    mockServer([point(2, 'Brunnen'), point(3, 'Carport')]);
    const { user, post } = await leaveWhileSaving();
    expect(button(SAVE_ON)).toBeInTheDocument();
    post.answer(created());
    // Brunnen ist gesichert: Carport ist der letzte.
    expect(await screen.findByRole('button', { name: 'Speichern' })).toBeInTheDocument();
    await save(user, 'Speichern');
    expect(await within(column()).findByText('Alles abgelesen')).toBeInTheDocument();
    expect(address()).toBe('/?mp=3');
  });

  it('auch nicht als Vorwahl, wenn das Fenster danach erst breit wird', async () => {
    const { resize } = mockWidth(TABLET);
    mockServer([point(2, 'Brunnen'), point(3, 'Carport')]);
    const { user } = openOverview('/erfassen?mp=2');
    await atPoint('Brunnen');
    holdDashboard();
    await save(user, 'Speichern');
    await screen.findByTestId('undo-notice');
    await user.click(button('test-zurück'));
    await screen.findByRole('button', { name: 'Rundgang starten' });
    resize(WIDE);
    await atPoint('Carport');
  });

  it('nach „Rückgängig“ ist er wieder an der Reihe', async () => {
    mockWidth(WIDE);
    mockServer([point(2, 'Brunnen'), point(3, 'Carport')]);
    const { user } = openOverview('/?mp=2');
    await atPoint('Brunnen');
    holdDashboard();
    await save(user, SAVE_ON);
    await atPoint('Carport');
    expect(button('Speichern')).toBeInTheDocument();
    await user.click(button('Rückgängig'));
    await screen.findByText('Rückgängig gemacht.');
    await save(user, SAVE_ON);
    await atPoint('Brunnen');
  });
});

describe('Halb gespeichert', () => {
  /** Bei Brunnen ist ein Register gesichert, am zweiten steht eine Warnung. */
  async function halfSave(entryPath: string) {
    const state = mockServer([withNight(point(2, 'Brunnen')), point(3, 'Carport')]);
    const answers = [created, warning];
    server.use(
      http.post('/api/v1/readings', () => {
        const next = answers.shift();
        if (!next) return undefined;
        state.lastAt.set(2, new Date().toISOString());
        return next();
      }),
    );
    const page = openOverview(entryPath);
    await atPoint('Brunnen');
    await page.user.type(field(), '5');
    await page.user.type(screen.getByRole('textbox', { name: /^Nacht/ }), '6');
    await page.user.click(button(/^Speichern/));
    await screen.findByRole('button', { name: 'Trotzdem speichern' });
    return page;
  }

  it('wird beim Weitergehen nicht übergangen; „Alles abgelesen“ erst danach', async () => {
    mockWidth(WIDE);
    const { user } = await halfSave('/?mp=2');
    expect(screen.getByRole('region', { name: '2 Zähler sind fällig' })).toBeInTheDocument();
    await user.click(row('Carport'));
    await atPoint('Carport');
    await save(user, SAVE_ON);
    await atPoint('Brunnen');
    expect(screen.getByRole('textbox', { name: /^Nacht/ })).toHaveValue('6');
    expect(await screen.findByRole('region', { name: '1 Zähler ist fällig' })).toBeInTheDocument();
    expect(screen.queryByText('Alles abgelesen')).toBeNull();
    await user.click(button('Trotzdem speichern'));
    expect(await within(column()).findByText('Alles abgelesen')).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Alles abgelesen' })).toBeInTheDocument();
  });

  it('unter 1200 px zählt ihn der Kopf ebenso, und der Rundgang nimmt ihn auf', async () => {
    mockWidth(TABLET);
    const { user } = await halfSave('/erfassen?mp=2');
    await user.click(button('test-zurück'));
    expect(await screen.findByRole('region', { name: '2 Zähler sind fällig' })).toBeInTheDocument();
    await user.click(button('Rundgang starten'));
    await atPoint('Brunnen');
  });

  /** Die Übersicht kennt den gesicherten Stand: Fällig ist Brunnen nur noch wegen des Rests. */
  const overviewKnows = () => act(() => refreshOverview());

  it('heißt auch in seiner Zeile der Tabelle „Fällig“, bis der Rest gesichert ist', async () => {
    mockWidth(WIDE);
    const { user } = await halfSave('/?mp=2');
    await overviewKnows();
    expect(row('Brunnen').closest('tr')).toHaveTextContent('Fällig');
    await user.click(button('Trotzdem speichern'));
    await atPoint('Carport');
    await waitFor(() => expect(row('Brunnen').closest('tr')).not.toHaveTextContent('Fällig'));
  });

  it('heißt auch in der Liste am Handy „Fällig“', async () => {
    mockWidth(PHONE);
    const { user } = await halfSave('/erfassen?mp=2');
    await user.click(button('test-zurück'));
    await overviewKnows();
    expect(screen.getByRole('region', { name: '2 Zähler sind fällig' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Brunnen/ })).toHaveTextContent('Fällig');
  });

  it('steht auch in der Auswahl unter „Fällig“', async () => {
    mockWidth(PHONE);
    const { user } = await halfSave('/erfassen?mp=2');
    await user.click(button('Andere Messstelle'));
    await overviewKnows();
    const due = await screen.findByRole('region', { name: 'Fällig (2)' });
    expect(within(due).getByRole('link', { name: /Brunnen.*Fällig/ })).toBeInTheDocument();
  });

  it('ein nicht fälliger bleibt auch mit zwei Durchgängen gewählt', async () => {
    mockWidth(WIDE);
    mockServer([
      withNight(point(1, 'Allgemein', { last_reading_at: RECENT })),
      point(3, 'Carport'),
    ]);
    const answers = [created, warning, created];
    server.use(http.post('/api/v1/readings', () => answers.shift()?.()));
    const { user } = openOverview('/?mp=1');
    await atPoint('Allgemein');
    await user.type(field(), '5');
    await user.type(screen.getByRole('textbox', { name: /^Nacht/ }), '6');
    await user.click(button('Speichern'));
    await user.click(await screen.findByRole('button', { name: 'Trotzdem speichern' }));
    await screen.findByTestId('undo-notice');
    expect(address()).toBe('/?mp=1');
    await atPoint('Allgemein');
  });
});

it('Filter während des Speicherns: erst bleibt der Zähler, danach geht es in der Auswahl weiter', async () => {
  mockWidth(WIDE);
  mockServer([point(2, 'Brunnen'), point(3, 'Carport'), point(4, 'Dach')]);
  const post = heldAnswer();
  server.use(http.post('/api/v1/readings', post.handler, { once: true }));
  const { user } = openOverview('/?mp=2');
  await atPoint('Brunnen');
  await save(user, SAVE_ON);
  await waitFor(() => expect(post.handler).toHaveBeenCalled());
  await filterPoint(user, 'Dach');
  expect(screen.getByText(/nicht in der gefilterten Auswahl/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'Brunnen' })).toBeInTheDocument();
  post.answer(created());
  await atPoint('Dach');
  expect(address()).toBe('/?mp=4');
});

it('ein Klick auf die schon gewählte Zeile zeichnet die Tabelle nicht neu', async () => {
  mockWidth(WIDE);
  mockServer([point(2, 'Brunnen'), point(3, 'Carport')]);
  const { user } = openOverview('/?mp=2');
  await atPoint('Brunnen');
  await screen.findByText('Noch keine Ablesung.');
  const drawn = vi.spyOn(cells, 'GapBand');
  await user.click(row('Brunnen'));
  await user.type(field(), '12');
  expect(drawn).not.toHaveBeenCalled();
});
