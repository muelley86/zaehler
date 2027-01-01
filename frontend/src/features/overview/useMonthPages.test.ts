import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMonthPages } from './useMonthPages';

let wide = false;
const listeners = new Set<() => void>();

/** Das Gerät wird gedreht: die Breite wechselt über 768 px. */
function turn(toWide: boolean) {
  act(() => {
    wide = toWide;
    for (const listener of listeners) listener();
  });
}

beforeEach(() => {
  wide = false;
  vi.useFakeTimers({ now: new Date('2027-01-15T12:00'), toFake: ['Date'] });
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    const mql = {
      matches: wide,
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    };
    // Teil-Mock: mehr von MediaQueryList wird nicht benutzt.
    return mql as unknown as MediaQueryList;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('useMonthPages', () => {
  it('acht Monate zurück, breit und wieder schmal: dieselben Monate', () => {
    const { result } = renderHook(() => useMonthPages());
    act(() => result.current.older());
    act(() => result.current.older());
    const phone = ['2026-02', '2026-03', '2026-04', '2026-05'];
    expect(result.current.months).toEqual(phone);

    turn(true);
    // Die zwölf Monate, in denen die gewählten liegen.
    expect(result.current.months).toHaveLength(12);
    expect(result.current.months[0]).toBe('2026-02');
    expect(result.current.isLatest).toBe(true);

    turn(false);
    expect(result.current.months).toEqual(phone);
    expect(result.current.isLatest).toBe(false);
  });

  it('breit geblättert, dann schmal: die jüngsten vier Monate des Fensters', () => {
    wide = true;
    const { result } = renderHook(() => useMonthPages());
    act(() => result.current.older());
    expect(result.current.months.at(-1)).toBe('2026-01');
    turn(false);
    expect(result.current.months).toEqual(['2025-10', '2025-11', '2025-12', '2026-01']);
  });
});
