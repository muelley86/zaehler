import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { http, HttpResponse } from 'msw';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetOfflineDbForTests } from '@/lib/offline/db';
import { refreshMasterDataSnapshot } from '@/lib/offline/masterData';
import { enqueueGroup } from '@/lib/offline/outbox';
import { SYNCED_EVENT } from '@/lib/offline/syncEngine';
import { server } from '@/tests/server';

import { useRecordData } from './useRecordData';

vi.mock('@/features/auth/auth-context', () => ({ useAuth: () => ({ me: { id: 1 } }) }));

const POINTS = [1, 2, 3].map((id) => ({ id, name: `Zähler ${id}`, physical_meters: [] }));
const state = (mpId: number, value: string) => ({
  register_id: mpId * 100,
  physical_meter_id: mpId * 10,
  obis_code: '1.8.0',
  label: 'Bezug',
  unit: 'kWh',
  is_active: true,
  accepts_deliveries: false,
  last_reading_at: '2026-07-01T10:00:00Z',
  last_reading_value: value,
  refilled_since: '0',
  current_value: value,
});

function mockServer() {
  const requested: number[] = [];
  const values: Record<number, string> = { 1: '10', 2: '20', 3: '30' };
  server.use(
    http.get('/api/v1/measuring-points', () => HttpResponse.json(POINTS)),
    http.get('/api/v1/measuring-points/states', () =>
      HttpResponse.json(
        POINTS.map(({ id }) => ({
          measuring_point_id: id,
          registers: [state(id, values[id] ?? '0')],
        })),
      ),
    ),
    http.get('/api/v1/measuring-points/:id/state', ({ params }) => {
      const id = Number(params['id']);
      requested.push(id);
      return HttpResponse.json([state(id, values[id] ?? '0')]);
    }),
  );
  return { requested, values };
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
});

describe('useRecordData', () => {
  it('lädt nur die Stände der gewählten Messstelle', async () => {
    const { requested } = mockServer();
    const { result, rerender } = renderHook(({ id }) => useRecordData(id), {
      initialProps: { id: null as number | null },
    });
    await waitFor(() => expect(result.current.points).toHaveLength(3));
    expect(requested).toEqual([]);

    rerender({ id: 2 });
    await waitFor(() => expect(result.current.states.get(200)?.current_value).toBe('20'));
    expect(requested).toEqual([2]);
  });

  it('fragt keine Stände einer Messstelle ab, die nicht in der Liste steht', async () => {
    const { requested } = mockServer();
    const { result } = renderHook(() => useRecordData(99));
    await waitFor(() => expect(result.current.points).toHaveLength(3));
    expect(requested).toEqual([]);
  });

  it('ohne Netz und Zwischenspeicher kommen Stände aus dem Abbild', async () => {
    mockServer();
    await refreshMasterDataSnapshot(1);
    server.use(
      http.get('/api/v1/measuring-points', () => HttpResponse.error()),
      http.get('/api/v1/measuring-points/:id/state', () => HttpResponse.error()),
    );
    const { result } = renderHook(() => useRecordData(3));

    await waitFor(() => expect(result.current.states.get(300)?.current_value).toBe('30'));
    expect(result.current.points).toHaveLength(3);
    expect(result.current.fromCache).toBe(true);
    expect(result.current.servedAt).not.toBeNull();
  });

  it('ohne Netz und ohne Abbild nennt der Fehlertext den Weg', async () => {
    server.use(http.get('/api/v1/measuring-points', () => HttpResponse.error()));
    const { result } = renderHook(() => useRecordData(null));
    await waitFor(() =>
      expect(result.current.error).toMatch(/^Offline — noch keine gespeicherten/),
    );
  });

  it('meldet den Fehlertext des Servers', async () => {
    server.use(
      http.get('/api/v1/measuring-points', () =>
        HttpResponse.json(
          { title: 'x', detail: 'Datenbank gesperrt.', status: 500 },
          { status: 500 },
        ),
      ),
    );
    const { result } = renderHook(() => useRecordData(null));
    await waitFor(() => expect(result.current.error).toBe('Datenbank gesperrt.'));
  });

  it('eine späte Antwort der vorigen Messstelle greift nicht mehr', async () => {
    mockServer();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let answered = false;
    server.use(
      http.get('/api/v1/measuring-points/:id/state', async ({ params }) => {
        const id = Number(params['id']);
        if (id === 1) {
          await held;
          answered = true;
        }
        return HttpResponse.json([state(id, '5')]);
      }),
    );
    const { result, rerender } = renderHook(({ id }) => useRecordData(id), {
      initialProps: { id: 1 },
    });
    await waitFor(() => expect(result.current.points).not.toBeNull());
    rerender({ id: 2 });
    await waitFor(() => expect(result.current.states.has(200)).toBe(true));
    release();
    await waitFor(() => expect(answered).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(result.current.states.has(100)).toBe(false);
  });

  it('lädt nach der Synchronisation und auf Zuruf neu; ohne Netz bleibt der bekannte Stand', async () => {
    const { values } = mockServer();
    const { result } = renderHook(() => useRecordData(1));
    await waitFor(() => expect(result.current.states.get(100)?.current_value).toBe('10'));
    await refreshMasterDataSnapshot(1);

    values[1] = '11';
    act(() => void window.dispatchEvent(new Event(SYNCED_EVENT)));
    await waitFor(() => expect(result.current.states.get(100)?.current_value).toBe('11'));

    values[1] = '12';
    act(() => result.current.reloadStates());
    await waitFor(() => expect(result.current.states.get(100)?.current_value).toBe('12'));

    // Das Abbild (10) ist älter als der bekannte Stand und darf ihn nicht ersetzen.
    const failed = vi.fn();
    server.use(
      http.get('/api/v1/measuring-points/:id/state', () => {
        failed();
        return HttpResponse.error();
      }),
    );
    act(() => result.current.reloadStates());
    await waitFor(() => expect(failed).toHaveBeenCalled());
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(result.current.states.get(100)?.current_value).toBe('12');
  });

  it('überlagert den Serverstand mit dem neueren Offline-Wert', async () => {
    mockServer();
    await enqueueGroup({
      userId: 1,
      readings: [
        {
          registerId: 100,
          mpName: 'Zähler 1',
          registerLabel: 'Bezug',
          registerUnit: 'kWh',
          obisCode: '1.8.0',
          value: '15',
          readingAt: '2026-07-05T10:00:00Z',
          note: null,
        },
      ],
      photos: [],
    });
    const { result } = renderHook(() => useRecordData(1));
    await waitFor(() => expect(result.current.states.get(100)?.last_reading_value).toBe('15'));
    expect([...result.current.pendingRegisterIds]).toEqual([100]);
  });
});
