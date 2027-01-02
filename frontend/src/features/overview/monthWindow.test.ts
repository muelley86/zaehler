import { describe, expect, it } from 'vitest';

import { monthWindow, phonePage } from './monthWindow';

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

  it('blättert um zwölf Monate', () => {
    const w = monthWindow(NOW, -12);
    expect(w.from).toBe('2025-02-01');
    expect(w.to).toBe('2026-01-31');
  });
});

describe('phonePage', () => {
  it('Viererschritte am Handy', () => {
    expect(phonePage(0)).toEqual({ endOffset: 0, start: 8, end: 12 });
    expect(phonePage(1)).toEqual({ endOffset: 0, start: 4, end: 8 });
    expect(phonePage(2)).toEqual({ endOffset: 0, start: 0, end: 4 });
    expect(phonePage(3)).toEqual({ endOffset: -12, start: 8, end: 12 });
  });
});
