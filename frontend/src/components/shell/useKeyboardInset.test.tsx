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
