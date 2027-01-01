import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { todayIso } from '@/lib/format';

import {
  clearRecordForms,
  editForm,
  readForm,
  releaseForm,
  renewForm,
  resetRecordFormsForTests,
  updateForm,
} from './formStore';
import { readDraft } from './recordDraft';

const KEY = { userId: 1, mpId: 10 };
const type = (raw: string) => editForm(KEY, () => ({ values: { 100: raw } }));

beforeEach(() => {
  sessionStorage.clear();
  resetRecordFormsForTests();
});
afterEach(() => vi.useRealTimers());

describe('formStore', () => {
  it('verlassen: ein laufendes Speichern bleibt, sonst kommt das Formular aus dem Entwurf', () => {
    type('5');
    updateForm(KEY, () => ({ saving: true }));
    releaseForm(KEY);
    expect(readForm(KEY).saving).toBe(true);

    updateForm(KEY, () => ({ saving: false, messages: { ...readForm(KEY).messages, error: 'x' } }));
    releaseForm(KEY);
    expect(readForm(KEY)).toMatchObject({ values: { 100: '5' }, messages: { error: null } });
  });

  it('Abmelden während des Speicherns: das Ende schreibt keinen Entwurf mehr', () => {
    type('5');
    updateForm(KEY, () => ({ saving: true }));
    clearRecordForms(1);
    updateForm(KEY, () => ({ saving: false }));
    expect(readDraft(1, 10, todayIso())).toBeNull();
    expect(readForm(KEY).values).toEqual({});
  });

  it('Tageswechsel während des Speicherns leert das Formular nicht', () => {
    type('5');
    updateForm(KEY, () => ({ saving: true }));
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
