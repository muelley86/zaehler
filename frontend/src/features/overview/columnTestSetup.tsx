/** Übersicht und „Erfassen“ mit Adresse, Verlauf und veränderlicher Breite, für die Spalte. */

import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { vi } from 'vitest';

import { AuthContext, type AuthState } from '@/features/auth/auth-context';
import { FilterPrefsProvider } from '@/features/prefs/FilterPrefsProvider';
import { RecordPage } from '@/features/recording/RecordPage';
import { RecordRoute } from '@/features/recording/RecordRoute';
import { heldHistory } from '@/features/recording/roundTestSetup';
import type { EntryRead, MeasuringPointRead, UserRole } from '@/lib/types';
import { server } from '@/tests/server';

import { OverviewPage } from './OverviewPage';

export const WIDE = 1280;
export const TABLET = 1024;

/** `resize` wechselt die Breite, wie beim Drehen des Geräts. */
export function mockWidth(initial: number): { resize: (width: number) => void } {
  let width = initial;
  const lists = new Set<EventTarget>();
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    const min = Number(/min-width: (\d+)px/.exec(query)?.[1] ?? Infinity);
    const list = Object.assign(new EventTarget(), {
      matches: width >= min,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
    });
    lists.add(list);
    return list;
  });
  return {
    resize: (next) => {
      width = next;
      act(() => lists.forEach((list) => list.dispatchEvent(new Event('change'))));
    },
  };
}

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

/** Messstelle, deren Register Lieferungen annimmt. */
export function withDeliveries(mp: MeasuringPointRead): MeasuringPointRead {
  return {
    ...mp,
    physical_meters: mp.physical_meters.map((meter) => ({
      ...meter,
      registers: meter.registers.map((r) => ({ ...r, accepts_deliveries: true })),
    })),
  };
}

/** Antwort, die erst `answer` gibt. */
export function heldAnswer() {
  let answer = (_: Response) => {};
  const response = new Promise<Response>((resolve) => (answer = resolve));
  return { handler: vi.fn(() => response), answer: (value: Response) => answer(value) };
}

/** Ablesung eines Registers für `GET /entries`. */
export const entry = (id: number, registerId: number, value: string, at: string): EntryRead => ({
  kind: 'reading',
  reading: {
    id,
    register_id: registerId,
    value,
    reading_at: at,
    note: null,
    created_at: at,
    created_by_user_id: 1,
    created_by_username: 'test',
    has_photo: false,
    photos: [],
  },
  delivery: null,
  previous_value: null,
});

type Answer = (mpId: number, url: URL) => Response | Promise<Response>;

export const entriesPage = (items: EntryRead[] = []) =>
  HttpResponse.json({ items, total: items.length, next_cursor: null });

/** Beantwortet `GET /entries` und sammelt die Anfragen. */
export function mockEntries(answer: Answer = () => entriesPage()): string[] {
  const seen: string[] = [];
  server.use(
    http.get('/api/v1/entries', ({ request }) => {
      const url = new URL(request.url);
      seen.push(url.search);
      return answer(Number(url.searchParams.get('measuring_point_id')), url);
    }),
  );
  return seen;
}

/** Der Verlauf beginnt mit `/`, danach die Adresse. */
export function openOverview(entryPath = '/', role: UserRole = 'admin') {
  const steps: string[] = [];
  function Probe() {
    const { pathname, search, key } = useLocation();
    const navigate = useNavigate();
    if (steps.at(-1) !== `${key} ${pathname}${search}`) steps.push(`${key} ${pathname}${search}`);
    return (
      <>
        <output data-testid="adresse">{pathname + search}</output>
        <button type="button" onClick={() => void navigate(-1)}>
          test-zurück
        </button>
        {['/?token=K7MP3X9F', '/?mp=1&token=K7MP3X9F', '/erfassen?mp=2'].map((to) => (
          <button key={to} type="button" onClick={() => void navigate(to)}>
            {`test ${to}`}
          </button>
        ))}
      </>
    );
  }
  // Teil-Mock: gelesen werden nur `me.id` und `me.role`.
  const auth = { me: { id: 1, username: 'test', role } } as unknown as AuthState;
  const { HeldRouter, hold, release } = heldHistory(entryPath);
  const view = render(
    <HeldRouter>
      <FilterPrefsProvider>
        <AuthContext.Provider value={auth}>
          <Probe />
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route
              path="/erfassen"
              element={
                <RecordRoute>
                  <RecordPage />
                </RecordRoute>
              }
            />
            <Route path="*" element={<p>andere Seite</p>} />
          </Routes>
        </AuthContext.Provider>
      </FilterPrefsProvider>
    </HeldRouter>,
  );
  return { ...view, hold, release, steps, user: userEvent.setup() };
}

/** Zeile der Monatstabelle. */
export const row = (name: string) =>
  within(screen.getByRole('table', { name: /Messstelle und Monat/ })).getByRole('link', { name });

export const column = () => screen.getByRole('complementary', { name: 'Gewählte Messstelle' });
