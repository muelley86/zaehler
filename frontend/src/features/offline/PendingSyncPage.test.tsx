import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { answerDialog } from '@/tests/dialogs';
import { renderWithRouter } from '@/tests/render';
import { AuthContext } from '@/features/auth/auth-context';
import type { AuthState } from '@/features/auth/auth-context';
import * as overviewStore from '@/features/overview/overviewStore';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { enqueueGroup, getGroupPhotos, listItems, updateItem } from '@/lib/offline/outbox';
import { OnlineStatusContext } from './offline-context';
import { PendingSyncPage } from './PendingSyncPage';

const unused = () => Promise.reject(new Error('im Test nicht benutzt'));
const auth: AuthState = {
  me: {
    id: 1,
    username: 'a',
    email: null,
    role: 'recorder',
    is_active: true,
    force_password_change: false,
    totp_enabled: false,
    can_assign_qr_tokens: false,
    can_billing: false,
    last_login_at: null,
  },
  loading: false,
  login: unused,
  verifyTotp: unused,
  logout: unused,
  refresh: unused,
};

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
});

it('ein abgelehnter Eintrag lässt sich erneut versuchen und behält seine Fotos', async () => {
  await enqueueGroup({
    userId: 1,
    readings: [
      {
        registerId: 1,
        mpName: 'Keller',
        registerLabel: 'Bezug',
        registerUnit: 'kWh',
        obisCode: '1.8.0',
        value: '5',
        readingAt: '2026-05-01T10:00:00Z',
        note: null,
      },
    ],
    photos: [{ blob: new Blob(['x']), gpsLat: null, gpsLon: null }],
  });
  const id = (await listItems(1))[0]?.id ?? '';
  await updateItem(id, { status: 'error', lastError: 'Serverfehler', serverErrors: 9 });
  const runSyncNow = vi.fn();

  renderWithRouter(
    <AuthContext.Provider value={auth}>
      <OnlineStatusContext.Provider
        value={{
          isOnline: true,
          pendingCount: 1,
          oldestPendingAt: null,
          syncPhase: 'idle',
          lastSyncAt: null,
          runSyncNow,
        }}
      >
        <PendingSyncPage />
      </OnlineStatusContext.Provider>
    </AuthContext.Provider>,
  );
  fireEvent.click(await screen.findByTestId('pending-sync-item'));
  fireEvent.click(await screen.findByRole('button', { name: 'Erneut versuchen' }));

  await waitFor(() => expect(runSyncNow).toHaveBeenCalled());
  const item = (await listItems(1))[0];
  expect(item).toMatchObject({ status: 'pending', lastError: null, serverErrors: 0 });
  expect(await getGroupPhotos(item?.groupId ?? '')).toHaveLength(1);
});

it('nach dem Verwerfen zählt die Übersicht neu', async () => {
  const refresh = vi.spyOn(overviewStore, 'refreshOverview').mockResolvedValue();
  await enqueueGroup({
    userId: 1,
    readings: [
      {
        registerId: 1,
        mpName: 'Keller',
        registerLabel: 'Bezug',
        registerUnit: 'kWh',
        obisCode: '1.8.0',
        value: '5',
        readingAt: '2026-05-01T10:00:00Z',
        note: null,
      },
    ],
    photos: [],
  });
  renderWithRouter(
    <AuthContext.Provider value={auth}>
      <OnlineStatusContext.Provider
        value={{
          isOnline: true,
          pendingCount: 1,
          oldestPendingAt: null,
          syncPhase: 'idle',
          lastSyncAt: null,
          runSyncNow: vi.fn(),
        }}
      >
        <PendingSyncPage />
      </OnlineStatusContext.Provider>
    </AuthContext.Provider>,
  );
  fireEvent.click(await screen.findByTestId('pending-sync-item'));
  fireEvent.click(await screen.findByRole('button', { name: 'Verwerfen' }));
  await answerDialog('Erfassung verwerfen?', 'Verwerfen');

  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(await listItems(1)).toHaveLength(0);
  vi.restoreAllMocks();
});

it('verwirft nicht, was der Abgleich inzwischen übertragen hat', async () => {
  const refresh = vi.spyOn(overviewStore, 'refreshOverview').mockResolvedValue();
  await enqueueGroup({
    userId: 1,
    readings: [
      {
        registerId: 1,
        mpName: 'Keller',
        registerLabel: 'Bezug',
        registerUnit: 'kWh',
        obisCode: '1.8.0',
        value: '5',
        readingAt: '2026-05-01T10:00:00Z',
        note: null,
      },
    ],
    photos: [],
  });
  renderWithRouter(
    <AuthContext.Provider value={auth}>
      <OnlineStatusContext.Provider
        value={{
          isOnline: true,
          pendingCount: 1,
          oldestPendingAt: null,
          syncPhase: 'idle',
          lastSyncAt: null,
          runSyncNow: vi.fn(),
        }}
      >
        <PendingSyncPage />
      </OnlineStatusContext.Provider>
    </AuthContext.Provider>,
  );
  fireEvent.click(await screen.findByTestId('pending-sync-item'));
  fireEvent.click(await screen.findByRole('button', { name: 'Verwerfen' }));
  await screen.findByRole('dialog', { name: 'Erfassung verwerfen?' });
  const id = (await listItems(1))[0]?.id ?? '';
  await updateItem(id, { status: 'photos_pending' });
  await answerDialog('Erfassung verwerfen?', 'Verwerfen');

  expect(await screen.findByText(/inzwischen verändert/)).toBeInTheDocument();
  expect(await listItems(1)).toHaveLength(1);
  expect(refresh).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});
