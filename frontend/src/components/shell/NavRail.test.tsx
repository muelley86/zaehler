/** Leiste links: Anzahl Fälliger an „Übersicht“. */

import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { dashboardItem, dashboardResponse } from '@/features/dashboard/testFixtures';
import { clearOverview } from '@/features/overview/overviewStore';
import { DESKTOP_QUERY, WIDE_QUERY } from '@/lib/useMediaQuery';
import type { DashboardMeasuringPoint } from '@/lib/types';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { NavRail } from './NavRail';

const { me } = vi.hoisted(() => ({ me: { id: 1, username: 'tester', role: 'reader' } }));
vi.mock('@/features/auth/auth-context', () => ({ useAuth: () => ({ me }) }));

function mockDesktop(queries = [DESKTOP_QUERY]): void {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const mql = {
      matches: queries.includes(query),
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
    // Der sichtbare Text bildet den Namen: Sprachsteuerung findet „Übersicht“ und „3“.
    expect(link).not.toHaveAttribute('aria-label');
    expect(link).toHaveTextContent('Übersicht, 3 fällig');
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

describe('NavRail — „Erfassen“', () => {
  afterEach(() => {
    me.role = 'reader';
  });

  it.each([
    ['darunter mit', [DESKTOP_QUERY], 1],
    ['ab 1200 px ohne', [DESKTOP_QUERY, WIDE_QUERY], 0],
  ])('%s „Erfassen“', (_, queries, count) => {
    me.role = 'recorder';
    mockDesktop(queries);
    mockDashboard([]);
    renderRail();
    expect(screen.queryAllByRole('link', { name: 'Erfassen' })).toHaveLength(count);
    expect(screen.getByRole('link', { name: 'Übersicht' })).toHaveAttribute('aria-current', 'page');
  });
});
