/**
 * Tests für das Mehrfach-Löschen auf der Erfassungs-Liste.
 *
 * Abgedeckt:
 * 1. „Auswählen" blendet Checkboxen ein; einzelnes Markieren + „Löschen"
 *    schickt POST /readings/bulk-delete mit genau der markierten ID.
 * 2. „Alle auswählen" markiert alle löschbaren Einträge und sendet alle IDs.
 * 3. Vor dem Löschen fragt ein Dialog nach; bei Ablehnung kein Request.
 *
 * Die Liste lädt serverseitig paginiert/gefiltert über GET /entries (Readings +
 * Lieferungen gemischt). Der Mock unten ist query-aware (limit/cursor/meter_type).
 *
 * Hinweis zur AbortSignal-Umgehung: Die Liste lädt mit einem AbortSignal (Cancel
 * bei Filterwechsel). Unter jsdom akzeptiert Nodes undici-`fetch` (von MSW
 * genutzt) jsdoms AbortSignal-Instanz nicht. Wir strippen das Signal daher pro
 * Test über einen `api.get`-Spy — fürs Verhalten irrelevant.
 */

import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import * as overviewStore from '@/features/overview/overviewStore';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';
import { api } from '@/lib/api';
import { formatDateTimeDe } from '@/lib/format';

import { clearReadingsListCache } from './readingsListCache';
import { ReadingsListPage } from './ReadingsListPage';

// Der gemerkte Stand gilt über Seitenwechsel, nicht über Tests hinweg.
beforeEach(clearReadingsListCache);

const { authState } = vi.hoisted(() => ({
  authState: { role: 'admin' },
}));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    me: { id: 1, username: 'admin', role: authState.role, is_active: true },
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const _MP = {
  id: 1,
  name: 'Strom Hauptzähler',
  type: 'electricity',
  location_id: null,
  location_name: null,
  main_location_id: null,
  main_location_name: null,
  contract_number: null,
  market_location: null,
  installation_location: null,
  current_owner_id: null,
  current_owner_name: null,
  current_supplier_id: null,
  current_supplier_name: null,
  is_bidirectional: false,
  has_dual_tariff: false,
  tank_capacity: null,
  transformer_factor: null,
  heating_source: null,
  physical_meters: [
    {
      id: 10,
      serial_number: 'SN-1',
      installed_at: '2024-01-01',
      removed_at: null,
      registers: [
        {
          id: 100,
          obis_code: '1.8.0',
          label: 'Bezug',
          unit: 'kWh',
          is_active: true,
          max_value: '0',
          accepts_deliveries: false,
        },
      ],
    },
  ],
};

function _reading(id: number, value: string, at: string) {
  return {
    id,
    register_id: 100,
    value,
    reading_at: at,
    note: null,
    created_at: '2025-05-01T10:00:00Z',
    created_by_user_id: 1,
    created_by_username: 'admin',
    has_photo: false,
    photos: [],
  };
}

type User = ReturnType<typeof userEvent.setup>;

/** Öffnet die Einzelheiten des ersten Eintrags. */
async function openEntry(user: User) {
  await user.click(
    (await screen.findAllByRole('button', { name: /^Strom Strom Hauptzähler/ }))[0]!,
  );
  return screen.findByRole('dialog', { name: 'Erfassung' });
}

async function startEditing(user: User) {
  await openEntry(user);
  await user.click(screen.getByRole('button', { name: 'Bearbeiten' }));
}

/** Antwortet auf die Rückfrage mit dem genannten Titel. */
async function answer(user: User, title: string | RegExp, button = 'Löschen') {
  const dialog = await screen.findByRole('dialog', { name: title });
  await user.click(within(dialog).getByRole('button', { name: button }));
}

/** Am Handy liegen die Filter in einem Dialog. */
async function filterByWater(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Filter' }));
  await user.click(screen.getByRole('button', { name: 'Zählerart' }));
  await user.click(await screen.findByRole('checkbox', { name: 'Wasser' }));
}

let bulkBody: { ids: number[] } | null;

function _mockEndpoints(initial: ReturnType<typeof _reading>[]) {
  let current = [...initial];
  bulkBody = null;
  server.use(
    http.get('/api/v1/measuring-points', () => HttpResponse.json([_MP])),
    http.get('/api/v1/entries', ({ request }) => {
      const url = new URL(request.url);
      const types = url.searchParams.getAll('meter_type');
      const limit = Number(url.searchParams.get('limit') ?? '50');
      const start = Number(url.searchParams.get('cursor') ?? '0');
      // Alle Test-Readings hängen an _MP (electricity).
      const matched = types.length > 0 && !types.includes('electricity') ? [] : current;
      const items = matched
        .slice(start, start + limit)
        .map((r) => ({ kind: 'reading', reading: r, delivery: null, previous_value: null }));
      const next_cursor = start + limit < matched.length ? String(start + limit) : null;
      return HttpResponse.json({ items, total: matched.length, next_cursor });
    }),
    http.post('/api/v1/readings/bulk-delete', async ({ request }) => {
      const body = (await request.json()) as { ids: number[] };
      bulkBody = body;
      current = current.filter((r) => !body.ids.includes(r.id));
      return HttpResponse.json({ deleted: body.ids.length, skipped: [] });
    }),
  );
}

describe('ReadingsListPage — Mehrfach-Löschen', () => {
  beforeEach(() => {
    // AbortSignal unter jsdom strippen (siehe Datei-Kommentar).
    const realGet = api.get;
    vi.spyOn(api, 'get').mockImplementation(<T,>(path: string): Promise<T> => realGet<T>(path));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function enterSelectMode(user: User) {
    const selectBtn = await screen.findByRole('button', { name: 'Auswählen' });
    await waitFor(() => expect(selectBtn).toBeEnabled());
    await user.click(selectBtn);
  }

  it('bietet den Zeitraum bei den Filtern an', async () => {
    _mockEndpoints([_reading(501, '120', '2025-05-01T12:00:00')]);
    renderWithRouter(<ReadingsListPage />);
    // Die Marke nennt den Zeitraum und führt zu den Filtern.
    await userEvent.click(await screen.findByRole('button', { name: /^\d\d\.\d\d\..*ändern$/ }));
    expect(screen.getByTestId('global-date-range')).toBeInTheDocument();
  });

  it('löscht einen einzeln markierten Datensatz per Bulk-Endpoint', async () => {
    _mockEndpoints([
      _reading(501, '120', '2025-05-01T12:00:00'),
      _reading(502, '130', '2025-05-02T12:00:00'),
    ]);
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);

    await enterSelectMode(user);
    const label501 = `Erfassung Strom Hauptzähler 1.8.0 vom ${formatDateTimeDe('2025-05-01T12:00:00')} auswählen`;
    await user.click(await screen.findByLabelText(label501));
    await user.click(screen.getByRole('button', { name: /Löschen \(1\)/ }));
    expect(bulkBody).toBeNull();
    await answer(user, '1 Eintrag löschen?');

    await waitFor(() => expect(bulkBody).toEqual({ ids: [501] }));
  });

  /** Die Zahl in der Leiste und die Übersicht kennen die Änderung sonst erst später. */
  it('Löschen frischt die Übersicht auf, ein gescheitertes nicht', async () => {
    const refreshOverview = vi.spyOn(overviewStore, 'refreshOverview').mockResolvedValue();
    _mockEndpoints([_reading(501, '120', '2025-05-01T12:00:00')]);
    server.use(
      http.post('/api/v1/readings/bulk-delete', () => HttpResponse.error(), { once: true }),
    );
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await enterSelectMode(user);
    await user.click(await screen.findByRole('button', { name: 'Alle auswählen' }));
    await user.click(screen.getByRole('button', { name: /Löschen \(1\)/ }));
    await answer(user, '1 Eintrag löschen?');
    expect(await screen.findByRole('alert')).toHaveTextContent(/nicht erreichbar/);
    expect(refreshOverview).not.toHaveBeenCalled();

    await answer(user, '1 Eintrag löschen?');
    await waitFor(() => expect(refreshOverview).toHaveBeenCalledTimes(1));
    expect(bulkBody).toEqual({ ids: [501] });
  });

  it('"Alle auswählen" sendet alle löschbaren IDs', async () => {
    _mockEndpoints([
      _reading(501, '120', '2025-05-01T12:00:00'),
      _reading(502, '130', '2025-05-02T12:00:00'),
    ]);
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);

    await enterSelectMode(user);
    await user.click(await screen.findByRole('button', { name: 'Alle auswählen' }));
    await user.click(screen.getByRole('button', { name: /Löschen \(2\)/ }));
    await answer(user, '2 Einträge löschen?');

    await waitFor(() => expect(bulkBody).not.toBeNull());
    expect(new Set(bulkBody!.ids)).toEqual(new Set([501, 502]));
  });

  it('bei Abbruch der Rückfrage wird nichts gelöscht', async () => {
    _mockEndpoints([_reading(501, '120', '2025-05-01T12:00:00')]);
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);

    await enterSelectMode(user);
    const label501 = `Erfassung Strom Hauptzähler 1.8.0 vom ${formatDateTimeDe('2025-05-01T12:00:00')} auswählen`;
    await user.click(await screen.findByLabelText(label501));
    await user.click(screen.getByRole('button', { name: /Löschen \(1\)/ }));
    await answer(user, '1 Eintrag löschen?', 'Abbrechen');

    expect(bulkBody).toBeNull();
    expect(screen.getByText('1 ausgewählt')).toBeInTheDocument();
  });

  it('filtert die Liste über das Zählerart-Dropdown', async () => {
    _mockEndpoints([_reading(501, '120', '2025-05-01T12:00:00')]);
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);

    // Die Strom-Erfassung ist initial sichtbar.
    expect(await screen.findByText('Strom Hauptzähler')).toBeInTheDocument();

    await filterByWater(user);
    // Server-Refetch mit meter_type=water → leer.
    expect(await screen.findByText('Keine Treffer.')).toBeInTheDocument();
    expect(screen.queryByText('Strom Hauptzähler')).not.toBeInTheDocument();
  });

  it('zeigt standardmäßig 50 Treffer und blättert auf alle', async () => {
    const many = Array.from({ length: 60 }, (_, i) => {
      const month = i < 28 ? '01' : i < 56 ? '02' : '03';
      const day = String((i % 28) + 1).padStart(2, '0');
      return _reading(1000 + i, String(100 + i), `2025-${month}-${day}T12:00:00`);
    });
    _mockEndpoints(many);
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);

    // Standardmäßig 50 von 60 sichtbar + Blättern-Steuerung.
    expect(await screen.findByText(/50 von 60 angezeigt/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Weitere 50 anzeigen' })).toBeInTheDocument();

    // Alle anzeigen → Blättern-Steuerung verschwindet.
    await user.click(screen.getByRole('button', { name: /Alle anzeigen \(60\)/ }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Weitere 50 anzeigen' })).toBeNull(),
    );
  });
});

describe('ReadingsListPage — Fehler beim Laden und Löschen', () => {
  it('Netzfehler beim Laden: Meldung statt „Keine Treffer.", danach erneut ladbar', async () => {
    _mockEndpoints([_reading(501, '120', '2025-05-01T12:00:00')]);
    server.use(http.get('/api/v1/entries', () => HttpResponse.error(), { once: true }));
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/nicht erreichbar/);
    expect(screen.queryByText('Keine Treffer.')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Erneut laden' }));
    expect(await screen.findByText('Strom Hauptzähler')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('war der Server ganz weg, genügt einmal „Erneut laden“', async () => {
    _mockEndpoints([_reading(501, '120', '2025-05-01T12:00:00')]);
    server.use(
      http.get('/api/v1/measuring-points', () => HttpResponse.error(), { once: true }),
      http.get('/api/v1/entries', () => HttpResponse.error(), { once: true }),
    );
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await user.click(await screen.findByRole('button', { name: 'Erneut laden' }));
    expect(await screen.findByText('Strom Hauptzähler')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Fehler beim Nachladen lässt die geladenen Einträge stehen', async () => {
    _mockEndpoints(
      Array.from({ length: 60 }, (_, i) =>
        _reading(1000 + i, '1', `2025-01-${String((i % 28) + 1).padStart(2, '0')}T12:00:00`),
      ),
    );
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    const more = await screen.findByRole('button', { name: 'Weitere 50 anzeigen' });
    server.use(http.get('/api/v1/entries', () => HttpResponse.error()));

    await user.click(more);

    expect(await screen.findByRole('alert')).toHaveTextContent(/nicht erreichbar/);
    expect(screen.getByText(/50 von 60 angezeigt/)).toBeInTheDocument();
  });

  it('Netzfehler beim Löschen wird gemeldet', async () => {
    _mockEndpoints([_reading(501, '120', '2025-05-01T12:00:00')]);
    server.use(http.delete('/api/v1/readings/:id', () => HttpResponse.error()));
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);

    await openEntry(user);
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    await answer(user, 'Erfassung löschen?');

    expect(await screen.findByRole('alert')).toHaveTextContent(/nicht erreichbar/);
  });
});

describe('ReadingsListPage — Nachladen, Filter und Bearbeiten', () => {
  let queries: URLSearchParams[];

  function _many(count: number) {
    return Array.from({ length: count }, (_, i) =>
      _reading(1000 + i, '1', `2025-01-${String((i % 28) + 1).padStart(2, '0')}T12:00:00`),
    );
  }

  /** Wie `_mockEndpoints`, hält zusätzlich die Abfragen fest und begrenzt wie der Server. */
  function _recordEntries(readings: ReturnType<typeof _reading>[]) {
    _mockEndpoints(readings);
    queries = [];
    server.use(
      http.get('/api/v1/entries', ({ request }) => {
        const q = new URL(request.url).searchParams;
        queries.push(q);
        const limit = Number(q.get('limit'));
        if (limit > 5000)
          return HttpResponse.json({ title: 'limit', status: 422 }, { status: 422 });
        const start = Number(q.get('cursor') ?? '0');
        const items = readings
          .slice(start, start + limit)
          .map((r) => ({ kind: 'reading', reading: r, delivery: null, previous_value: null }));
        const next_cursor = start + limit < readings.length ? String(start + limit) : null;
        return HttpResponse.json({ items, total: readings.length, next_cursor });
      }),
    );
  }

  afterEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it('Doppelklick auf „Weitere" lädt die nächste Seite nur einmal', async () => {
    _recordEntries(_many(160));
    renderWithRouter(<ReadingsListPage />);
    const more = await screen.findByRole('button', { name: 'Weitere 50 anzeigen' });

    fireEvent.click(more);
    fireEvent.click(more);

    expect(await screen.findByText(/100 von 160 angezeigt/)).toBeInTheDocument();
    expect(queries.map((q) => q.get('cursor'))).toEqual([null, '50']);
  });

  it('CSV-Export holt mehr als 5000 Einträge in mehreren Abfragen', async () => {
    _recordEntries(_many(5001));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderWithRouter(<ReadingsListPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'CSV (5001)' }));

    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(queries.slice(1).map((q) => [q.get('cursor'), q.get('limit')])).toEqual([
      [null, '5000'],
      ['5000', '5000'],
    ]);
  });

  it('fragt den Zeitraum in Ortszeit ab (UTC mit Z)', async () => {
    _recordEntries([]);
    window.sessionStorage.setItem(
      'app.dateRange',
      JSON.stringify({ from: '2026-06-15', to: '2026-06-15' }),
    );
    renderWithRouter(<ReadingsListPage />);
    await waitFor(() => expect(queries.length).toBeGreaterThan(0));

    const q = queries.at(-1)!;
    const from = q.get('from_at')!;
    const to = q.get('to_at')!;
    expect(from).toMatch(/Z$/);
    expect(to).toMatch(/Z$/);
    expect(new Date(from).getHours()).toBe(0);
    expect(new Date(to).getHours()).toBe(23);
  });

  it('Filterwechsel hebt die Auswahl auf', async () => {
    _recordEntries([_reading(501, '120', '2025-05-01T12:00:00')]);
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await screen.findByText('Strom Hauptzähler');
    await user.click(screen.getByRole('button', { name: 'Auswählen' }));
    await user.click(screen.getByRole('button', { name: 'Alle auswählen' }));
    expect(screen.getByText('1 ausgewählt')).toBeInTheDocument();

    await filterByWater(user);

    expect(await screen.findByText('0 ausgewählt')).toBeInTheDocument();
  });

  it('Bearbeiten der Notiz lässt den Ablesezeitpunkt samt Sekunden unberührt', async () => {
    _recordEntries([_reading(501, '120', '2025-05-31T21:59:59Z')]);
    let body: Record<string, unknown> | null = null;
    server.use(
      http.patch('/api/v1/readings/501', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await startEditing(user);
    await user.type(await screen.findByLabelText('Notiz'), 'x');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toEqual({ note: 'x', acknowledge_warnings: false });
  });

  it('Ändern frischt die Übersicht auf', async () => {
    const refreshOverview = vi.spyOn(overviewStore, 'refreshOverview').mockResolvedValue();
    _recordEntries([_reading(501, '120', '2025-05-31T12:00:00Z')]);
    server.use(http.patch('/api/v1/readings/501', () => HttpResponse.json({})));
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await startEditing(user);
    expect(refreshOverview).not.toHaveBeenCalled();
    await user.type(await screen.findByLabelText('Notiz'), 'x');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(refreshOverview).toHaveBeenCalledTimes(1));
  });

  it('bleibt beim Speichern offen, damit ein Fehler sichtbar wird', async () => {
    _recordEntries([_reading(501, '120', '2025-05-31T12:00:00Z')]);
    let answer: () => void = () => {};
    const waiting = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.patch('/api/v1/readings/501', async () => {
        await waiting;
        return HttpResponse.json({ title: 'Datenbank gesperrt', status: 503 }, { status: 503 });
      }),
    );
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await startEditing(user);
    await user.click(await screen.findByRole('button', { name: 'Speichern' }));

    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Schließen' }));
    answer();
    expect(await screen.findByText('Datenbank gesperrt')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('zweiter Speicherversuch lädt bereits übertragene Fotos nicht noch einmal hoch', async () => {
    _recordEntries([_reading(501, '120', '2025-05-31T12:00:00Z')]);
    let uploads = 0;
    server.use(
      http.patch('/api/v1/readings/501', () => HttpResponse.json({})),
      http.post('/api/v1/readings/501/photos', () => {
        uploads += 1;
        return uploads === 2
          ? HttpResponse.json({ title: 'zu groß', status: 413 }, { status: 413 })
          : HttpResponse.json({ id: uploads }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderWithRouter(<ReadingsListPage />);
    await startEditing(user);
    await user.upload(await screen.findByTestId('edit-photo-gallery-input'), [
      new File(['a'], 'a.jpg', { type: 'image/jpeg' }),
      new File(['b'], 'b.jpg', { type: 'image/jpeg' }),
    ]);
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('zu groß')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(uploads).toBe(3));
  });
});

describe('ReadingsListPage — Rolle reader', () => {
  beforeEach(() => {
    authState.role = 'reader';
    const realGet = api.get;
    vi.spyOn(api, 'get').mockImplementation(<T,>(path: string): Promise<T> => realGet<T>(path));
  });
  afterEach(() => {
    authState.role = 'admin';
    vi.restoreAllMocks();
  });

  it('bietet einem Leser weder Bearbeiten, Loeschen noch Mehrfachauswahl an', async () => {
    // id 1 ist hier der Leser selbst: ein frisches eigenes Reading waere fuer
    // einen Erfasser noch bearbeitbar, das fremde (id 2) nie.
    const own = {
      ..._reading(601, '100', '2025-05-01T12:00:00'),
      created_at: new Date().toISOString(),
    };
    const foreign = { ..._reading(602, '110', '2025-05-02T12:00:00'), created_by_user_id: 2 };
    _mockEndpoints([own, foreign]);
    renderWithRouter(<ReadingsListPage />);

    expect(await screen.findAllByText('Strom Hauptzähler')).toHaveLength(2);
    await openEntry(userEvent.setup());
    expect(screen.queryByRole('button', { name: 'Bearbeiten' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Löschen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Auswählen' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /CSV/ })).toBeInTheDocument();
  });

  it('zeigt einem Erfasser sein frisches eigenes Reading weiterhin bearbeitbar', async () => {
    authState.role = 'recorder';
    const own = {
      ..._reading(601, '100', '2025-05-01T12:00:00'),
      created_at: new Date().toISOString(),
    };
    _mockEndpoints([own]);
    renderWithRouter(<ReadingsListPage />);

    await openEntry(userEvent.setup());
    expect(screen.getByRole('button', { name: 'Bearbeiten' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Auswählen' })).toBeInTheDocument();
  });
});

describe('ReadingsListPage — Notizen fuer Leser', () => {
  const NOTE = 'Zaehler hinter dem Schrank';
  let notesRequests: number;

  beforeEach(() => {
    authState.role = 'reader';
    notesRequests = 0;
    const realGet = api.get;
    vi.spyOn(api, 'get').mockImplementation(<T,>(path: string): Promise<T> => realGet<T>(path));
    _mockEndpoints([_reading(701, '100', '2025-05-01T12:00:00')]);
    server.use(
      http.get('/api/v1/measuring-points/:id/notes', () => {
        notesRequests += 1;
        return HttpResponse.json([
          {
            id: 1,
            measuring_point_id: 1,
            text: NOTE,
            created_at: '2025-05-01T10:00:00Z',
            created_by_user_id: 2,
            created_by_username: 'erfasser',
          },
        ]);
      }),
    );
  });
  afterEach(() => {
    authState.role = 'admin';
    vi.restoreAllMocks();
  });

  it('zeigt einem Leser die Notizen der gefilterten Messstelle, ohne Bearbeiten', async () => {
    renderWithRouter(<ReadingsListPage />, { initialEntries: ['/?mp=1'] });

    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Notiz löschen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Notiz hinzufügen/ })).not.toBeInTheDocument();
  });

  it('zeigt einem Leser ohne Messstellen-Filter keine Notizen', async () => {
    renderWithRouter(<ReadingsListPage />);

    expect((await screen.findAllByText('Strom Hauptzähler')).length).toBeGreaterThan(0);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    expect(notesRequests).toBe(0);
  });

  it('zeigt einem Erfasser mit ?mp= keine Notizen in der Liste', async () => {
    authState.role = 'recorder';
    renderWithRouter(<ReadingsListPage />, { initialEntries: ['/?mp=1'] });

    expect((await screen.findAllByText('Strom Hauptzähler')).length).toBeGreaterThan(0);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    expect(notesRequests).toBe(0);
  });
});
