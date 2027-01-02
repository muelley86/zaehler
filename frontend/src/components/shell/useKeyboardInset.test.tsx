/** Bildschirmtastatur: jsdom kennt keinen `visualViewport`, der Test stellt ihn nach. */

import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useKeyboardInset } from './useKeyboardInset';

const root = document.documentElement;
const inset = () => root.style.getPropertyValue('--keyboard-inset');

class FakeViewport extends EventTarget {
  height = 844;
  offsetTop = 0;
  scale = 1;
  change(next: { height?: number; offsetTop?: number; scale?: number }) {
    Object.assign(this, next);
    this.dispatchEvent(new Event('resize'));
  }
  scrollTo(offsetTop: number) {
    this.offsetTop = offsetTop;
    this.dispatchEvent(new Event('scroll'));
  }
}

describe('useKeyboardInset', () => {
  let viewport: FakeViewport;
  let field: HTMLInputElement;

  beforeEach(() => {
    viewport = new FakeViewport();
    vi.stubGlobal('visualViewport', viewport);
    vi.stubGlobal('innerHeight', 844);
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      cb();
      return 0;
    });
    field = document.createElement('input');
    document.body.append(field);
  });
  afterEach(() => {
    field.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('erkennt die Tastatur', () => {
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 500 });
    expect(root.dataset.keyboard).toBe('open');
    expect(inset()).toBe('344px');
  });

  it('rechnet den verschobenen Ausschnitt ab', () => {
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 500, offsetTop: 100 });
    expect(inset()).toBe('244px');
  });

  it('rechnet mit der vollen Höhe, wenn iOS `innerHeight` beim Aufklappen kurz zu klein meldet', () => {
    // Gemessen am iPhone 17 Pro Max, App vom Startbildschirm: 894 px, kurz 848 px.
    vi.spyOn(root, 'clientHeight', 'get').mockReturnValue(894);
    vi.stubGlobal('innerHeight', 848);
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 505, offsetTop: 77 });
    expect(inset()).toBe('312px');
  });

  it('lässt die Leiste beim Scrollen in Ruhe und setzt sie erst danach neu', () => {
    vi.useFakeTimers();
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 500 });
    vi.advanceTimersByTime(16);
    for (const offsetTop of [60, 140, 220]) {
      viewport.scrollTo(offsetTop);
      vi.advanceTimersByTime(16);
      expect(inset()).toBe('344px');
    }
    vi.advanceTimersByTime(500);
    expect(inset()).toBe('124px');
  });

  it('führt die Leiste nach, sobald das Scrollen langsam ausläuft', () => {
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 500 });
    viewport.scrollTo(200);
    expect(inset()).toBe('344px');
    viewport.scrollTo(203);
    expect(inset()).toBe('141px');
  });

  it('wartet das Nachfedern am Seitenende ab, iOS zeichnet die Leiste sonst nicht neu', () => {
    vi.useFakeTimers();
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 500 });
    vi.advanceTimersByTime(16);
    for (const offsetTop of [400, 402, 400]) {
      viewport.scrollTo(offsetTop);
      vi.advanceTimersByTime(16);
      expect(inset()).toBe('344px');
    }
    viewport.scrollTo(344);
    vi.advanceTimersByTime(500);
    expect(inset()).toBe('0px');
  });

  it('setzt auch nach Ereignispausen und `resize` mitten im Nachfedern nichts', () => {
    vi.useFakeTimers();
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 500 });
    vi.advanceTimersByTime(16);
    viewport.scrollTo(420);
    vi.advanceTimersByTime(100);
    // Ohne Ereignis weiterbewegt, gemessen am iPhone 17 Pro Max.
    viewport.offsetTop = 390;
    vi.advanceTimersByTime(100);
    expect(inset()).toBe('344px');
    viewport.change({ offsetTop: 370 });
    vi.advanceTimersByTime(16);
    expect(inset()).toBe('344px');
    viewport.scrollTo(344);
    vi.advanceTimersByTime(500);
    expect(inset()).toBe('0px');
  });

  it('rechnet das Nachfedern am Seitenanfang nicht mit', () => {
    vi.useFakeTimers();
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 500, offsetTop: -80 });
    vi.advanceTimersByTime(500);
    expect(inset()).toBe('344px');
  });

  it('erkennt die Tastatur, wenn das System die Seite verkleinert', () => {
    renderHook(() => useKeyboardInset());
    field.focus();
    vi.stubGlobal('innerHeight', 500);
    viewport.change({ height: 500 });
    expect(root.dataset.keyboard).toBe('open');
    expect(inset()).toBe('0px');

    // Nachfedern verschiebt den Ausschnitt, nicht die Leiste.
    viewport.change({ offsetTop: -70 });
    expect(inset()).toBe('0px');

    vi.stubGlobal('innerHeight', 844);
    viewport.change({ height: 844, offsetTop: 0 });
    expect(root.dataset.keyboard).toBeUndefined();
  });

  it('ignoriert die Adressleiste', () => {
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 780 });
    expect(root.dataset.keyboard).toBeUndefined();
  });

  it('ignoriert Zoom mit zwei Fingern', () => {
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 422, scale: 2 });
    expect(root.dataset.keyboard).toBeUndefined();
  });

  it.each(['checkbox', 'radio', 'button'])('ignoriert Felder ohne Tastatur (%s)', (type) => {
    field.type = type;
    renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 500 });
    expect(root.dataset.keyboard).toBeUndefined();
  });

  it('ignoriert verkleinerten Ausschnitt ohne Eingabefeld im Fokus', () => {
    renderHook(() => useKeyboardInset());
    viewport.change({ height: 500 });
    expect(root.dataset.keyboard).toBeUndefined();
  });

  it('räumt beim Schließen und beim Verlassen auf', () => {
    const { unmount } = renderHook(() => useKeyboardInset());
    field.focus();
    viewport.change({ height: 500 });
    viewport.change({ height: 844 });
    expect(root.dataset.keyboard).toBeUndefined();
    expect(inset()).toBe('');

    viewport.change({ height: 500 });
    unmount();
    expect(root.dataset.keyboard).toBeUndefined();
    expect(inset()).toBe('');
  });

  it('tut nichts ohne visualViewport', () => {
    vi.stubGlobal('visualViewport', null);
    expect(() => renderHook(() => useKeyboardInset())).not.toThrow();
  });
});
