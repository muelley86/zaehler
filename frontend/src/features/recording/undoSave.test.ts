import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetOfflineDbForTests } from '@/lib/offline/db';
import { claimItem, enqueueGroup, listItems } from '@/lib/offline/outbox';
import { server } from '@/tests/server';

import { undoSave } from './undoSave';

const READING = {
  registerId: 12,
  mpName: 'Strom',
  registerLabel: 'Bezug',
  registerUnit: 'kWh',
  obisCode: '1.8.0',
  value: '100.5',
  readingAt: '2026-07-10T18:00:00Z',
  note: null,
};

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
});

describe('undoSave', () => {
  it('löscht online je Stand und offline aus der Warteschlange', async () => {
    const deleted: string[] = [];
    server.use(
      http.delete('/api/v1/readings/:id', ({ params }) => {
        deleted.push(String(params['id']));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { itemIds } = await enqueueGroup({ userId: 1, readings: [READING], photos: [] });

    expect(await undoSave({ readingIds: [7, 8], itemIds })).toEqual({
      removed: 3,
      failed: 0,
      sending: 0,
      waiting: 0,
      maybeArrived: 0,
    });
    expect(deleted).toEqual(['7', '8']);
    expect(await listItems(1)).toHaveLength(0);
  });

  it('404 beim Löschen gilt als entfernt, 403 und Netzfehler als gescheitert', async () => {
    server.use(
      http.delete('/api/v1/readings/:id', ({ params }) => {
        if (params['id'] === '3') return HttpResponse.error();
        const status = params['id'] === '1' ? 404 : 403;
        return HttpResponse.json({ title: 'x', status }, { status });
      }),
    );
    expect(await undoSave({ readingIds: [1, 2, 3], itemIds: [] })).toEqual({
      removed: 1,
      failed: 2,
      sending: 0,
      waiting: 0,
      maybeArrived: 0,
    });
  });

  it('schon gesendeter Offline-Eintrag gilt als gescheitert', async () => {
    const { itemIds } = await enqueueGroup({
      userId: 1,
      readings: [READING, { ...READING, registerId: 13 }],
      photos: [],
    });
    await claimItem(itemIds[0] ?? '');

    expect(await undoSave({ readingIds: [], itemIds })).toEqual({
      removed: 1,
      failed: 1,
      sending: 1,
      waiting: 1,
      maybeArrived: 0,
    });
    expect((await listItems(1)).map((item) => item.id)).toEqual([itemIds[0]]);
  });

  it('bricht vor dem nächsten DELETE ab, wenn der Lauf überholt ist', async () => {
    const deleted: string[] = [];
    server.use(
      http.delete('/api/v1/readings/:id', ({ params }) => {
        deleted.push(String(params['id']));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const isCurrent = () => deleted.length === 0;
    await undoSave({ readingIds: [7, 8], itemIds: [] }, isCurrent);
    expect(deleted).toEqual(['7']);
  });
});
