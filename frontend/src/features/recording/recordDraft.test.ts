import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearRecordSession,
  editDraft,
  readDraft,
  withoutStored,
  writeDraft,
  type RecordDraft,
} from './recordDraft';

const KEY = 'app.record.1';
const TODAY = '2026-07-10';
const draft = (patch: Partial<RecordDraft> = {}): RecordDraft => ({
  values: { 100: '12,5' },
  time: { kind: 'now' },
  note: '',
  ...patch,
});
const stored = (): unknown => JSON.parse(sessionStorage.getItem(KEY) ?? 'null');

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('recordDraft', () => {
  it('merkt Werte, Zeitpunkt und Notiz je Messstelle und Benutzer', () => {
    const a = draft({ time: { kind: 'at', input: '2026-07-09T08:00' }, note: 'Keller' });
    const b = draft({ values: { 200: '7' }, time: { kind: 'monthEnd', month: '2026-06' } });
    writeDraft(1, 10, a, TODAY);
    writeDraft(1, 20, b, TODAY);

    expect(readDraft(1, 10, TODAY)).toEqual(a);
    expect(readDraft(1, 20, TODAY)).toEqual(b);
    expect(readDraft(2, 10, TODAY)).toBeNull();
    expect(readDraft(1, 30, TODAY)).toBeNull();
  });

  it('verwirft Eingaben von gestern', () => {
    writeDraft(1, 10, draft(), '2026-07-09');
    expect(readDraft(1, 10, TODAY)).toBeNull();

    writeDraft(1, 20, draft(), TODAY);
    expect(stored()).toMatchObject({ drafts: { 20: { day: TODAY } } });
    expect(stored()).not.toHaveProperty('drafts.10');
  });

  it.each([
    ['kein JSON', '{'],
    ['kein Objekt', '[1]'],
    ['null', 'null'],
    ['fremde Entwürfe', '{"drafts":7}'],
    [
      'Zahl statt Text',
      `{"drafts":{"10":{"day":"${TODAY}","values":{"100":5},"time":{"kind":"now"},"note":""}}}`,
    ],
    [
      'fremder Schlüssel',
      `{"drafts":{"10":{"day":"${TODAY}","values":{"x":"5"},"time":{"kind":"now"},"note":""}}}`,
    ],
    [
      'fremder Zeitpunkt',
      `{"drafts":{"10":{"day":"${TODAY}","values":{},"time":{"kind":"at"},"note":""}}}`,
    ],
    ['ohne Notiz', `{"drafts":{"10":{"day":"${TODAY}","values":{},"time":{"kind":"now"}}}}`],
  ])('unlesbarer Speicher ergibt null: %s', (_name, raw) => {
    sessionStorage.setItem(KEY, raw);
    expect(readDraft(1, 10, TODAY)).toBeNull();
    writeDraft(1, 10, draft(), TODAY);
    expect(readDraft(1, 10, TODAY)).toEqual(draft());
  });

  it('gesperrter oder voller Speicher stört nicht', () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('x', 'QuotaExceededError');
      });
    }
    expect(readDraft(1, 10, TODAY)).toBeNull();
    expect(() => writeDraft(1, 10, draft(), TODAY)).not.toThrow();
    expect(() => clearRecordSession(1)).not.toThrow();
  });

  it('leerer Entwurf wird gelöscht, unbekannte Felder bleiben stehen', () => {
    sessionStorage.setItem(KEY, '{"round":{"order":[1,2]}}');
    writeDraft(1, 10, draft(), TODAY);
    expect(stored()).toHaveProperty('round', { order: [1, 2] });

    writeDraft(1, 10, draft({ values: { 100: ' ' } }), TODAY);
    expect(stored()).toEqual({ round: { order: [1, 2] } });

    sessionStorage.clear();
    writeDraft(1, 10, draft(), TODAY);
    writeDraft(1, 10, draft({ values: {} }), TODAY);
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('vergisst nur den gespeicherten Wert, nicht einen inzwischen geänderten', () => {
    writeDraft(1, 10, draft({ values: { 100: '1', 101: '2' }, note: 'Keller' }), TODAY);
    editDraft(1, 10, TODAY, withoutStored({ registerId: 100, raw: '1' }, 'Keller'));
    editDraft(1, 10, TODAY, withoutStored({ registerId: 101, raw: '1' }, 'Keller'));
    expect(readDraft(1, 10, TODAY)).toMatchObject({ values: { 101: '2' }, note: 'Keller' });
  });

  it('mit dem letzten Wert geht auch die gesendete Notiz, eine geänderte bleibt', () => {
    writeDraft(1, 10, draft({ note: 'Keller' }), TODAY);
    editDraft(1, 10, TODAY, withoutStored({ registerId: 100, raw: '12,5' }, 'Keller'));
    expect(readDraft(1, 10, TODAY)).toBeNull();

    writeDraft(1, 10, draft({ note: 'neu' }), TODAY);
    editDraft(1, 10, TODAY, withoutStored({ registerId: 100, raw: '12,5' }, 'Keller'));
    expect(readDraft(1, 10, TODAY)).toMatchObject({ values: {}, note: 'neu' });
  });

  it('clearRecordSession löscht nur den eigenen Benutzer', () => {
    writeDraft(1, 10, draft(), TODAY);
    writeDraft(2, 10, draft(), TODAY);
    clearRecordSession(1);
    expect(readDraft(1, 10, TODAY)).toBeNull();
    expect(readDraft(2, 10, TODAY)).toEqual(draft());
  });
});
