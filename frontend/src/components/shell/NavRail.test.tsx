/** Leiste links: Anzahl Fälliger an „Übersicht“. */

import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { dashboardItem, dashboardResponse } from '@/features/dashboard/testFixtures';
import { clearOverview } from '@/features/overview/overviewStore';
import { DESKTOP_QUERY } from '@/lib/useMediaQuery';
import type { DashboardMeasuringPoint } from '@/lib/types';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { NavRail } from './NavRail';

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ me: { id: 1, username: 'tester', role: 'reader' } }),
}));

function mockDesktop(): void {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const mql = {
      matches: query === DESKTOP_QUERY,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    // Teil-Mock: `useMediaQuery` nutzt nur diese Felder.
    return mql as unknown as MediaQueryList;
  });
}

function mockDashboard(items: DashboardMeasuringPoint[]): { calls: number } {
  const seen = { calls: 0 };
  server.use(
    http.get('/api/v1/dashboard', () => {
      seen.calls += 1;
      return HttpResponse.json(dashboardResponse({ items }));
    }),
  );
  return seen;
}

const renderRail = () =>
  renderWithRouter(
    <NavRail
      onSearch={() => {}}
      onLogout={() => {}}
      isOnline
      pendingCount={0}
      pendingBadge="bg-warning-fill"
    />,
  );

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));

afterEach(() => {
  act(() => clearOverview());
  vi.restoreAllMocks();
});

describe('NavRail — Anzahl Fälliger', () => {
  it('zeigt die Anzahl an „Übersicht“ als gelbe Marke', async () => {
    mockDesktop();
    mockDashboard([1, 2, 3].map((id) => dashboardItem({ id })));
    renderRail();
    const link = await screen.findByRole('link', { name: 'Übersicht, 3 fällig' });
    expect(link).toHaveAttribute('href', '/');
    expect(screen.getByText('3')).toHaveClass('num', 'bg-action', 'text-on-action');
  });

  it('zeigt bei null keine Marke', async () => {
    mockDesktop();
    const seen = mockDashboard([
      dashboardItem({ id: 1, last_reading_at: new Date().toISOString() }),
    ]);
    renderRail();
    await waitFor(() => expect(seen.calls).toBe(1));
    await settle();
    expect(screen.getByRole('link', { name: 'Übersicht' })).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('unter 768 px fragt die Leiste nichts ab', async () => {
    const seen = mockDashboard([dashboardItem()]);
    renderRail();
    await settle();
    expect(seen.calls).toBe(0);
  });
});
