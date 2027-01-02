/** Die Grenze von 1200 px überschreiten: Messstelle und Eingaben ziehen mit um. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { editForm, readForm, resetRecordFormsForTests } from '@/features/recording/formStore';
import { readRound, startRound, writeRound } from '@/features/recording/round';
import {
  address,
  atPoint,
  button,
  field,
  mockServer,
  point,
} from '@/features/recording/roundTestSetup';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { server } from '@/tests/server';

import { TABLET, WIDE, column, mockEntries, mockWidth, openOverview } from './columnTestSetup';
import { clearOverview } from './overviewStore';

const key = { userId: 1, mpId: 2 };
const photo = new File(['x'], 'stand.jpg', { type: 'image/jpeg' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
  mockServer([point(1, 'Allgemein'), point(2, 'Brunnen'), point(3, 'Carport')]);
  mockEntries();
});
afterEach(() => {
  act(() => clearOverview());
  resetRecordFormsForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

const fill = () =>
  act(() =>
    editForm(key, () => ({
      values: { 20: '77' },
      note: 'Tür klemmt',
      photos: [photo],
      time: { kind: 'monthEnd', month: '2026-12' },
    })),
  );
function expectFilled() {
  expect(field()).toHaveValue('77');
  const { note, photos, time } = readForm(key);
  expect({ note, photos, time }).toEqual({
    note: 'Tür klemmt',
    photos: [photo],
    time: { kind: 'monthEnd', month: '2026-12' },
  });
}
const noColumn = () => expect(screen.queryByRole('complementary')).toBeNull();

describe('Schmaler', () => {
  it('beim Tippen: /erfassen?mp=2 mit denselben Werten, und wieder zurück', async () => {
    const { resize } = mockWidth(WIDE);
    openOverview('/?mp=2&monat=2026-12');
    await atPoint('Brunnen');
    fill();
    resize(TABLET);
    await waitFor(() => expect(address()).toBe('/erfassen?mp=2&monat=2026-12'));
    await atPoint('Brunnen');
    noColumn();
    expectFilled();
    resize(WIDE);
    await waitFor(() => expect(address()).toBe('/?mp=2&monat=2026-12'));
    await atPoint('Brunnen');
    expect(column()).toBeInTheDocument();
    expectFilled();
  });

  it('auch die Vorwahl ohne ?mp= nimmt ihre Eingabe mit', async () => {
    const { resize } = mockWidth(WIDE);
    const { user } = openOverview();
    await atPoint('Allgemein');
    await user.type(field(), '5');
    resize(TABLET);
    await waitFor(() => expect(address()).toBe('/erfassen?mp=1'));
    await atPoint('Allgemein');
    expect(field()).toHaveValue('5');
  });

  it('ohne Entwurf bleibt die Übersicht stehen', async () => {
    const { resize } = mockWidth(WIDE);
    openOverview('/?mp=2');
    await atPoint('Brunnen');
    resize(TABLET);
    expect(await screen.findByRole('button', { name: 'Rundgang starten' })).toBeInTheDocument();
    expect(address()).toBe('/?mp=2');
    noColumn();
  });

  it('direkt geöffnet mit Entwurf geht es zum Erfassen, mit „Zurück“ zur Übersicht', async () => {
    mockWidth(TABLET);
    act(() => editForm(key, () => ({ values: { 20: '77' } })));
    const { user } = openOverview('/?mp=2');
    await waitFor(() => expect(address()).toBe('/erfassen?mp=2'));
    await atPoint('Brunnen');
    await user.click(button('test-zurück'));
    await screen.findByRole('button', { name: 'Rundgang starten' });
    expect(address()).toBe('/');
  });

  it('von „Erfassen“ führt „Zurück“ auf die Übersicht, auch mit ?mp= und Entwurf', async () => {
    mockWidth(TABLET);
    const { user } = openOverview('/?mp=2');
    await screen.findByRole('button', { name: 'Rundgang starten' });
    await user.click(button('test /erfassen?mp=2'));
    await atPoint('Brunnen');
    await user.type(field(), '5');
    await user.click(button('test-zurück'));
    await screen.findByRole('button', { name: 'Rundgang starten' });
    expect(address()).toBe('/?mp=2');
  });

  it('ein laufendes Speichern läuft weiter und wird auf der Seite fertig', async () => {
    const { resize } = mockWidth(WIDE);
    let answer = (_: Response) => {};
    const held = new Promise<Response>((resolve) => (answer = resolve));
    const post = vi.fn(() => held);
    server.use(http.post('/api/v1/readings', post));
    const { user } = openOverview('/?mp=2');
    await atPoint('Brunnen');
    await user.type(field(), '5');
    await user.click(button('Speichern und weiter'));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    resize(TABLET);
    await waitFor(() => expect(address()).toBe('/erfassen?mp=2'));
    expect(await screen.findByRole('button', { name: 'Speichere…' })).toBeDisabled();
    answer(HttpResponse.json({ id: 2 }, { status: 201 }));
    await screen.findByTestId('undo-notice');
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe('Breiter', () => {
  it('ein Rundgang vom Handy bleibt bestehen, Gespeichertes gilt dort', async () => {
    const { resize } = mockWidth(TABLET);
    writeRound(1, startRound([1, 2, 3]));
    const { user } = openOverview('/erfassen?mp=2');
    await atPoint('Brunnen');
    resize(WIDE);
    await waitFor(() => expect(address()).toBe('/?mp=2'));
    await atPoint('Brunnen');
    await user.type(field(), '5');
    await user.click(button('Speichern und weiter'));
    await atPoint('Carport');
    expect(readRound(1)?.status).toEqual({ 1: 'open', 2: 'saved', 3: 'open' });
    resize(TABLET);
    expect(await screen.findByRole('button', { name: 'Rundgang fortsetzen' })).toBeInTheDocument();
  });

  it('die Umleitung ersetzt den Eintrag: „Zurück“ bleibt nicht hängen', async () => {
    mockWidth(WIDE);
    const { user, steps } = openOverview('/erfassen?mp=2&monat=2026-12');
    await atPoint('Brunnen');
    expect(address()).toBe('/?mp=2&monat=2026-12');
    await user.click(button('test-zurück'));
    await waitFor(() => expect(address()).toBe('/'));
    expect(steps.filter((step) => step.includes('/erfassen'))).toHaveLength(1);
  });
});
