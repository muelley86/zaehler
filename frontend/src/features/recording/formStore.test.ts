import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { todayIso } from '@/lib/format';

import {
  userGuard,
  beginSave,
  clearRecordForms,
  editForm,
  endSavesOfOthers,
  forgetReport,
  readForm,
  renewForm,
  resetRecordFormsForTests,
  showMessages,
  watchForm,
} from './formStore';
import { readDraft } from './recordDraft';
import { NO_MESSAGES } from './saveMessages';

const KEY = { userId: 1, mpId: 10 };
const AT = '2026-07-10T12:00';
const type = (raw: string) => editForm(KEY, () => ({ values: { 100: raw } }));

beforeEach(() => {
  sessionStorage.clear();
  resetRecordFormsForTests();
});
afterEach(() => vi.useRealTimers());

describe('formStore', () => {
  it('verlassen: ein laufendes Speichern bleibt, sonst kommt das Formular aus dem Entwurf', () => {
    const release = watchForm(KEY);
    type('5');
    const run = beginSave(KEY, AT);
    release();
    expect(readForm(KEY).saving).toBe(true);

    const releaseAgain = watchForm(KEY);
    run.finish({ messages: { ...NO_MESSAGES, error: 'x' } });
    expect(readForm(KEY).messages.error).toBe('x');
    releaseAgain();
    expect(readForm(KEY)).toMatchObject({ values: { 100: '5' }, messages: { error: null } });
  });

  it('ein nicht gesehenes Ergebnis erscheint genau einmal und nur am selben Tag', () => {
    type('5');
    beginSave(KEY, AT).finish({ messages: { ...NO_MESSAGES, error: 'x' } });
    const release = watchForm(KEY);
    expect(readForm(KEY)).toMatchObject({ values: { 100: '5' }, messages: { error: 'x' } });
    release();
    expect(readForm(KEY).messages.error).toBeNull();

    beginSave(KEY, AT).finish({ messages: { ...NO_MESSAGES, error: 'x' } });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * 60 * 60 * 1000 });
    expect(readForm(KEY)).toMatchObject({ values: {}, messages: { error: null } });
  });

  it('Abmelden während des Speicherns: das Ende schreibt keinen Entwurf mehr', () => {
    type('5');
    const run = beginSave(KEY, AT);
    clearRecordForms(1);
    run.finish({});
    expect(run.isCurrent()).toBe(false);
    expect(readDraft(1, 10, todayIso())).toBeNull();
    expect(readForm(KEY).values).toEqual({});
  });

  it('Benutzerwechsel beendet nur fremdes Speichern, der Entwurf bleibt entsperrt stehen', () => {
    type('5');
    const run = beginSave(KEY, AT);
    endSavesOfOthers(1);
    expect(run.isCurrent()).toBe(true);
    endSavesOfOthers(null);
    expect(run.isCurrent()).toBe(false);
    expect(readForm(KEY)).toMatchObject({ values: { 100: '5' }, saving: false });
  });

  it('Tageswechsel während des Speicherns leert das Formular nicht', () => {
    type('5');
    beginSave(KEY, AT);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * 60 * 60 * 1000 });
    renewForm(KEY);
    expect(readForm(KEY)).toMatchObject({ values: { 100: '5' }, saving: true });
  });

  it('ein gesperrter Speicher nimmt dem offenen Formular nichts', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('x', 'QuotaExceededError');
    });
    type('5');
    expect(readForm(KEY).values).toEqual({ 100: '5' });
    spy.mockRestore();
  });
});

it('forgetReport verwirft Erfolg und Foto-Hinweis, nicht den Fehler', () => {
  const key = { userId: 1, mpId: 1 };
  showMessages(key, {
    error: 'Fehler',
    success: '1 Stand gespeichert.',
    photoWarning: 'Fotos werden an die offline gespeicherten Einträge angehängt.',
  });
  forgetReport(key);
  expect(readForm(key).messages).toEqual({ error: 'Fehler', success: null, photoWarning: null });
});

it('eine neue Eingabe löscht die alte Erfolgsmeldung', () => {
  const key = { userId: 1, mpId: 1 };
  showMessages(key, { ...NO_MESSAGES, success: '1 Stand gespeichert.' });
  editForm(key, () => ({ note: 'x' }));
  expect(readForm(key).messages.success).toBeNull();
});

it('ein Löschlauf ist nach Abmelden oder Benutzerwechsel überholt', () => {
  const { isCurrent: other } = userGuard(1);
  endSavesOfOthers(1);
  expect(other()).toBe(true);
  endSavesOfOthers(2);
  expect(other()).toBe(false);

  const loggedOut = userGuard(1);
  clearRecordForms(1);
  expect(loggedOut.isCurrent()).toBe(false);

  const finished = userGuard(2);
  finished.end();
  expect(finished.isCurrent()).toBe(false);
});
