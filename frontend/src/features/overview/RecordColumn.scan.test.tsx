/** Codes in der Spalte: dieselben Regeln wie auf der Seite „Erfassen“. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, screen, waitFor } from '@testing-library/react';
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
import type { ScannedQr } from '@/features/scanner/parseScannedUrl';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { server } from '@/tests/server';

import { WIDE, mockEntries, mockWidth, openOverview } from './columnTestSetup';
import { clearOverview } from './overviewStore';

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
      </>
    );
  },
}));
vi.mock('@/features/scanner/TokenAssignSheet', () => ({
  TokenAssignSheet: (props: { onAssigned: (mpId: number) => void }) => (
    <button onClick={() => props.onAssigned(9)}>assign-werkstatt</button>
  ),
}));

const SAVE_ON = 'Speichern und weiter';
const WAITING = 'QR-Code wird gelesen …';
const waiting = () => screen.queryByText(WAITING, { selector: 'p' });
const visibleHeading = (name: string) => screen.queryByRole('heading', { level: 2, name });

function held() {
  let answer = (_: Response) => {};
  const response = new Promise<Response>((resolve) => (answer = resolve));
  return { handler: vi.fn(() => response), answer: (value: Response) => answer(value) };
}
const resolved = (mpId: number | null, can_assign = false) =>
  HttpResponse.json({ measuring_point_id: mpId, can_assign });
const unknown = () => HttpResponse.json({ title: 'x', status: 404 }, { status: 404 });
const created = () => HttpResponse.json({ id: 1 }, { status: 201 });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  mockWidth(WIDE);
  mockServer([
    point(1, 'Allgemein'),
    point(2, 'Brunnen'),
    point(3, 'Carport'),
    point(9, 'Werkstatt', { last_reading_at: RECENT }),
  ]);
  mockEntries();
});
afterEach(() => {
  act(() => clearOverview());
  resetRecordFormsForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

/** Scannt über den Knopf der Spalte; der Code bleibt unbeantwortet. */
async function scan(page: ReturnType<typeof openOverview>, what = 'scan-code') {
  const token = held();
  server.use(http.get('/api/v1/qr-tokens/:token/resolve', token.handler));
  await page.user.click(button('QR-Code scannen'));
  await page.user.click(await screen.findByRole('button', { name: what }));
  return token;
}

/** Speichert A und scannt sofort; beide Antworten stehen aus. */
async function saveThenScan() {
  const post = held();
  server.use(http.post('/api/v1/readings', post.handler));
  const page = openOverview('/?mp=1');
  await atPoint('Allgemein');
  await page.user.type(field(), '5');
  await page.user.click(button(SAVE_ON));
  await waitFor(() => expect(post.handler).toHaveBeenCalled());
  const token = await scan(page);
  await waitFor(() => expect(token.handler).toHaveBeenCalled());
  return { ...page, post, token };
}

describe('Code in der Spalte', () => {
  it('sperrt das Formular, bis er gelesen ist', async () => {
    const page = openOverview();
    await atPoint('Allgemein');
    const token = await scan(page);
    await waitFor(() => expect(waiting()).toBeInTheDocument());
    expect(visibleHeading('Allgemein')).toBeNull();
    token.answer(resolved(9));
    await atPoint('Werkstatt');
    expect(address()).toBe('/?mp=9');
    expect(waiting()).toBeNull();
  });

  it('ein Link mit Code landet beim Zähler', async () => {
    server.use(http.get('/api/v1/qr-tokens/:token/resolve', () => resolved(9)));
    openOverview('/erfassen?token=K7MP3X9F');
    await atPoint('Werkstatt');
    expect(address()).toBe('/?mp=9');
  });

  it('scheitert er, steht der Hinweis über dem alten Zähler, bis ein anderer gewählt wird', async () => {
    const page = openOverview('/?mp=2');
    await atPoint('Brunnen');
    const token = await scan(page);
    token.answer(unknown());
    expect(await screen.findByTestId('record-param-warning')).toHaveTextContent('Ungültiger');
    await atPoint('Brunnen');
    expect(address()).toBe('/?mp=2');
    await page.user.click(screen.getByRole('link', { name: 'Carport' }));
    await atPoint('Carport');
    expect(screen.queryByTestId('record-param-warning')).toBeNull();
  });

  it('„Abbrechen“ führt zurück ins Feld', async () => {
    const page = openOverview();
    await atPoint('Allgemein');
    await scan(page);
    await page.user.click(await screen.findByRole('button', { name: 'Abbrechen' }));
    await atPoint('Allgemein');
    await waitFor(() => expect(field()).toHaveFocus());
  });

  it('ein freier Code lässt sich zuordnen', async () => {
    const page = openOverview();
    await atPoint('Allgemein');
    const token = await scan(page);
    token.answer(resolved(null, true));
    await page.user.click(await screen.findByRole('button', { name: 'assign-werkstatt' }));
    await atPoint('Werkstatt');
  });
});

describe('Code und Speichern zugleich', () => {
  it('die Antwort auf das Speichern verdrängt den Code nicht', async () => {
    const { post, token } = await saveThenScan();
    post.answer(created());
    await screen.findByTestId('undo-notice');
    expect(address()).toBe('/?mp=1&token=K7MP3X9F');
    expect(waiting()).toBeInTheDocument();
    token.answer(resolved(9));
    await atPoint('Werkstatt');
  });

  it('scheitert der Code danach, geht es zum nächsten fälligen weiter, mit Hinweis', async () => {
    const { post, token } = await saveThenScan();
    post.answer(created());
    await screen.findByTestId('undo-notice');
    token.answer(unknown());
    await atPoint('Brunnen');
    expect(screen.getByTestId('record-param-warning')).toBeInTheDocument();
  });

  it('der Code des gespeicherten Zählers hält ihn offen', async () => {
    const { post, token } = await saveThenScan();
    token.answer(resolved(1));
    await atPoint('Allgemein');
    post.answer(created());
    await screen.findByTestId('undo-notice');
    await waitFor(() => expect(button(/^Speichern/)).toBeEnabled());
    expect(address()).toBe('/?mp=1');
  });

  it('Code des Zählers nach einer Warnung, Feld geleert: „Speichern und weiter“ geht weiter', async () => {
    mockServer([withNight(point(1, 'Allgemein')), point(2, 'Brunnen')]);
    const warn = { title: 'x', status: 400, acknowledge_field: 'acknowledge_warnings' };
    const answers = [created(), HttpResponse.json(warn, { status: 400 })];
    server.use(http.post('/api/v1/readings', () => answers.shift()));
    const page = openOverview('/?mp=1');
    await atPoint('Allgemein');
    const night = () => screen.getByRole('textbox', { name: /^Nacht/ });
    await page.user.type(field(), '5');
    await page.user.type(night(), '6');
    await page.user.click(button(SAVE_ON));
    await screen.findByRole('button', { name: 'Trotzdem speichern' });
    const token = await scan(page);
    token.answer(resolved(1));
    await atPoint('Allgemein');
    await page.user.clear(night());
    await page.user.click(button(SAVE_ON));
    await atPoint('Brunnen');
  });

  it('„Rückgängig“, während der Code ansteht: danach bleibt der Zähler', async () => {
    const { user, post, token } = await saveThenScan();
    post.answer(created());
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    await screen.findByText('Rückgängig gemacht.');
    token.answer(unknown());
    await screen.findByTestId('record-param-warning');
    await atPoint('Allgemein');
    expect(address()).toBe('/?mp=1');
  });

  it('ein Code direkt nach dem Scan gilt schon, bevor die Adresse gerendert ist', async () => {
    const post = held();
    server.use(http.post('/api/v1/readings', post.handler));
    const page = openOverview('/?mp=1');
    await atPoint('Allgemein');
    await page.user.type(field(), '5');
    await page.user.click(button(SAVE_ON));
    await waitFor(() => expect(post.handler).toHaveBeenCalled());
    page.hold();
    const token = await scan(page);
    post.answer(created());
    await screen.findByTestId('undo-notice');
    page.release();
    await waitFor(() => expect(token.handler).toHaveBeenCalled());
    token.answer(resolved(9));
    await atPoint('Werkstatt');
    expect(address()).toBe('/?mp=9');
  });
});
