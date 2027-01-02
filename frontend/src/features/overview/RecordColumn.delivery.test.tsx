/** Lieferung im Formularspeicher: Breite, Wechsel der Messstelle und laufendes Senden. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearRecordForms,
  endSavesOfOthers,
  hasUnsaved,
  resetRecordFormsForTests,
} from '@/features/recording/formStore';
import {
  RECENT,
  address,
  atPoint,
  button,
  mockServer,
  point,
} from '@/features/recording/roundTestSetup';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { server } from '@/tests/server';

import {
  TABLET,
  WIDE,
  heldAnswer,
  mockEntries,
  mockWidth,
  openOverview,
  row,
  withDeliveries,
} from './columnTestSetup';
import { clearOverview } from './overviewStore';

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

const key = { userId: 1, mpId: 2 };
const amount = () => screen.getByRole('textbox', { name: /^Menge/ });
const note = () => screen.getByRole('textbox', { name: /^Notiz \(optional\)/ });
const delivered = () =>
  HttpResponse.json({ id: 1, amount: '500', delivery_at: RECENT }, { status: 201 });

beforeEach(() => mockServer([withDeliveries(point(2, 'Brunnen')), point(3, 'Carport')]));

async function fillDelivery(path = '/?mp=2') {
  const page = openOverview(path);
  await atPoint('Brunnen');
  await page.user.click(button('Lieferung'));
  await page.user.type(amount(), '500');
  await page.user.type(note(), 'Tankwagen');
  fireEvent.change(screen.getByLabelText('Lieferdatum'), { target: { value: '2026-12-30T08:00' } });
  return page;
}
function expectDelivery() {
  expect(amount()).toHaveValue('500');
  expect(note()).toHaveValue('Tankwagen');
  expect(screen.getByLabelText('Lieferdatum')).toHaveValue('2026-12-30T08:00');
}
function holdDelivery() {
  const post = heldAnswer();
  server.use(http.post('/api/v1/registers/:id/deliveries', post.handler));
  return post;
}

describe('Angefangene Lieferung', () => {
  it('übersteht das Überschreiten von 1200 px in beide Richtungen', async () => {
    const { resize } = mockWidth(WIDE);
    await fillDelivery();
    resize(TABLET);
    await waitFor(() => expect(address()).toBe('/erfassen?mp=2'));
    await atPoint('Brunnen');
    expectDelivery();
    resize(WIDE);
    await waitFor(() => expect(address()).toBe('/?mp=2'));
    await atPoint('Brunnen');
    expectDelivery();
  });

  it('übersteht den Wechsel der Messstelle und ein Neuladen', async () => {
    mockWidth(WIDE);
    const { user, unmount } = await fillDelivery();
    await user.click(row('Carport'));
    await atPoint('Carport');
    await user.click(row('Brunnen'));
    await atPoint('Brunnen');
    expectDelivery();
    unmount();
    resetRecordFormsForTests();
    openOverview('/?mp=2');
    await atPoint('Brunnen');
    expectDelivery();
  });

  it('gilt nur am selben Tag und endet mit dem Abmelden', async () => {
    mockWidth(WIDE);
    const { unmount } = await fillDelivery();
    unmount();
    expect(hasUnsaved(key)).toBe(true);
    expect(hasUnsaved({ userId: 5, mpId: 2 })).toBe(false);
    vi.setSystemTime(new Date(2027, 0, 2, 12));
    expect(hasUnsaved(key)).toBe(false);
    vi.setSystemTime(new Date(2027, 0, 1, 12));
    expect(hasUnsaved(key)).toBe(true);
    clearRecordForms(1);
    expect(hasUnsaved(key)).toBe(false);
  });

  it('über Mitternacht wird nichts von gestern gesendet', async () => {
    mockWidth(WIDE);
    const post = holdDelivery();
    const { user } = await fillDelivery();
    vi.setSystemTime(new Date(2027, 0, 2, 12));
    await user.click(button('Lieferung speichern'));
    expect(await screen.findByText(/Ein neuer Tag hat begonnen/)).toBeInTheDocument();
    expect(amount()).toHaveValue('');
    expect(post.handler).not.toHaveBeenCalled();
  });

  it('nur umgeschaltet ist noch keine Eingabe: ein Filter wählt weiter', async () => {
    mockWidth(WIDE);
    const { user } = openOverview('/?mp=2');
    await atPoint('Brunnen');
    await user.click(button('Lieferung'));
    await user.click(button('Messstellen'));
    await user.click(await screen.findByRole('checkbox', { name: 'Carport' }));
    await user.keyboard('{Escape}');
    await atPoint('Carport');
  });
});

describe('Laufendes Senden', () => {
  async function sendDelivery() {
    const post = holdDelivery();
    const page = await fillDelivery();
    await page.user.click(button('Lieferung speichern'));
    await waitFor(() => expect(post.handler).toHaveBeenCalledTimes(1));
    return { ...page, post };
  }

  it('der Erfolg erscheint nach dem Breitenwechsel, gesendet wird einmal', async () => {
    const { resize } = mockWidth(WIDE);
    const { post } = await sendDelivery();
    resize(TABLET);
    await waitFor(() => expect(address()).toBe('/erfassen?mp=2'));
    expect(await screen.findByRole('button', { name: 'Speichere…' })).toBeDisabled();
    post.answer(delivered());
    expect(await screen.findByText(/^Lieferung gespeichert/)).toBeInTheDocument();
    expect(amount()).toHaveValue('');
    expect(hasUnsaved(key)).toBe(false);
    expect(post.handler).toHaveBeenCalledTimes(1);
  });

  it('auch der Fehler erscheint dort, mit der Eingabe', async () => {
    const { resize } = mockWidth(WIDE);
    const { post } = await sendDelivery();
    resize(TABLET);
    await waitFor(() => expect(address()).toBe('/erfassen?mp=2'));
    post.answer(HttpResponse.json({ title: 'x', detail: 'Zu früh' }, { status: 400 }));
    expect(await screen.findByText('Zu früh')).toBeInTheDocument();
    expectDelivery();
    expect(button('Lieferung speichern')).toBeEnabled();
  });

  it('ohne Verbindung nennt der Fehler den Grund', async () => {
    mockWidth(WIDE);
    const { post } = await sendDelivery();
    post.answer(HttpResponse.error());
    expect(
      await screen.findByText('Konnte Lieferung nicht erfassen. Server nicht erreichbar.'),
    ).toBeInTheDocument();
    expectDelivery();
  });

  it('eine unlesbare Menge nennt weiter den genauen Fehler', async () => {
    mockWidth(WIDE);
    const post = holdDelivery();
    const { user } = await fillDelivery();
    await user.clear(amount());
    await user.type(amount(), '5,5,5');
    await user.click(button('Lieferung speichern'));
    expect(await screen.findByText('Keine gültige Zahl: 5,5,5')).toBeInTheDocument();
    expect(post.handler).not.toHaveBeenCalled();
  });

  it('wer wechselt und zurückkommt, kann nicht noch einmal senden', async () => {
    mockWidth(WIDE);
    const { user, post } = await sendDelivery();
    await user.click(row('Carport'));
    await atPoint('Carport');
    await user.click(row('Brunnen'));
    await atPoint('Brunnen');
    expect(button('Speichere…')).toBeDisabled();
    post.answer(delivered());
    expect(await screen.findByText(/^Lieferung gespeichert/)).toBeInTheDocument();
    expect(post.handler).toHaveBeenCalledTimes(1);
  });

  it('ein Doppeltipp legt nur eine Lieferung an', async () => {
    mockWidth(WIDE);
    const post = holdDelivery();
    await fillDelivery();
    const form = button('Lieferung speichern').closest('form')!;
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await waitFor(() => expect(post.handler).toHaveBeenCalled());
    post.answer(delivered());
    await screen.findByText(/^Lieferung gespeichert/);
    expect(post.handler).toHaveBeenCalledTimes(1);
  });

  it('nach einem Neuladen mitten im Senden warnt das Formular vor dem zweiten Mal', async () => {
    mockWidth(WIDE);
    const { unmount } = await sendDelivery();
    unmount();
    act(() => endSavesOfOthers(null));
    openOverview('/?mp=2');
    await atPoint('Brunnen');
    expect(await screen.findByText(/prüfe in den Erfassungen/)).toBeInTheDocument();
    expectDelivery();
  });
});
