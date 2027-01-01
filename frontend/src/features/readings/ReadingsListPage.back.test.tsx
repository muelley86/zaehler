/** Erfassungsliste nach „Zurück“: Einträge und Filter stehen noch da. */

import { http, HttpResponse } from 'msw';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import type { NavigateFunction } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FilterPrefsProvider } from '@/features/prefs/FilterPrefsProvider';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { api } from '@/lib/api';
import { server } from '@/tests/server';

import { clearReadingsListCache } from './readingsListCache';
import { ReadingsListPage } from './ReadingsListPage';

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ me: { id: 1, username: 'admin', role: 'admin', is_active: true } }),
}));

const MP = {
  id: 1,
  name: 'Strom Hauptzähler',
  type: 'electricity',
  location_id: null,
  location_name: null,
  physical_meters: [
    {
      id: 10,
      serial_number: 'SN-1',
      installed_at: '2024-01-01',
      removed_at: null,
      registers: [{ id: 100, obis_code: '1.8.0', label: 'Bezug', unit: 'kWh', is_active: true }],
    },
  ],
};

const READINGS = Array.from({ length: 120 }, (_, i) => ({
  id: 1000 + i,
  register_id: 100,
  value: '1',
  reading_at: `2025-01-${String((i % 28) + 1).padStart(2, '0')}T12:00:00`,
  note: null,
  created_at: '2025-05-01T10:00:00Z',
  created_by_user_id: 1,
  created_by_username: 'admin',
  has_photo: false,
  photos: [],
}));

let queries: URLSearchParams[];
let navigate: NavigateFunction;
let setFrom: (v: string) => void;

function Remote() {
  const nav = useNavigate();
  const prefs = useFilterPrefs();
  useEffect(() => {
    navigate = nav;
    setFrom = prefs.setFrom;
  }, [nav, prefs]);
  return null;
}

function renderApp(initial = '/erfassungen') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <FilterPrefsProvider>
        <Remote />
        <Routes>
          <Route path="/erfassungen" element={<ReadingsListPage />} />
          <Route path="*" element={<p>Andere Seite</p>} />
        </Routes>
      </FilterPrefsProvider>
    </MemoryRouter>,
  );
}

const go = (to: string | number) =>
  act(() => void (typeof to === 'number' ? navigate(to) : navigate(to)));
const lastQuery = () => queries.at(-1);

/** Hält alle weiteren Antworten an: was jetzt zu sehen ist, kommt aus dem Speicher. */
function holdResponses() {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get('/api/v1/measuring-points', async () => {
      await gate;
      return HttpResponse.error();
    }),
    http.get('/api/v1/entries', async ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      await gate;
      return HttpResponse.error();
    }),
  );
  return () => release();
}

describe('ReadingsListPage — Zurück', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    clearReadingsListCache();
    // msw verträgt unter jsdom keine abgebrochenen Anfragen, daher ohne Signal.
    const realGet = api.getWithMeta.bind(api);
    vi.spyOn(api, 'getWithMeta').mockImplementation((path) => realGet(path));
    queries = [];
    server.use(
      http.get('/api/v1/measuring-points', () => HttpResponse.json([MP])),
      http.get('/api/v1/entries', ({ request }) => {
        const q = new URL(request.url).searchParams;
        queries.push(q);
        const limit = Number(q.get('limit'));
        const start = Number(q.get('cursor') ?? '0');
        const end = start + limit;
        return HttpResponse.json({
          items: READINGS.slice(start, end).map((reading) => ({
            kind: 'reading',
            reading,
            delivery: null,
            previous_value: null,
          })),
          total: READINGS.length,
          next_cursor: end < READINGS.length ? String(end) : null,
        });
      }),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function loadHundred() {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Weitere 50 anzeigen' }));
    await screen.findByText(/100 von 120 angezeigt/);
    return user;
  }

  it('zeigt nach Zurück sofort alle nachgeladenen Einträge', async () => {
    renderApp();
    await loadHundred();
    go('/mehr');
    const release = holdResponses();
    go(-1);
    expect(screen.getByText(/100 von 120 angezeigt/)).toBeInTheDocument();
    expect(screen.queryByText('Lade…')).not.toBeInTheDocument();
    release();
  });

  it('aktualisiert nach Zurück im Umfang der geladenen Einträge', async () => {
    renderApp();
    await loadHundred();
    go('/mehr');
    const before = queries.length;
    go(-1);
    await waitFor(() => expect(queries.length).toBe(before + 1));
    expect(lastQuery()?.get('limit')).toBe('100');
    expect(lastQuery()?.get('cursor')).toBeNull();
    // Die Suche ist 250 ms verzögert; sie darf keine zweite Anfrage auslösen.
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)));
    expect(queries.length).toBe(before + 1);
    expect(screen.getByText(/100 von 120 angezeigt/)).toBeInTheDocument();
  });

  it('stellt nach Zurück die Filter wieder her, auch ohne „Filter merken“', async () => {
    renderApp();
    const user = userEvent.setup();
    await user.type(await screen.findByPlaceholderText(/^Suchen/), 'haus');
    await waitFor(() => expect(lastQuery()?.get('search')).toBe('haus'));
    go('/mehr');
    const before = queries.length;
    go(-1);
    expect(screen.getByPlaceholderText(/^Suchen/)).toHaveValue('haus');
    await waitFor(() => expect(queries.length).toBe(before + 1));
    expect(lastQuery()?.get('search')).toBe('haus');
  });

  it('behält die Liste, wenn das Auffrischen nach Zurück scheitert', async () => {
    renderApp();
    await loadHundred();
    go('/mehr');
    server.use(http.get('/api/v1/entries', () => HttpResponse.error()));
    go(-1);
    expect(await screen.findByRole('alert')).toHaveTextContent(/nicht erreichbar/);
    expect(screen.getByText(/100 von 120 angezeigt/)).toBeInTheDocument();
  });

  it('zeigt bei zwei Listen im Verlauf jeweils den eigenen Stand', async () => {
    renderApp();
    await loadHundred();
    go('/admin/messstellen/1');
    go('/erfassungen?mp=1');
    await waitFor(() => expect(lastQuery()?.get('measuring_point_id')).toBe('1'));
    await screen.findByText(/50 von 120 angezeigt/);
    go(-1);
    const before = queries.length;
    go(-1);
    expect(screen.getByText(/100 von 120 angezeigt/)).toBeInTheDocument();
    await waitFor(() => expect(queries.length).toBe(before + 1));
    expect(lastQuery()?.get('measuring_point_id')).toBeNull();
  });

  it('lädt nach einer Filteränderung wieder nur eine Seite', async () => {
    renderApp();
    await loadHundred();
    go('/mehr');
    go(-1);
    await waitFor(() => expect(lastQuery()?.get('limit')).toBe('100'));
    await userEvent.setup().type(screen.getByPlaceholderText(/^Suchen/), 'x');
    await waitFor(() => expect(lastQuery()?.get('search')).toBe('x'));
    expect(lastQuery()?.get('limit')).toBe('50');
  });

  it('öffnet über die Navigation frisch', async () => {
    renderApp();
    const user = await loadHundred();
    await user.type(screen.getByPlaceholderText(/^Suchen/), 'haus');
    await waitFor(() => expect(lastQuery()?.get('search')).toBe('haus'));
    go('/mehr');
    const before = queries.length;
    go('/erfassungen');
    expect(await screen.findByPlaceholderText(/^Suchen/)).toHaveValue('');
    await waitFor(() => expect(queries.length).toBe(before + 1));
    expect(lastQuery()?.get('limit')).toBe('50');
    expect(lastQuery()?.get('search')).toBeNull();
  });

  it('verwirft gemerkte Einträge bei geändertem Zeitraum', async () => {
    renderApp();
    await loadHundred();
    go('/mehr');
    act(() => setFrom('2024-01-01'));
    const release = holdResponses();
    go(-1);
    expect(screen.queryByText(/100 von 120 angezeigt/)).not.toBeInTheDocument();
    await waitFor(() => expect(lastQuery()?.get('limit')).toBe('50'));
    release();
  });

  it('ein Link mit ?mp= geht vor den gemerkten Filtern', async () => {
    renderApp('/erfassungen?mp=7');
    const user = userEvent.setup();
    await user.type(await screen.findByPlaceholderText(/^Suchen/), 'haus');
    await waitFor(() => expect(lastQuery()?.get('search')).toBe('haus'));
    go('/erfassungen?mp=1');
    go('/mehr');
    go('/erfassungen?mp=1');
    await waitFor(() => expect(lastQuery()?.get('measuring_point_id')).toBe('1'));
    expect(lastQuery()?.get('search')).toBeNull();
  });
});
