/**
 * Scrollposition je Verlaufseintrag. jsdom hat kein Layout: Seitenhöhe, Position
 * und ResizeObserver steuert der Test selbst.
 */

import { act, fireEvent, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useScrollRestoration, useTabTap } from './useScrollRestoration';

const VIEWPORT = 800;
let pageHeight = 3000;
let notifyResize: () => void = () => {};
/** Der Inhalt wächst beim Nachladen; `body` behält seine feste Höhe (`height: 100%`). */
const content = { current: document.createElement('main') };

function scrollUserTo(y: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: y });
  fireEvent.scroll(window);
}

function setup(initial = '/erfassungen') {
  return renderHook(
    () => {
      useScrollRestoration(content);
      return { navigate: useNavigate(), location: useLocation(), tapTab: useTabTap() };
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <MemoryRouter initialEntries={[initial]}>{children}</MemoryRouter>
      ),
    },
  );
}

type Hook = ReturnType<typeof setup>['result'];
const go = (result: Hook, to: string | number, replace = false) =>
  act(() => {
    if (typeof to === 'number') void result.current.navigate(to);
    else void result.current.navigate(to, { replace });
  });

describe('useScrollRestoration', () => {
  const scrollTo = vi.fn();

  beforeEach(() => {
    pageHeight = 3000;
    scrollTo.mockReset();
    // Wie im Browser: höchstens bis ans Seitenende.
    scrollTo.mockImplementation((_x: number, y: number) => {
      const top = Math.min(y, Math.max(0, pageHeight - VIEWPORT));
      Object.defineProperty(window, 'scrollY', { configurable: true, value: top });
    });
    vi.stubGlobal('scrollTo', scrollTo);
    vi.stubGlobal('innerHeight', VIEWPORT);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockImplementation(() => pageHeight);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private callback: () => void) {}
        observe(target: Element) {
          if (target === content.current) notifyResize = this.callback;
        }
        disconnect() {
          notifyResize = () => {};
        }
      },
    );
    window.sessionStorage.clear();
    scrollUserTo(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('beginnt eine neue Seite oben', () => {
    const { result } = setup();
    scrollUserTo(900);
    go(result, '/mehr');
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });

  it('stellt nach Zurück die gemerkte Position wieder her', () => {
    const { result } = setup();
    scrollUserTo(900);
    go(result, '/mehr');
    go(result, -1);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 900);
  });

  it('wartet, bis die Seite hoch genug ist', () => {
    const { result } = setup();
    scrollUserTo(900);
    go(result, '/mehr');
    pageHeight = 1000;
    go(result, -1);
    expect(window.scrollY).toBeLessThan(900);

    pageHeight = 3000;
    act(() => notifyResize());
    expect(window.scrollY).toBe(900);
  });

  it('merkt sich die Zwischenstände beim Warten nicht', () => {
    const { result } = setup();
    scrollUserTo(900);
    go(result, '/mehr');
    pageHeight = 1000;
    go(result, -1);
    fireEvent.scroll(window); // Der Browser meldet die gekürzte Position.
    go(result, '/sync');
    pageHeight = 3000;
    go(result, -1);
    expect(window.scrollY).toBe(900);
  });

  it.each([
    ['Mausrad', () => fireEvent.wheel(window)],
    ['Finger', () => fireEvent.touchStart(window)],
    ['Tastatur', () => fireEvent.keyDown(window, { key: 'PageDown' })],
  ])('gibt auf, sobald der Nutzer selbst scrollt (%s)', (_name, input) => {
    const { result } = setup();
    scrollUserTo(900);
    go(result, '/mehr');
    pageHeight = 1000;
    go(result, -1);
    const wake = notifyResize;
    act(() => void input());
    scrollUserTo(50);

    pageHeight = 3000;
    act(() => wake());
    expect(window.scrollY).toBe(50);
  });

  it('gibt nach fünf Sekunden auf', () => {
    vi.useFakeTimers();
    const { result } = setup();
    scrollUserTo(900);
    go(result, '/mehr');
    pageHeight = 1000;
    go(result, -1);
    const wake = notifyResize;
    act(() => void vi.advanceTimersByTime(5000));
    scrollUserTo(0);
    pageHeight = 3000;
    act(() => wake());
    expect(window.scrollY).toBe(0);
  });

  it('springt bei geänderten Filtern nicht', () => {
    const { result } = setup();
    scrollUserTo(900);
    scrollTo.mockClear();
    go(result, '/erfassungen?art=strom', true);
    expect(scrollTo).not.toHaveBeenCalled();

    // … und merkt sich die Stelle auch für den ersetzten Eintrag.
    go(result, '/mehr');
    go(result, -1);
    expect(window.scrollY).toBe(900);
  });

  it('beginnt nach einer Umleitung auf einen anderen Pfad oben', () => {
    const { result } = setup();
    scrollUserTo(900);
    go(result, '/', true);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });

  it('behält die Stelle beim Neuladen', () => {
    const first = setup();
    scrollUserTo(900);
    act(() => void window.dispatchEvent(new Event('pagehide')));
    first.unmount();
    scrollUserTo(0);
    setup();
    expect(window.scrollY).toBe(900);
  });

  describe('Antippen des aktiven Reiters', () => {
    const click = () => ({ preventDefault: vi.fn() });

    it('scrollt nach oben statt zu navigieren', () => {
      const { result } = setup();
      scrollUserTo(900);
      const event = click();
      act(() => result.current.tapTab('/erfassungen', event));
      expect(event.preventDefault).toHaveBeenCalled();
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' });
    });

    it('navigiert normal mit Suchteil und zu anderen Seiten', () => {
      const { result } = setup('/erfassen?mp=2');
      const event = click();
      act(() => result.current.tapTab('/erfassen', event));
      act(() => result.current.tapTab('/mehr', event));
      expect(event.preventDefault).not.toHaveBeenCalled();
    });
  });
});
