import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readDraft, writeDraft } from './recordDraft';
import {
  countRound,
  markRound,
  markSaved,
  undoSaved,
  nextOpen,
  readRound,
  reconcileRound,
  retrySkipped,
  settleRound,
  startRound,
  writeRound,
} from './round';
import type { Round } from './round';

const ids = (...list: number[]) => new Set(list);
const DRAFT = { values: { 100: '5' }, time: { kind: 'now' } as const, note: '' };

/** 1 gespeichert, 2 übersprungen, 3 und 4 offen. */
const running = (): Round =>
  markRound(markRound(startRound([1, 2, 3, 4]), 1, 'saved'), 2, 'skipped');

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) });
});
afterEach(() => vi.useRealTimers());

describe('Reihenfolge', () => {
  it('nextOpen geht der Reihe nach und beginnt danach von vorn', () => {
    const round = startRound([7, 3, 5]);
    expect(nextOpen(round, null)).toBe(7);
    expect(nextOpen(round, 7)).toBe(3);
    const later = markRound(round, 5, 'saved');
    expect(nextOpen(later, 5)).toBe(7);
    expect(nextOpen(later, 99)).toBe(7); // außer der Reihe
    expect(nextOpen(markRound(markRound(later, 7, 'saved'), 3, 'skipped'), 3)).toBeNull();
  });

  it('startRound nimmt jede Messstelle einmal', () => {
    expect(startRound([2, 1, 2]).order).toEqual([2, 1]);
    expect(nextOpen(startRound([]), null)).toBeNull();
  });

  it('markRound lässt Messstellen außerhalb der Reihe unbeachtet', () => {
    expect(markRound(startRound([1]), 9, 'saved')).toEqual(startRound([1]));
  });

  it('retrySkipped öffnet nur die übersprungenen', () => {
    expect(retrySkipped(running()).status).toEqual({ 1: 'saved', 2: 'open', 3: 'open', 4: 'open' });
  });

  it('zählt je Zustand', () => {
    expect(countRound(running())).toEqual({ saved: 1, skipped: 1, open: 2 });
  });
});

describe('Abgleich', () => {
  it('reconcileRound lässt gespeicherte und übersprungene stehen und entfernt offene, die nicht mehr fällig sind', () => {
    const round = reconcileRound(running(), ids(4));
    expect(round.order).toEqual([1, 2, 4]);
    expect(round.status).toEqual({ 1: 'saved', 2: 'skipped', 4: 'open' });
  });

  it('ohne Übersicht entfällt nur, was nicht mehr ablesbar ist', () => {
    expect(settleRound(running(), ids(1, 2, 4), null).order).toEqual([1, 2, 4]);
  });

  it('nach „Rückgängig“ bleibt die Messstelle offen, bis die Übersicht das Löschen kennt', () => {
    const undone = markRound(running(), 1, 'open');
    const stale = settleRound(undone, ids(1, 2, 3, 4), ids(3, 4));
    expect(stale.status[1]).toBe('open');
    const fresh = settleRound(stale, ids(1, 2, 3, 4), ids(1, 3, 4));
    expect(fresh.status[1]).toBe('open');
    // Danach zählt wieder die Übersicht: Jemand anderes hat abgelesen.
    expect(settleRound(fresh, ids(1, 2, 3, 4), ids(3, 4)).order).toEqual([2, 3, 4]);
  });

  it('„Rückgängig“ und dann Zugriff entzogen: entfällt', () => {
    expect(settleRound(markRound(running(), 1, 'open'), ids(2, 3, 4), ids(3, 4)).order).toEqual([
      2, 3, 4,
    ]);
  });
});

describe('Ablage', () => {
  it('liegt neben den Entwürfen und lässt sie stehen', () => {
    writeDraft(1, 3, DRAFT, '2027-01-01');
    writeRound(1, running());
    writeDraft(1, 4, DRAFT, '2027-01-01');
    expect(readRound(1)).toEqual(running());
    writeRound(1, null);
    expect(readRound(1)).toBeNull();
    expect(readDraft(1, 3, '2027-01-01')).toEqual(DRAFT);
  });

  it('Rundgang eines anderen Benutzers wird nicht gelesen', () => {
    writeRound(1, running());
    expect(readRound(2)).toBeNull();
  });

  it('gilt nur am selben Tag', () => {
    writeRound(1, running());
    vi.setSystemTime(new Date(2027, 0, 2, 0, 1));
    expect(readRound(1)).toBeNull();
  });

  it.each([
    'kein JSON',
    '{"round":5}',
    '{"round":{"day":"2027-01-01","order":"1","status":{}}}',
    '{"round":{"day":"2027-01-01","order":[1,-2],"status":{"1":"open","-2":"open"}}}',
    '{"round":{"day":"2027-01-01","order":[1],"status":{}}}',
    '{"round":{"day":"2027-01-01","order":[1],"status":{"1":"fertig"}}}',
  ])('Kaputtes ergibt null: %s', (raw) => {
    sessionStorage.setItem('app.record.1', raw);
    expect(readRound(1)).toBeNull();
  });

  it('undoSaved öffnet erst, wenn jedes Erfassen zurückgenommen ist', () => {
    writeRound(1, startRound([1, 2]));
    markSaved(1, 1);
    markSaved(1, 1);
    undoSaved(1, 1);
    expect(readRound(1)?.status[1]).toBe('saved');
    undoSaved(1, 1);
    undoSaved(1, 99);
    expect(readRound(1)).toMatchObject({ status: { 1: 'open', 2: 'open' }, reopened: [1] });
  });

  it('markSaved macht auch aus einer übersprungenen eine gespeicherte', () => {
    writeRound(1, running());
    markSaved(1, 2);
    markSaved(1, 99);
    markSaved(2, 3);
    expect(readRound(1)?.status).toEqual({ 1: 'saved', 2: 'saved', 3: 'open', 4: 'open' });
  });
});
