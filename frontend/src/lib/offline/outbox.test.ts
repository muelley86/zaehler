import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';

import { getOfflineDb, resetOfflineDbForTests } from './db';
import {
  acknowledgeConflict,
  clearUserData,
  completeItem,
  countOpen,
  enqueueGroup,
  getGroupPhotos,
  latestPendingByRegister,
  listItems,
  openSummary,
  updateItem,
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
});
