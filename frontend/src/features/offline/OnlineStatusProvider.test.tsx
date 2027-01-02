/**
 * Offline-UI-Bausteine: Provider spiegelt das Konnektivitäts-Signal,
 * Banner und "Stand von"-Chip erscheinen nur offline.
 */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OfflineBanner } from '@/components/OfflineBanner';
import { StaleDataHint } from '@/components/StaleDataHint';
import { AuthContext } from '@/features/auth/auth-context';
import type { AuthState } from '@/features/auth/auth-context';
import { reportOffline, reportOnline } from '@/lib/offline/connectivity';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { RETRY_BASE_MS } from '@/lib/offline/syncScheduler';
import { enqueueGroup, listItems, updateItem } from '@/lib/offline/outbox';
import type { Me } from '@/lib/types';
import { server } from '@/tests/server';
import { useOnlineStatus } from './offline-context';
import { OnlineStatusProvider } from './OnlineStatusProvider';

function Probe() {
  const { isOnline } = useOnlineStatus();
  return <div>{isOnline ? 'online' : 'offline'}</div>;
}

afterEach(() => {
  act(() => reportOnline());
});

describe('OnlineStatusProvider', () => {
  it('spiegelt Konnektivitäts-Reports in den Context', () => {
    render(
      <OnlineStatusProvider>
        <Probe />
      </OnlineStatusProvider>,
    );
    expect(screen.getByText('online')).toBeInTheDocument();

    act(() => reportOffline());
    expect(screen.getByText('offline')).toBeInTheDocument();

    act(() => reportOnline());
    expect(screen.getByText('online')).toBeInTheDocument();
  });

  it('Browser-Event offline schaltet den Zustand um', () => {
    render(
      <OnlineStatusProvider>
        <Probe />
      </OnlineStatusProvider>,
    );
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText('offline')).toBeInTheDocument();
  });

  it('ohne Provider gilt der Default "online" (stille Degradation)', () => {
    render(<Probe />);
    expect(screen.getByText('online')).toBeInTheDocument();
  });
});

describe('OfflineBanner', () => {
  it('online unsichtbar, offline sichtbar', () => {
    render(
      <OnlineStatusProvider>
        <OfflineBanner />
      </OnlineStatusProvider>,
    );
    expect(screen.queryByTestId('offline-banner')).not.toBeInTheDocument();

    act(() => reportOffline());
    expect(screen.getByTestId('offline-banner')).toHaveTextContent(/Offline/);
  });
});

const ME: Me = {
  id: 7,
  username: 'anna',
  email: null,
  role: 'recorder',
  is_active: true,
  force_password_change: false,
  totp_enabled: false,
  can_assign_qr_tokens: false,
  can_billing: false,
  last_login_at: null,
};

const READING = {
  registerId: 12,
  mpName: 'Hauptzähler Strom',
  registerLabel: 'Bezug',
  registerUnit: 'kWh',
  obisCode: '1.8.0',
  value: '100.5',
  readingAt: '2026-07-10T18:00:00Z',
  note: null,
};

const AUTH: AuthState = {
  me: ME,
  loading: false,
  login: () => Promise.reject(new Error('nicht im Test')),
  verifyTotp: () => Promise.reject(new Error('nicht im Test')),
  logout: () => Promise.resolve(),
  refresh: () => Promise.resolve(),
};

function ProbeOldest() {
  const { pendingCount, oldestPendingAt } = useOnlineStatus();
  return <div>{`${pendingCount}:${oldestPendingAt ?? 'null'}`}</div>;
}

describe('OnlineStatusProvider oldestPendingAt', () => {
  it('liefert das älteste createdAt der offenen Einträge in den Context', async () => {
    globalThis.indexedDB = new IDBFactory();
    resetOfflineDbForTests();
    // Der Sync-Versuch beim Mount scheitert als Netzfehler — Items bleiben liegen.
    server.use(http.post('/api/v1/readings', () => HttpResponse.error()));

    await enqueueGroup({ userId: 7, readings: [READING], photos: [] });
    const [item] = await listItems(7);
    await updateItem(item?.id ?? '', { createdAt: '2026-07-01T06:00:00Z' });

    render(
      <AuthContext.Provider value={AUTH}>
        <OnlineStatusProvider>
          <ProbeOldest />
        </OnlineStatusProvider>
      </AuthContext.Provider>,
    );

    expect(await screen.findByText('1:2026-07-01T06:00:00Z')).toBeInTheDocument();
  });

  it('plant nach Netzfehler automatisch einen neuen Sync-Versuch (Backoff)', async () => {
    globalThis.indexedDB = new IDBFactory();
    resetOfflineDbForTests();
    let posts = 0;
    server.use(
      http.post('/api/v1/readings', () => {
        posts += 1;
        return HttpResponse.error();
      }),
    );
    await enqueueGroup({ userId: 7, readings: [READING], photos: [] });

    // Fake timers ab Mount, sonst liefe der Scheduler-Timeout in Echtzeit;
    // shouldAdvanceTime lässt waitFor/msw parallel normal weiterlaufen.
    // setImmediate bleibt echt: darüber taktet fake-indexeddb seine Transaktionen,
    // gefälscht schlössen sie sich zwischen Lesen und Schreiben.
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      render(
        <AuthContext.Provider value={AUTH}>
          <OnlineStatusProvider>
            <ProbeOldest />
          </OnlineStatusProvider>
        </AuthContext.Provider>,
      );
      await waitFor(() => expect(posts).toBe(1));

      // Scharf geschaltet wird der Scheduler erst nach dem asynchronen
      // Outbox-Update auf den Fehlschlag — ein Vorspulen direkt nach dem
      // ersten POST kann unter Last davor liegen und verpuffen. Darum erst auf
      // den Retry-Timer mit genau RETRY_BASE_MS warten, dann exakt so weit
      // vorspulen: binnen dieser 30 s muss ein weiterer Versuch kommen (nicht
      // "irgendwann"); auch der Konnektivitäts-Probe darf parallel feuern.
      await waitFor(() =>
        expect(timeoutSpy.mock.calls.some((args) => args[1] === RETRY_BASE_MS)).toBe(true),
      );
      await vi.advanceTimersByTimeAsync(RETRY_BASE_MS);
      await waitFor(() => expect(posts).toBeGreaterThanOrEqual(2));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('OnlineStatusProvider Stammdaten-Snapshot', () => {
  async function countSnapshotRequests(me: Me): Promise<number> {
    globalThis.indexedDB = new IDBFactory();
    resetOfflineDbForTests();
    let requests = 0;
    server.use(
      http.get('/api/v1/measuring-points', () => {
        requests += 1;
        return HttpResponse.json([]);
      }),
    );
    render(
      <AuthContext.Provider value={{ ...AUTH, me }}>
        <OnlineStatusProvider>
          <ProbeOldest />
        </OnlineStatusProvider>
      </AuthContext.Provider>,
    );
    // Sync + Stale-Check laufen beim Mount asynchron an; kurz abwarten.
    await new Promise((resolve) => setTimeout(resolve, 150));
    return requests;
  }

  it('laedt den Snapshot fuer einen Erfasser', async () => {
    expect(await countSnapshotRequests(ME)).toBeGreaterThan(0);
  });

  it('laedt keinen Snapshot fuer einen Leser', async () => {
    expect(await countSnapshotRequests({ ...ME, role: 'reader' })).toBe(0);
  });
});

describe('StaleDataHint', () => {
  it('online nichts, offline "Stand von <Datum>"', () => {
    const servedAt = new Date('2026-07-10T08:30:00Z');
    render(
      <OnlineStatusProvider>
        <StaleDataHint servedAt={servedAt} />
      </OnlineStatusProvider>,
    );
    expect(screen.queryByTestId('stale-data-hint')).not.toBeInTheDocument();

    act(() => reportOffline());
    expect(screen.getByTestId('stale-data-hint')).toHaveTextContent(/Stand von/);
  });

  it('Daten aus dem Cache bleiben gekennzeichnet, auch wenn der Server wieder antwortet', () => {
    render(
      <OnlineStatusProvider>
        <StaleDataHint servedAt={new Date('2026-07-10T08:30:00Z')} fromCache />
      </OnlineStatusProvider>,
    );
    expect(screen.getByTestId('stale-data-hint')).toHaveTextContent(/Stand von/);
  });

  it('ohne servedAt auch offline nichts', () => {
    render(
      <OnlineStatusProvider>
        <StaleDataHint servedAt={null} />
      </OnlineStatusProvider>,
    );
    act(() => reportOffline());
    expect(screen.queryByTestId('stale-data-hint')).not.toBeInTheDocument();
  });
});
