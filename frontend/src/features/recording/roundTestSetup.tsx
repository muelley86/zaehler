/** Seite „Erfassen“ mit Adresse, Verlauf und Server für die Tests zu Auswahl und Rundgang. */

import { startTransition, useState } from 'react';
import type { ReactNode } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import {
  Route,
  Router,
  Routes,
  UNSAFE_createMemoryHistory as createMemoryHistory,
  useLocation,
  useNavigate,
} from 'react-router';

import { dashboardItem, dashboardResponse } from '@/features/dashboard/testFixtures';
import type { DashboardMeasuringPoint, MeasuringPointRead } from '@/lib/types';
import { snapshotPoint } from '@/features/overview/testSnapshot';
import { server } from '@/tests/server';

import { RecordPage } from './RecordPage';

export const OLD = '2026-10-01T10:00:00Z';
export const RECENT = '2026-12-30T10:00:00Z';

/** Messstelle mit einem Register `id * 10`. */
export const point = (
  id: number,
  name: string,
  patch: Partial<MeasuringPointRead> = {},
): MeasuringPointRead => ({
  ...snapshotPoint(id, [id * 10]),
  name,
  last_reading_at: OLD,
  ...patch,
});

/** Messstelle mit einem zweiten Register „Nacht“. */
export function withNight(mp: MeasuringPointRead): MeasuringPointRead {
  return {
    ...mp,
    physical_meters: mp.physical_meters.map((meter) => ({
      ...meter,
      registers: meter.registers.flatMap((r) => [r, { ...r, id: r.id + 1, label: 'Nacht' }]),
    })),
  };
}

/** Server mit Gedächtnis: Gespeichertes ist abgelesen, Gelöschtes wieder fällig. */
export function mockServer(initial: MeasuringPointRead[]) {
  const state = {
    points: initial,
    posted: [] as { register_id: number; value: string }[],
    lastAt: new Map(initial.map((mp) => [mp.id, mp.last_reading_at ?? null])),
    dashboardLoads: 0,
  };
  const item = (mp: MeasuringPointRead): DashboardMeasuringPoint =>
    dashboardItem({
      id: mp.id,
      name: mp.name,
      main_location_name: mp.main_location_name,
      location_name: mp.location_name,
      last_reading_at: state.lastAt.get(mp.id) ?? null,
    });
  server.use(
    http.get('/api/v1/measuring-points', () => HttpResponse.json(state.points)),
    http.get('/api/v1/measuring-points/states', () => HttpResponse.json([])),
    http.get('/api/v1/measuring-points/:id/state', () => HttpResponse.json([])),
    http.get('/api/v1/measuring-points/:id/notes', () => HttpResponse.json([])),
    http.get('/api/v1/dashboard', () => {
      state.dashboardLoads += 1;
      return HttpResponse.json(dashboardResponse({ items: state.points.map(item) }));
    }),
    http.post('/api/v1/readings', async ({ request }) => {
      const body = (await request.json()) as { register_id: number; value: string };
      state.posted.push(body);
      const mpId = body.register_id / 10;
      state.lastAt.set(mpId, new Date().toISOString());
      return HttpResponse.json({ id: mpId }, { status: 201 });
    }),
    http.delete('/api/v1/readings/:id', ({ params }) => {
      state.lastAt.set(Number(params['id']), OLD);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return state;
}

export const address = () => screen.getByTestId('adresse').textContent;

/**
 * Verlauf wie im `MemoryRouter`. Nach `hold()` ändert er sich weiter sofort, die
 * Seite sieht die neue Adresse aber erst mit `release()`: So steht das Fenster
 * offen, das React sonst nur unter Last zwischen Navigation und Rendern lässt.
 */
export function heldHistory(entry: string) {
  const history = createMemoryHistory({
    initialEntries: ['/', entry],
    initialIndex: 1,
    v5Compat: true, // Sonst meldet der Verlauf nur „Zurück“.
  });
  const current = () => ({ location: history.location, navigationType: history.action });
  let held = false;
  let show = () => {};
  function HeldRouter({ children }: { children: ReactNode }) {
    const [shown, setShown] = useState(() => {
      history.listen(() => {
        if (!held) show();
      });
      return current();
    });
    show = () => startTransition(() => setShown(current()));
    return (
      <Router navigator={history} {...shown}>
        {children}
      </Router>
    );
  }
  const hold = () => {
    held = true;
  };
  const release = () => {
    held = false;
    act(() => show());
  };
  return { HeldRouter, hold, release };
}

/** Der Verlauf beginnt mit der Übersicht, danach die Adresse. */
export function openPage(entry = '/erfassen') {
  function Probe() {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    return (
      <>
        <output data-testid="adresse">{pathname + search}</output>
        <button type="button" onClick={() => void navigate(-1)}>
          test-zurück
        </button>
        {[
          '/erfassen',
          '/erfassen?ansicht=liste',
          '/erfassen?token=K7MP3X9F',
          '/erfassen?mp=1&token=K7MP3X9F',
        ].map((to) => (
          <button key={to} type="button" onClick={() => void navigate(to)}>
            {`test ${to}`}
          </button>
        ))}
      </>
    );
  }
  const { HeldRouter, hold, release } = heldHistory(entry);
  const view = render(
    <HeldRouter>
      <Probe />
      <Routes>
        <Route path="/" element={<p>Übersichtsseite</p>} />
        <Route path="/erfassen" element={<RecordPage />} />
      </Routes>
    </HeldRouter>,
  );
  return { ...view, hold, release, user: userEvent.setup() };
}

export const atPoint = (name: string) => screen.findByRole('heading', { level: 2, name });
export const field = () => screen.getByRole('textbox', { name: /^Bezug/ });
export const button = (name: string | RegExp) => screen.getByRole('button', { name });
