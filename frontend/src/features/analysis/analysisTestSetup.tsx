/** Gemeinsames für die Tests der Auswertungen: Rolle, Breite und `/dashboard`. */

import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';

import { AuthContext, type AuthState } from '@/features/auth/auth-context';
import { dashboardResponse } from '@/features/dashboard/testFixtures';
import { api } from '@/lib/api';
import type { DashboardResponse, UserRole } from '@/lib/types';
import { DESKTOP_QUERY } from '@/lib/useMediaQuery';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { AnalysisPage } from './AnalysisPage';

export function renderAnalysis(path = '/auswertungen', role: UserRole = 'admin') {
  // Teil-Mock: gelesen werden nur `me.id` und `me.role`.
  const auth = { me: { id: 1, username: 'test', role } } as unknown as AuthState;
  return renderWithRouter(
    <AuthContext.Provider value={auth}>
      <AnalysisPage />
    </AuthContext.Provider>,
    { initialEntries: [path] },
  );
}

/** `fetch` (undici) nimmt das AbortSignal von jsdom nicht an; ohne es lädt MSW normal. */
export function stripAbortSignal(): void {
  const real = api.getWithMeta;
  vi.spyOn(api, 'getWithMeta').mockImplementation(<T,>(path: string) => real<T>(path));
}

export function mockDesktop(): void {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const mql = {
      matches: query === DESKTOP_QUERY,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    // Teil-Mock: mehr von MediaQueryList wird nicht benutzt.
    return mql as unknown as MediaQueryList;
  });
}

/** Meldet wie der Server den angefragten Zeitraum zurück; liefert die Anfragen. */
export function mockDashboard(
  body: Partial<DashboardResponse> = {},
  before: (url: URL) => Promise<void | undefined> | Response | undefined = () => undefined,
): URL[] {
  const urls: URL[] = [];
  server.use(
    http.get('/api/v1/dashboard', async ({ request }) => {
      const url = new URL(request.url);
      urls.push(url);
      const early = await before(url);
      if (early) return early;
      return HttpResponse.json({
        ...dashboardResponse(body),
        from_date: url.searchParams.get('from_at'),
        to_date: url.searchParams.get('to_at'),
      });
    }),
  );
  return urls;
}
