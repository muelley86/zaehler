/** `Zurück` in der Kopfzeile, mit echtem Browser-Verlauf von jsdom. */

import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { BrowserRouter, useLocation, useNavigate } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useGoBack } from './useGoBack';

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ me: { id: 1, username: 'admin', role: 'admin', can_billing: false } }),
}));

function setup() {
  return renderHook(
    () => ({ back: useGoBack(), navigate: useNavigate(), path: useLocation().pathname }),
    {
      wrapper: ({ children }: { children: ReactNode }) => <BrowserRouter>{children}</BrowserRouter>,
    },
  );
}

describe('useGoBack', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/admin/messstellen/7');
  });

  it('geht direkt geöffnet zur übergeordneten Seite und ersetzt den Eintrag', () => {
    const { result } = setup();
    const length = window.history.length;
    expect(result.current.back.canGoBack).toBe(true);

    act(() => result.current.back.goBack());

    expect(result.current.path).toBe('/admin/messstellen');
    expect(window.history.length).toBe(length);
  });

  it('geht einen Schritt zurück, wenn er in der App liegt', async () => {
    window.history.replaceState(null, '', '/erfassungen');
    const { result } = setup();
    act(() => void result.current.navigate('/admin/messstellen/7'));
    expect(result.current.path).toBe('/admin/messstellen/7');

    act(() => result.current.back.goBack());

    await vi.waitFor(() => expect(result.current.path).toBe('/erfassungen'));
  });

  it('bietet auf einer Hauptseite nichts an', () => {
    window.history.replaceState(null, '', '/erfassungen');
    const { result } = setup();
    expect(result.current.back.canGoBack).toBe(false);
  });
});
