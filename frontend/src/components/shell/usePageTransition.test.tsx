import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { usePageTransition } from './usePageTransition';

function setup(element: HTMLElement) {
  return renderHook(
    () => {
      usePageTransition({ current: element });
      return useNavigate();
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>,
    },
  );
}

function animatable() {
  const element = document.createElement('div');
  const animate = vi.fn();
  Object.assign(element, { animate });
  return { element, animate };
}

describe('usePageTransition', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blendet beim Seitenwechsel kurz ein, nicht beim ersten Öffnen und nicht bei Filtern', () => {
    const { element, animate } = animatable();
    const { result } = setup(element);
    expect(animate).not.toHaveBeenCalled();

    act(() => void result.current('/erfassungen'));
    expect(animate).toHaveBeenCalledTimes(1);

    act(() => void result.current('/erfassungen?mp=2'));
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('blendet nicht ein, wenn das System weniger Bewegung wünscht', () => {
    const original = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...original(query),
      matches: query.includes('reduce'),
    }));
    const { element, animate } = animatable();
    const { result } = setup(element);
    act(() => void result.current('/erfassungen'));
    expect(animate).not.toHaveBeenCalled();
  });

  it('kommt ohne Animationen im Browser aus', () => {
    const { result } = setup(document.createElement('div'));
    expect(() => act(() => void result.current('/erfassungen'))).not.toThrow();
  });
});
