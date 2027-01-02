/** Für Tests von Seiten mit `/dashboard`: Breite und Antwort des Servers. */

import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';

import { dashboardResponse } from '@/features/dashboard/testFixtures';
import type { DashboardResponse } from '@/lib/types';
import { DESKTOP_QUERY } from '@/lib/useMediaQuery';
import { server } from '@/tests/server';

/** Gewählter Zeitraum, vor dem Anzeigen zu setzen. */
export function chooseRange(from: string, to: string): void {
  window.sessionStorage.setItem('app.dateRange', JSON.stringify({ from, to }));
}

export function mockDesktop(matching = DESKTOP_QUERY): void {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const mql = {
      matches: query === matching,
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
