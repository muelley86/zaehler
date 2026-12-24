import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { AuthContext } from '@/features/auth/auth-context';
import type { AuthState } from '@/features/auth/auth-context';
import { resetOfflineDbForTests } from '@/lib/offline/db';
import { enqueueGroup, getGroupPhotos, listItems, updateItem } from '@/lib/offline/outbox';
import { OnlineStatusContext } from './offline-context';
import { PendingSyncPage } from './PendingSyncPage';

const auth = { me: { id: 1, username: 'a', role: 'recorder' }, loading: false } as AuthState;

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

  render(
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
