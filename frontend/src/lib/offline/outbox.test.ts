import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOfflineDb, resetOfflineDbForTests } from './db';
import {
  acknowledgeConflict,
  claimItem,
  clearUserData,
  completeItem,
  countOpen,
  enqueueGroup,
  getGroupPhotos,
  latestPendingByRegister,
  listItems,
  openSummary,
  subscribeOutbox,
  updateItem,
  withdrawItems,
} from './outbox';

const READING = {
  registerId: 12,
  mpName: 'Hauptzähler Strom',
  registerLabel: 'Bezug',
  registerUnit: 'kWh',
  obisCode: '1.8.0',
  value: '12345.6',
  readingAt: '2026-07-11T18:00:00Z',
  note: null,
};

const PHOTO = { blob: new Blob(['x']), gpsLat: null, gpsLon: null };

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
});

describe('outbox', () => {
  it('enqueueGroup legt Items an; listItems sortiert nach readingAt', async () => {
    await enqueueGroup({
      userId: 1,
      readings: [
        { ...READING, readingAt: '2026-07-11T18:00:00Z' },
        { ...READING, registerId: 13, readingAt: '2026-07-09T18:00:00Z' },
      ],
      photos: [],
    });

    const items = await listItems(1);
    expect(items).toHaveLength(2);
    expect(items[0]?.readingAt).toBe('2026-07-09T18:00:00Z');
    expect(items[0]?.status).toBe('pending');
    expect(items[0]?.groupId).toBe(items[1]?.groupId);
    expect(await countOpen(1)).toBe(2);
    // Fremde User sehen nichts.
    expect(await listItems(2)).toHaveLength(0);
  });

  it('acknowledgeConflict setzt pending + acknowledgeWarnings', async () => {
    await enqueueGroup({ userId: 1, readings: [READING], photos: [] });
    const [item] = await listItems(1);
    if (!item) throw new Error('Item fehlt');
    await updateItem(item.id, {
      status: 'conflict_warning',
      problem: { title: 'Warnung', status: 400 },
    });

    await acknowledgeConflict(item.id);

    const [updated] = await listItems(1);
    expect(updated?.status).toBe('pending');
    expect(updated?.acknowledgeWarnings).toBe(true);
    expect(updated?.problem).toBeNull();
  });

  it('completeItem räumt Gruppen-Fotos erst mit dem LETZTEN Item ab', async () => {
    await enqueueGroup({
      userId: 1,
      readings: [READING, { ...READING, registerId: 13 }],
      photos: [{ blob: new Blob(['x'], { type: 'image/jpeg' }), gpsLat: null, gpsLon: null }],
    });
    const items = await listItems(1);
    const groupId = items[0]?.groupId ?? '';

    await completeItem(items[0]?.id ?? '');
    expect(await getGroupPhotos(groupId)).toHaveLength(1);

    await completeItem(items[1]?.id ?? '');
    expect(await getGroupPhotos(groupId)).toHaveLength(0);
    expect(await countOpen(1)).toBe(0);
  });

  it('openSummary zählt offene Items und liefert das älteste createdAt', async () => {
    expect(await openSummary(1)).toMatchObject({ count: 0, oldestCreatedAt: null });

    await enqueueGroup({
      userId: 1,
      readings: [READING, { ...READING, registerId: 13 }],
      photos: [],
    });
    const items = await listItems(1);
    await updateItem(items[0]?.id ?? '', { createdAt: '2026-07-01T06:00:00Z' });

    expect(await openSummary(1)).toMatchObject({
      count: 2,
      oldestCreatedAt: '2026-07-01T06:00:00Z',
    });
    // Fremde User sehen nichts.
    expect(await openSummary(2)).toMatchObject({ count: 0, oldestCreatedAt: null });
  });

  it('openSummary unterscheidet retry-fähige von Konflikt-Items', async () => {
    await enqueueGroup({
      userId: 1,
      readings: [READING, { ...READING, registerId: 13 }],
      photos: [],
    });
    const items = await listItems(1);
    await updateItem(items[0]?.id ?? '', {
      status: 'conflict_warning',
      problem: { title: 'Warnung', status: 400 },
    });

    const summary = await openSummary(1);
    expect(summary.count).toBe(2);
    // Nur pending/photos_pending dürfen einen Auto-Retry auslösen.
    expect(summary.retryableCount).toBe(1);
  });

  it('latestPendingByRegister liefert den neuesten offenen Wert je Register', async () => {
    expect((await latestPendingByRegister(1)).size).toBe(0);

    await enqueueGroup({
      userId: 1,
      readings: [
        { ...READING, readingAt: '2026-07-09T18:00:00Z', value: '100' },
        { ...READING, readingAt: '2026-07-11T18:00:00Z', value: '120' },
        { ...READING, registerId: 13, readingAt: '2026-07-10T18:00:00Z', value: '7' },
      ],
      photos: [],
    });

    const map = await latestPendingByRegister(1);
    expect(map.get(12)).toEqual({ value: '120', readingAt: '2026-07-11T18:00:00Z' });
    expect(map.get(13)).toEqual({ value: '7', readingAt: '2026-07-10T18:00:00Z' });
    // Fremde User sehen nichts.
    expect((await latestPendingByRegister(2)).size).toBe(0);
  });

  it('latestPendingByRegister ignoriert vom Server abgelehnte Werte', async () => {
    await enqueueGroup({
      userId: 1,
      readings: [
        { ...READING, readingAt: '2026-07-09T18:00:00Z', value: '100' },
        { ...READING, readingAt: '2026-07-11T18:00:00Z', value: '120' },
        { ...READING, registerId: 13, readingAt: '2026-07-10T18:00:00Z', value: '7' },
      ],
      photos: [],
    });
    const items = await listItems(1);
    // Der NEUERE Wert von Register 12 wurde vom Server als Konflikt abgelehnt.
    const rejected = items.find((i) => i.value === '120');
    await updateItem(rejected?.id ?? '', {
      status: 'conflict_warning',
      problem: { title: 'Warnung', status: 400 },
    });
    // photo_error: Reading ist bereits gespeichert, nur das Foto fehlt — zählt.
    const photoErr = items.find((i) => i.registerId === 13);
    await updateItem(photoErr?.id ?? '', { status: 'photo_error' });

    const map = await latestPendingByRegister(1);
    expect(map.get(12)).toEqual({ value: '100', readingAt: '2026-07-09T18:00:00Z' });
    expect(map.get(13)).toEqual({ value: '7', readingAt: '2026-07-10T18:00:00Z' });
  });

  it('clearUserData leert Outbox und Fotos des Benutzers (Logout-Purge)', async () => {
    await enqueueGroup({
      userId: 1,
      readings: [READING],
      photos: [{ blob: new Blob(['x'], { type: 'image/jpeg' }), gpsLat: null, gpsLon: null }],
    });
    await clearUserData(1);
    expect(await listItems(1)).toHaveLength(0);
    expect(await countOpen(1)).toBe(0);
  });

  it('clearUserData lässt Einträge, Fotos und Stammdaten anderer Benutzer stehen', async () => {
    const photo = { blob: new Blob(['x']), gpsLat: null, gpsLon: null };
    await enqueueGroup({ userId: 1, readings: [READING], photos: [photo] });
    await enqueueGroup({ userId: 2, readings: [READING], photos: [photo] });
    const db = await getOfflineDb();
    for (const userId of [1, 2]) {
      await db.put('master-data', { userId, fetchedAt: 'x', points: [], statesByMpId: {} });
    }
    const ownGroup = (await listItems(2))[0]?.groupId ?? '';

    await clearUserData(2);

    expect(await listItems(2)).toHaveLength(0);
    expect(await getGroupPhotos(ownGroup)).toHaveLength(0);
    expect(await db.get('master-data', 2)).toBeUndefined();
    const other = await listItems(1);
    expect(other).toHaveLength(1);
    expect(await getGroupPhotos(other[0]?.groupId ?? '')).toHaveLength(1);
    expect(await db.get('master-data', 1)).toBeDefined();
  });

  it('enqueueGroup nennt die Kennungen', async () => {
    const { itemIds } = await enqueueGroup({
      userId: 1,
      readings: [
        { ...READING, readingAt: '2026-07-11T18:00:00Z' },
        { ...READING, registerId: 13, readingAt: '2026-07-09T18:00:00Z' },
      ],
      photos: [],
    });

    // Reihenfolge wie readings, nicht wie die sortierte Liste.
    const byRegister = new Map((await listItems(1)).map((item) => [item.registerId, item.id]));
    expect(itemIds).toEqual([byRegister.get(12), byRegister.get(13)]);
  });

  it('withdrawItems entfernt ungesendete Einträge und ihre Fotos', async () => {
    const { itemIds } = await enqueueGroup({
      userId: 1,
      readings: [READING, { ...READING, registerId: 13 }],
      photos: [PHOTO],
    });
    const groupId = (await listItems(1))[0]?.groupId ?? '';
    const listener = vi.fn();
    const unsubscribe = subscribeOutbox(listener);

    const result = await withdrawItems(itemIds);
    unsubscribe();

    expect(result).toEqual({ withdrawn: itemIds, maybeArrived: [], tooLate: [], waiting: [] });
    expect(await listItems(1)).toHaveLength(0);
    expect(await getGroupPhotos(groupId)).toHaveLength(0);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('withdrawItems nennt entfernte Einträge, die vielleicht schon angekommen sind', async () => {
    const { itemIds } = await enqueueGroup({
      userId: 1,
      readings: [
        { ...READING, maybeArrived: true },
        { ...READING, registerId: 13 },
      ],
      photos: [],
    });
    expect(await withdrawItems(itemIds)).toEqual({
      withdrawn: itemIds,
      maybeArrived: itemIds.slice(0, 1),
      tooLate: [],
      waiting: [],
    });
    expect(await listItems(1)).toHaveLength(0);
  });

  it('withdrawItems lässt Fotos stehen, solange ein Eintrag der Gruppe bleibt', async () => {
    const { itemIds } = await enqueueGroup({
      userId: 1,
      readings: [READING, { ...READING, registerId: 13 }],
      photos: [PHOTO],
    });
    const groupId = (await listItems(1))[0]?.groupId ?? '';

    await withdrawItems(itemIds.slice(0, 1));

    expect(await listItems(1)).toHaveLength(1);
    expect(await getGroupPhotos(groupId)).toHaveLength(1);
  });

  it('withdrawItems meldet gesendete und verschwundene Einträge als zu spät', async () => {
    const { itemIds } = await enqueueGroup({
      userId: 1,
      readings: [READING, READING, READING],
      photos: [PHOTO],
    });
    const [attempted = '', photosPending = '', failed = ''] = itemIds;
    await updateItem(attempted, { attempts: 1 });
    await updateItem(photosPending, { status: 'photos_pending', serverId: 5 });
    await updateItem(failed, { status: 'error' });
    const groupId = (await listItems(1))[0]?.groupId ?? '';
    const listener = vi.fn();
    const unsubscribe = subscribeOutbox(listener);

    const result = await withdrawItems([...itemIds, 'gibt-es-nicht']);
    unsubscribe();

    expect(result).toEqual({
      withdrawn: [],
      maybeArrived: [],
      tooLate: [...itemIds, 'gibt-es-nicht'],
      // Nur was noch nicht am Server liegt, ist unter „Synchronisierung“ zu suchen.
      waiting: [attempted, failed],
    });
    expect(await listItems(1)).toHaveLength(3);
    expect(await getGroupPhotos(groupId)).toHaveLength(1);
    expect(listener).not.toHaveBeenCalled();
  });

  it('claimItem zählt den Versuch nur bei vorhandenem, sendbarem Eintrag', async () => {
    const { itemIds } = await enqueueGroup({ userId: 1, readings: [READING], photos: [] });
    const [id = ''] = itemIds;

    expect(await claimItem(id)).toBe(true);
    expect((await listItems(1))[0]?.attempts).toBe(1);

    await updateItem(id, { status: 'error' });
    expect(await claimItem(id)).toBe(false);
    expect((await listItems(1))[0]).toMatchObject({ status: 'error', attempts: 1 });

    expect(await claimItem('gibt-es-nicht')).toBe(false);
    expect(await listItems(1)).toHaveLength(1);
  });

  it.each(['claim', 'withdraw'])(
    'gleichzeitiges Senden und Zurücknehmen gewinnt nur einer (%s zuerst)',
    async (first) => {
      const { itemIds } = await enqueueGroup({ userId: 1, readings: [READING], photos: [] });
      const [id = ''] = itemIds;
      const claim = () => claimItem(id);
      const withdraw = () => withdrawItems([id]);

      const [claimed, result] =
        first === 'claim'
          ? await Promise.all([claim(), withdraw()])
          : await Promise.all([withdraw(), claim()]).then(([w, c]) => [c, w] as const);

      expect(claimed).toBe(first === 'claim');
      expect(result.withdrawn).toEqual(first === 'claim' ? [] : [id]);
      expect(await listItems(1)).toHaveLength(first === 'claim' ? 1 : 0);
    },
  );
});
