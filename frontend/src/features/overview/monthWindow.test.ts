import { describe, expect, it } from 'vitest';

import { monthWindow, monthsOfRange } from './monthWindow';

const NOW = new Date('2027-01-15T12:00');

describe('monthWindow', () => {
  it('zwölf Monate bis zum laufenden', () => {
    const w = monthWindow(NOW);
    expect(w.from).toBe('2026-02-01');
    expect(w.to).toBe('2027-01-31');
    expect(w.months).toHaveLength(12);
    expect(w.months[0]).toBe('2026-02');
    expect(w.months[11]).toBe('2027-01');
  });
});

describe('monthsOfRange', () => {
  const pick = (from: string, to: string, max = 12) => monthsOfRange({ from, to }, NOW, max);

  it('zeigt die Monate des Zeitraums, auch angebrochene', () => {
    expect(pick('2026-11-15', '2027-01-10').months).toEqual(['2026-11', '2026-12', '2027-01']);
  });

  it('lädt das laufende Fenster, solange der Zeitraum darin liegt', () => {
    const { range } = pick('2026-12-01', '2027-01-31');
    expect([range.from, range.to]).toEqual(['2026-02-01', '2027-01-31']);
  });

  it('lädt sonst genau den Zeitraum', () => {
    const { range, months } = pick('2025-01-10', '2025-03-05');
    expect([range.from, range.to]).toEqual(['2025-01-01', '2025-03-31']);
    expect(months).toEqual(['2025-01', '2025-02', '2025-03']);
  });

  it('kürzt lange Zeiträume auf die letzten Monate und sagt es, lädt sie aber ganz', () => {
    const { months, isCut, range, span, loadedMonths } = pick('2020-01-10', '2024-12-31', 4);
    expect([range.from, range.to]).toEqual(['2020-01-01', '2024-12-31']);
    expect(span).toEqual({ first: '2020-01', last: '2024-12' });
    expect(loadedMonths).toEqual(months);
    expect(months).toEqual(['2024-09', '2024-10', '2024-11', '2024-12']);
    expect(isCut).toBe(true);
    expect(pick('2024-01-01', '2024-12-31').isCut).toBe(false);
  });

  it('endet im laufenden Monat, wenn der Zeitraum darüber hinausgeht', () => {
    expect(pick('2026-12-01', '2027-12-31').months).toEqual(['2026-12', '2027-01']);
  });

  it('liegt der Zeitraum ganz in der Zukunft, gilt er trotzdem', () => {
    expect(pick('2027-03-01', '2027-04-30').months).toEqual(['2027-03', '2027-04']);
  });

  it('offene Enden: bis heute, höchstens die erlaubten Monate', () => {
    const { months, isCut, range, span } = pick('', '', 4);
    expect([range.from, range.to]).toEqual(['', '2027-01-31']);
    expect(span).toEqual({ first: '', last: '2027-01' });
    expect(months).toEqual(['2026-10', '2026-11', '2026-12', '2027-01']);
    expect(isCut).toBe(true);
  });

  it('von nach bis: der Monat von „bis“', () => {
    expect(pick('2026-12-01', '2026-10-31').months).toEqual(['2026-10']);
  });
});
