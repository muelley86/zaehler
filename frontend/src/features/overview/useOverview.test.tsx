/** Gemeinsame Übersichtsdaten: Zwischenspeicher, Offline-Rückfall und Warteschlange. */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext, type AuthState } from '@/features/auth/auth-context';
import { dashboardItem, dashboardResponse } from '@/features/dashboard/testFixtures';
import { getOfflineDb, resetOfflineDbForTests } from '@/lib/offline/db';
import { discardItem, enqueueGroup, listItems, updateItem } from '@/lib/offline/outbox';
import { SYNCED_EVENT, runSync } from '@/lib/offline/syncEngine';
import type { DashboardMeasuringPoint, UserRole } from '@/lib/types';
import { api } from '@/lib/api';
import { FROM_CACHE_HEADER } from '@/lib/offline/apiCache';
import { server } from '@/tests/server';

import { monthWindow } from './monthWindow';
import { clearOverview, refreshOverview } from './overviewStore';
import { snapshot, snapshotPoint } from './testSnapshot';
import { useDueCount, useOverview } from './useOverview';

const NOW = new Date(2027, 0, 1, 12);
const WINDOW = monthWindow(NOW);
const OLDER = monthWindow(new Date('2026-01-15T12:00'));
const PENDING_AT = '2026-12-31T10:00:00Z';

function as(userId: number, role: UserRole = 'recorder') {
  // Teil-Mock: der Hook liest vom Auth-Kontext nur `me.id` und `me.role`.
  const auth = { me: { id: userId, username: 'test', role } } as unknown as AuthState;
  return function Wrapper({ children }: { children: ReactNode }) {
    return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
  };
}

/** Zählt die Anfragen; `items` darf sich zwischen den Anfragen ändern. */
function mockDashboard(items: () => DashboardMeasuringPoint[] = () => [dashboardItem({ id: 3 })]) {
  const urls: URL[] = [];
  server.use(
    http.get('/api/v1/dashboard', ({ request }) => {
      urls.push(new URL(request.url));
      return HttpResponse.json(dashboardResponse({ items: items() }));
    }),
  );
  return urls;
}

function mockNetworkDown(): void {
  server.use(http.get('/api/v1/dashboard', () => HttpResponse.error()));
}

/** Antwort, wie sie der Service Worker aus seinem Cache liefert. */
function mockCached(items: DashboardMeasuringPoint[]): void {
  server.use(
    http.get('/api/v1/dashboard', () =>
      HttpResponse.json(dashboardResponse({ items }), {
        headers: { [FROM_CACHE_HEADER]: '1' },
      }),
    ),
  );
}

const putSnapshot = async () => {
  const db = await getOfflineDb();
  await db.put('master-data', snapshot([snapshotPoint(3, [31]), snapshotPoint(4, [41])]));
};

const enqueue = (registerId = 31, readingAt = PENDING_AT) =>
  enqueueGroup({
    userId: 1,
    readings: [
      {
        registerId,
        mpName: 'Messstelle',
        registerLabel: 'Bezug',
        registerUnit: 'kWh',
        obisCode: '1.8.0',
        value: '10',
        readingAt,
        note: null,
      },
    ],
    photos: [],
  });

/** Blockiert eine Antwort, bis `release` gerufen wird. */
function gate() {
  let release: () => void = () => {};
  const opened = new Promise<void>((resolve) => (release = resolve));
  return { opened, release: () => release() };
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));

function mockPost(): void {
  server.use(http.post('/api/v1/readings', () => HttpResponse.json({ id: 99 }, { status: 201 })));
}

const renderOverview = (range = WINDOW) =>
  renderHook((w) => useOverview(w), { wrapper: as(1), initialProps: range });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
});

afterEach(() => {
  act(() => clearOverview());
  vi.restoreAllMocks();
});

describe('useOverview', () => {
  it('zwei Nutzer desselben Fensters lösen eine Anfrage aus', async () => {
    const urls = mockDashboard();
    const { result } = renderHook(() => [useOverview(WINDOW), useOverview(WINDOW)] as const, {
      wrapper: as(1),
    });
    await waitFor(() => expect(result.current[1].items).toHaveLength(1));
    expect(result.current[0].items).toBe(result.current[1].items);
    expect(urls).toHaveLength(1);
  });

  it('fragt granularity=month mit from_at und to_at des Fensters ab', async () => {
    const urls = mockDashboard();
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    expect(Object.fromEntries(urls[0]!.searchParams)).toEqual({
      granularity: 'month',
      from_at: WINDOW.from,
      to_at: WINDOW.to,
    });
    expect(result.current).toMatchObject({
      snapshotOnly: false,
      fromCache: false,
      error: null,
      partial: false,
      virtualItems: [],
    });
  });

  it('lädt beim Einhängen erst wieder, wenn der Stand älter als 30 s ist', async () => {
    const urls = mockDashboard();
    let clock = NOW.getTime();
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const first = renderOverview();
    await waitFor(() => expect(first.result.current.items).not.toBeNull());
    first.unmount();

    clock += 20_000;
    const second = renderOverview();
    expect(second.result.current.refreshing).toBe(false);
    second.unmount();

    clock += 20_000;
    const third = renderOverview();
    await waitFor(() => expect(urls).toHaveLength(2));
    await waitFor(() => expect(third.result.current.refreshing).toBe(false));
  });

  it('zeigt beim Blättern den gemerkten Stand sofort und lädt nach', async () => {
    const urls = mockDashboard();
    let clock = NOW.getTime();
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const { result, rerender } = renderOverview();
    await waitFor(() => expect(result.current.items).not.toBeNull());
    rerender(OLDER);
    expect(result.current.items).toBeNull();
    await waitFor(() => expect(result.current.items).not.toBeNull());

    clock += 60_000;
    rerender(WINDOW);
    expect(result.current.items).toHaveLength(1);
    expect(result.current.refreshing).toBe(true);
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    expect(urls).toHaveLength(3);
  });

  it('refreshOverview lädt neu, ohne die alten Zahlen wegzunehmen', async () => {
    let name = 'alt';
    mockDashboard(() => [dashboardItem({ id: 3, name })]);
    const seen: (number | null)[] = [];
    const { result } = renderHook(
      () => {
        const overview = useOverview(WINDOW);
        seen.push(overview.items?.length ?? null);
        return overview;
      },
      { wrapper: as(1) },
    );
    await waitFor(() => expect(result.current.items).not.toBeNull());
    seen.length = 0;
    name = 'neu';
    await act(() => refreshOverview());
    expect(result.current.items![0]!.name).toBe('neu');
    expect(seen).not.toContain(null);
  });

  it('behält bei einem Fehler die alten Zahlen und meldet ihn, ohne abzulehnen', async () => {
    mockDashboard();
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.items).not.toBeNull());
    server.use(
      http.get('/api/v1/dashboard', () =>
        HttpResponse.json(
          { title: 'Fehler', status: 500, detail: 'Datenbank kaputt' },
          { status: 500 },
        ),
      ),
    );
    await act(() => expect(refreshOverview()).resolves.toBeUndefined());
    expect(result.current.items).toHaveLength(1);
    expect(result.current.error).toBe('Datenbank kaputt');
    expect(result.current.refreshing).toBe(false);
  });

  it('lädt nach SYNCED_EVENT neu', async () => {
    const urls = mockDashboard();
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.items).not.toBeNull());
    act(() => {
      window.dispatchEvent(new CustomEvent(SYNCED_EVENT));
    });
    await waitFor(() => expect(urls).toHaveLength(2));
    await waitFor(() => expect(result.current.refreshing).toBe(false));
  });

  it('offline ohne Zwischenspeicher: Stammdaten-Abbild, snapshotOnly true', async () => {
    mockNetworkDown();
    await putSnapshot();
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.snapshotOnly).toBe(true));
    expect(result.current.items!.map((i) => i.id)).toEqual([3, 4]);
    expect(result.current).toMatchObject({
      fromCache: true,
      servedAt: new Date('2026-12-30T08:00:00Z'),
      error: null,
      partial: true,
    });
  });

  it.each([
    ['admin', false],
    ['reader', false],
    ['recorder', true],
  ] as const)('offline aus dem Abbild: partial für %s ist %s', async (role, partial) => {
    mockNetworkDown();
    await putSnapshot();
    const { result } = renderHook(() => useOverview(WINDOW), { wrapper: as(1, role) });
    await waitFor(() => expect(result.current.snapshotOnly).toBe(true));
    expect(result.current.partial).toBe(partial);
  });

  it('lädt eine Antwort aus dem Zwischenspeicher beim nächsten Einhängen sofort nach', async () => {
    mockCached([dashboardItem({ id: 3 })]);
    const first = renderOverview();
    await waitFor(() => expect(first.result.current.fromCache).toBe(true));
    first.unmount();

    const urls = mockDashboard();
    const second = renderOverview();
    await waitFor(() => expect(second.result.current.fromCache).toBe(false));
    expect(urls).toHaveLength(1);
  });

  it('Netzfehler ohne Abbild: die Messstellen kommen aus der Liste, die Meldung bleibt', async () => {
    mockNetworkDown();
    server.use(
      http.get('/api/v1/measuring-points', () => HttpResponse.json([snapshotPoint(3, [31])])),
    );
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.items?.map(({ id }) => id)).toEqual([3]));
    expect(result.current).toMatchObject({ pointsOnly: true, snapshotOnly: false });
    expect(result.current.error).toContain('Server nicht erreichbar');
  });

  it('offline mit Abbild fragt nicht nach der Liste', async () => {
    mockNetworkDown();
    await putSnapshot();
    const points = vi.fn(() => HttpResponse.json([]));
    server.use(http.get('/api/v1/measuring-points', points));
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.snapshotOnly).toBe(true));
    expect(points).not.toHaveBeenCalled();
  });

  it('offline ohne Abbild: Fehlermeldung, retry versucht es erneut', async () => {
    mockNetworkDown();
    server.use(http.get('/api/v1/measuring-points', () => HttpResponse.error()));
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.error).toContain('Server nicht erreichbar'));
    expect(result.current.items).toBeNull();

    const urls = mockDashboard();
    act(() => result.current.retry());
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(urls).toHaveLength(1);
  });

  it('offener Offline-Stand setzt pending_reading_at seiner Messstelle', async () => {
    await putSnapshot();
    await enqueue();
    mockDashboard(() => [dashboardItem({ id: 3 }), dashboardItem({ id: 4 })]);
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.items?.[0]?.pending_reading_at).toBe(PENDING_AT));
    expect(result.current.items![1]!.pending_reading_at).toBeNull();
  });

  it('lässt die Messstelle ohne Abbild unverändert', async () => {
    await enqueue();
    mockDashboard();
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    await act(() => refreshOverview());
    expect(result.current.items![0]!.pending_reading_at).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('abgelehnter Offline-Stand zählt nicht als abgelesen', async () => {
    await putSnapshot();
    await enqueue();
    await updateItem((await listItems(1))[0]!.id, { status: 'error' });
    mockDashboard();
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    await act(() => refreshOverview());
    expect(result.current.items![0]!.pending_reading_at).toBeNull();
  });

  it('macht einen zurückgenommenen Eintrag auch ohne Netz wieder fällig', async () => {
    await putSnapshot();
    await enqueue();
    mockDashboard();
    const { result } = renderOverview();
    await waitFor(() => expect(result.current.items?.[0]?.pending_reading_at).toBe(PENDING_AT));

    mockNetworkDown();
    await discardItem((await listItems(1))[0]!.id);
    await act(() => refreshOverview());
    expect(result.current.items![0]!.pending_reading_at).toBeNull();
  });

  it('clearOverview verwirft auch die Antwort einer laufenden Anfrage', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    server.use(
      http.get('/api/v1/dashboard', async () => {
        calls += 1;
        await gate;
        return HttpResponse.json(dashboardResponse({ items: [dashboardItem({ id: 3 })] }));
      }),
    );
    const { result } = renderOverview();
    await waitFor(() => expect(calls).toBe(1));
    act(() => clearOverview());
    release();
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(result.current.items).toBeNull();
  });

  it('verwirft den Stand des Vorgängers, wenn ein anderer Benutzer angemeldet ist', async () => {
    mockDashboard();
    const first = renderOverview();
    await waitFor(() => expect(first.result.current.items).not.toBeNull());
    first.unmount();

    const urls = mockDashboard(() => []);
    const second = renderHook(() => useOverview(WINDOW), { wrapper: as(2) });
    await waitFor(() => expect(second.result.current.items).toEqual([]));
    expect(urls).toHaveLength(1);
  });

  it('behält höchstens drei Fenster', async () => {
    const urls = mockDashboard();
    const { result, rerender } = renderOverview();
    for (const year of [2027, 2026, 2025, 2024]) {
      rerender(monthWindow(new Date(year, 0, 15)));
      await waitFor(() => expect(result.current.refreshing).toBe(false));
    }
    rerender(WINDOW);
    expect(result.current.items).toBeNull();
    await waitFor(() => expect(urls).toHaveLength(5));
    await waitFor(() => expect(result.current.refreshing).toBe(false));
  });
});

describe('useDueCount', () => {
  it('zählt fällige Messstellen, nicht Register', async () => {
    const register = { obis_code: '1.8.1', label: 'HT', unit: 'kWh' };
    mockDashboard(() => [
      dashboardItem({ id: 1, registers: [register, { ...register, obis_code: '1.8.2' }] }),
      dashboardItem({ id: 2, last_reading_at: new Date().toISOString() }),
      dashboardItem({ id: 3, registers: [] }),
    ]);
    const { result } = renderHook(() => useDueCount(true), { wrapper: as(1) });
    await waitFor(() => expect(result.current).toBe(1));
  });

  it('fragt nichts ab, wenn abgeschaltet', async () => {
    const urls = mockDashboard();
    const { result } = renderHook(() => useDueCount(false), { wrapper: as(1) });
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(result.current).toBe(0);
    expect(urls).toHaveLength(0);
  });
});

describe('übertragene Stände', () => {
  const due = [dashboardItem({ id: 3 })];

  /** Ein offener Stand von jetzt, angezeigt als abgelesen. */
  async function renderPending() {
    await putSnapshot();
    await enqueue(31, new Date().toISOString());
    mockDashboard(() => due);
    const seen: number[] = [];
    const hook = renderHook(
      () => {
        const count = useDueCount(true);
        seen.push(count);
        return { count, overview: useOverview(monthWindow(new Date())) };
      },
      { wrapper: as(1) },
    );
    await waitFor(() => expect(hook.result.current.overview.refreshing).toBe(false));
    await waitFor(() => expect(hook.result.current.count).toBe(0));
    seen.length = 0;
    mockPost();
    return { ...hook, seen };
  }

  const sync = () => act(() => runSync(1));

  it('bleiben abgelesen, solange das Nachladen noch läuft', async () => {
    const { result, seen } = await renderPending();
    const slow = gate();
    server.use(
      http.get('/api/v1/dashboard', async () => {
        await slow.opened;
        const items = [dashboardItem({ id: 3, last_reading_at: new Date().toISOString() })];
        return HttpResponse.json(dashboardResponse({ items }));
      }),
    );
    await sync();
    await settle();
    expect(result.current.count).toBe(0);
    slow.release();
    await waitFor(() => expect(result.current.overview.refreshing).toBe(false));
    expect(result.current.overview.items![0]!.pending_reading_at).toBeNull();
    expect(seen).not.toContain(1);
  });

  it('bleiben nach gescheitertem Nachladen und ohne Netz abgelesen', async () => {
    const { result, seen } = await renderPending();
    server.use(
      http.get('/api/v1/dashboard', () =>
        HttpResponse.json({ title: 'Fehler', status: 500 }, { status: 500 }),
      ),
    );
    await sync();
    await waitFor(() => expect(result.current.overview.error).not.toBeNull());
    await settle();
    expect(result.current.count).toBe(0);

    mockNetworkDown();
    await enqueue(41, new Date().toISOString());
    await act(() => refreshOverview());
    expect(result.current.count).toBe(0);
    expect(seen).not.toContain(1);
  });

  it('bleiben bei einer Antwort aus dem Zwischenspeicher abgelesen', async () => {
    const { result, seen } = await renderPending();
    mockCached(due);
    await sync();
    await waitFor(() => expect(result.current.overview.fromCache).toBe(true));
    await settle();
    expect(result.current.count).toBe(0);
    expect(seen).not.toContain(1);
  });

  it('überstehen eine Antwort, deren Anfrage vor der Übertragung startete', async () => {
    const { result, seen } = await renderPending();
    // Jünger als der Stand der Messstelle 3, geht also danach auf die Reise.
    await enqueue(41, new Date(Date.now() + 1000).toISOString());
    const dashboard = gate();
    const secondPost = gate();
    let posts = 0;
    server.use(
      http.get('/api/v1/dashboard', async () => {
        await dashboard.opened;
        return HttpResponse.json(dashboardResponse({ items: due }));
      }),
      http.post('/api/v1/readings', async () => {
        posts += 1;
        if (posts === 2) await secondPost.opened;
        return HttpResponse.json({ id: posts }, { status: 201 });
      }),
    );
    act(() => result.current.overview.retry());
    const run = runSync(1);
    await waitFor(() => expect(posts).toBe(2));
    // Ein weiteres Fenster liest die Warteschlange neu, der Stand ist dort schon weg.
    const other = renderHook(() => useOverview(OLDER), { wrapper: as(1) });
    dashboard.release();
    await waitFor(() => expect(result.current.overview.refreshing).toBe(false));
    await settle();
    expect(result.current.count).toBe(0);
    expect(seen).not.toContain(1);

    other.unmount();
    secondPost.release();
    await act(() => run);
  });

  it('vergisst clearOverview', async () => {
    const first = await renderPending();
    server.use(http.get('/api/v1/dashboard', () => HttpResponse.error()));
    await sync();
    await settle();
    first.unmount();
    act(() => clearOverview());

    mockCached(due);
    const second = renderHook(() => useDueCount(true), { wrapper: as(1) });
    await waitFor(() => expect(second.result.current).toBe(1));
  });
});

describe('Änderungen in der Verwaltung', () => {
  it.each([
    ['Ableseintervall', 'patch', '/measuring-points/3'],
    ['Zählerwechsel', 'post', '/measuring-points/3/replace-meter'],
    ['Messstelle löschen', 'delete', '/measuring-points/3'],
    ['Register', 'patch', '/registers/9'],
    ['Standort', 'patch', '/locations/2'],
    ['Import', 'post', '/imports/readings/commit'],
  ] as const)('lädt nach „%s“ sofort neu', async (_name, method, path) => {
    const urls = mockDashboard();
    server.use(http.all(`/api/v1${path}`, () => HttpResponse.json({})));
    const { result } = renderHook(() => useOverview(WINDOW), { wrapper: as(7, 'admin') });
    await waitFor(() => expect(result.current.items).not.toBeNull());
    expect(urls).toHaveLength(1);
    await act(async () => {
      await api[method](path);
    });
    await waitFor(() => expect(urls).toHaveLength(2));
  });

  it.each([
    ['gescheitert', '/measuring-points/3', 409],
    ['Notiz', '/measuring-points/3/notes', 200],
    ['Abrechnung', '/billing-circles/1/runs', 200],
  ])('lädt nicht neu: %s', async (_name, path, status) => {
    const urls = mockDashboard();
    server.use(
      http.post(`/api/v1${path}`, () => HttpResponse.json({ title: 'x', status }, { status })),
    );
    const { result } = renderHook(() => useOverview(WINDOW), { wrapper: as(7, 'admin') });
    await waitFor(() => expect(result.current.items).not.toBeNull());
    await act(async () => {
      await api.post(path).catch(() => undefined);
    });
    expect(urls).toHaveLength(1);
  });
});
