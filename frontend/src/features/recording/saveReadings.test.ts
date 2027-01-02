import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resetOfflineDbForTests } from '@/lib/offline/db';
import * as outbox from '@/lib/offline/outbox';
import { getGroupPhotos, listItems } from '@/lib/offline/outbox';
import { server } from '@/tests/server';

import { saveReadings } from './saveReadings';
import type { ReadingEntry, SaveInput } from './saveReadings';

interface PostedBody {
  register_id: number;
  value: string;
  reading_at: string;
  note: string | null;
  acknowledge_warnings: boolean;
}

const READING_AT = '2026-07-10T18:00:00.000Z';
const photo = (name = 'z.jpg') => new File(['x'], name, { type: 'image/jpeg' });
const entry = (registerId: number, value: string): ReadingEntry => ({
  registerId,
  label: `Register ${registerId}`,
  obisCode: '1.8.0',
  unit: 'kWh',
  value,
});
const input = (patch: Partial<SaveInput> = {}): SaveInput => ({
  userId: 1,
  mpName: 'Strom',
  entries: [entry(1, '10.5'), entry(2, '20')],
  readingAt: READING_AT,
  note: 'Keller',
  photos: [],
  acknowledged: new Map(),
  lastKnown: new Map(),
  ...patch,
});

/** Antworten je Register; ohne Eintrag wird mit der ID `registerId + 1000` gespeichert. */
function mockServer(answers: Record<number, (body: PostedBody) => Response | null> = {}) {
  const posted: PostedBody[] = [];
  const photoTargets: number[] = [];
  server.use(
    http.post('/api/v1/readings', async ({ request }) => {
      const body = (await request.json()) as PostedBody;
      posted.push(body);
      return (
        answers[body.register_id]?.(body) ??
        HttpResponse.json({ id: body.register_id + 1000 }, { status: 201 })
      );
    }),
    http.post('/api/v1/readings/:id/photos', ({ params }) => {
      photoTargets.push(Number(params['id']));
      return HttpResponse.json({ id: 1 }, { status: 201 });
    }),
  );
  return { posted, photoTargets };
}

const offline = () => HttpResponse.error();
const problem = (title: string, status: number) => () =>
  HttpResponse.json({ title, status }, { status });
const warning = () =>
  HttpResponse.json(
    {
      title: 'Plausibilität',
      detail: 'Wert ist kleiner.',
      status: 400,
      acknowledge_field: 'acknowledge_warnings',
    },
    { status: 400 },
  );
const warnUnlessAcknowledged = (body: PostedBody) => (body.acknowledge_warnings ? null : warning());

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetOfflineDbForTests();
});
afterEach(() => vi.restoreAllMocks());

describe('saveReadings — online', () => {
  it('speichert alle Register und lädt Fotos an jeden Stand', async () => {
    const { posted, photoTargets } = mockServer();
    const stored: number[] = [];
    const outcome = await saveReadings(
      input({ photos: [photo('a.jpg'), photo('b.jpg')], onStored: (id) => stored.push(id) }),
    );

    expect(outcome).toMatchObject({
      saved: [
        { registerId: 1, readingId: 1001 },
        { registerId: 2, readingId: 1002 },
      ],
      queued: [],
      warnings: [],
      failure: null,
      photoCount: 4,
    });
    expect(posted[0]).toEqual({
      register_id: 1,
      value: '10.5',
      reading_at: READING_AT,
      note: 'Keller',
      acknowledge_warnings: false,
    });
    expect(photoTargets).toEqual([1001, 1001, 1002, 1002]);
    expect(stored).toEqual([1, 2]);
  });

  it('Warnung hält nur ihr Register zurück, die übrigen werden gespeichert', async () => {
    const { posted } = mockServer({ 1: warnUnlessAcknowledged });
    const outcome = await saveReadings(input());

    expect(outcome.warnings).toEqual([
      { registerId: 1, text: 'Wert ist kleiner.', source: 'server' },
    ]);
    expect(outcome.saved).toEqual([{ registerId: 2, readingId: 1002 }]);
    expect(outcome.failure).toBeNull();
    expect(posted).toHaveLength(2);
  });

  it('bestätigtes Register geht mit acknowledge_warnings true', async () => {
    const { posted, photoTargets } = mockServer({ 1: warnUnlessAcknowledged });
    const outcome = await saveReadings(
      input({
        entries: [entry(1, '10.5')],
        acknowledged: new Map([[1, 'server']]),
        photos: [photo()],
      }),
    );

    expect(posted.map((body) => body.acknowledge_warnings)).toEqual([true]);
    expect(outcome.saved).toEqual([{ registerId: 1, readingId: 1001 }]);
    expect(photoTargets).toEqual([1001]);
  });

  it('warnt der Server trotz Bestätigung, ist das ein Fehler statt einer neuen Rückfrage', async () => {
    mockServer({ 1: warning });
    const outcome = await saveReadings(
      input({ entries: [entry(1, '10.5')], acknowledged: new Map([[1, 'server']]) }),
    );
    expect(outcome.warnings).toEqual([]);
    expect(outcome.failure).toEqual({ registerId: 1, text: 'Wert ist kleiner.' });
  });

  it('Fehler bricht ab und nennt, was schon gespeichert ist', async () => {
    const { posted, photoTargets } = mockServer({ 2: problem('NT abgelehnt', 409) });
    const outcome = await saveReadings(
      input({ entries: [entry(1, '10'), entry(2, '20'), entry(3, '30')], photos: [photo()] }),
    );

    expect(outcome.saved).toEqual([{ registerId: 1, readingId: 1001 }]);
    expect(outcome.failure).toEqual({ registerId: 2, text: 'NT abgelehnt' });
    expect(posted.map((body) => body.register_id)).toEqual([1, 2]);
    expect(photoTargets).toEqual([1001]);
    expect(await listItems(1)).toHaveLength(0);
  });

  it('überholt während der Fotos: kein weiteres Foto', async () => {
    const { photoTargets } = mockServer();
    const outcome = await saveReadings(
      input({
        photos: [photo('a.jpg'), photo('b.jpg')],
        isCurrent: () => photoTargets.length === 0,
      }),
    );
    expect(photoTargets).toEqual([1001]);
    expect(outcome).toMatchObject({ photoCount: 1, photoWarning: null, failure: null });
  });

  it('gescheitertes Foto: Stand bleibt gespeichert, der Grund steht im Hinweis', async () => {
    mockServer();
    server.use(http.post('/api/v1/readings/:id/photos', problem('Zu groß', 413)));
    const outcome = await saveReadings(input({ photos: [photo()] }));

    expect(outcome.saved).toHaveLength(2);
    expect(outcome.failure).toBeNull();
    expect(outcome.photoCount).toBe(0);
    expect(outcome.photoWarning).toBe(
      'Foto konnte nicht hochgeladen werden (Zu groß). Du kannst es später im Bearbeiten-Dialog nachreichen.',
    );
  });
});

describe('saveReadings — ohne Server', () => {
  it('Netz weg nach dem ersten Register: Rest mit Fotos in die Warteschlange', async () => {
    const { photoTargets } = mockServer({ 2: offline });
    const stored: number[] = [];
    const outcome = await saveReadings(
      input({
        entries: [entry(1, '10'), entry(2, '20'), entry(3, '30')],
        photos: [photo()],
        onStored: (id) => stored.push(id),
      }),
    );

    const items = await listItems(1);
    expect(outcome.saved).toEqual([{ registerId: 1, readingId: 1001 }]);
    expect(outcome.queued).toHaveLength(2);
    for (const { registerId, itemId } of outcome.queued) {
      expect(items.find((item) => item.id === itemId)?.registerId).toBe(registerId);
    }
    expect(items[0]).toMatchObject({
      mpName: 'Strom',
      registerLabel: expect.stringMatching(/^Register/) as string,
      registerUnit: 'kWh',
      obisCode: '1.8.0',
      readingAt: READING_AT,
      note: 'Keller',
    });
    expect(await getGroupPhotos(items[0]?.groupId ?? '')).toHaveLength(1);
    expect(photoTargets).toEqual([]);
    expect(outcome.photoCount).toBe(0);
    expect(outcome.photoWarning).toMatch(/^Fotos werden an die offline gespeicherten Einträge/);
    expect(stored).toEqual([1, 2, 3]);
  });

  it('bricht das Senden ab, ist nur das gesendete Register vielleicht schon angekommen', async () => {
    const { posted } = mockServer({ 2: offline });
    await saveReadings(input({ entries: [entry(1, '10'), entry(2, '20'), entry(3, '30')] }));
    expect(posted.map((body) => body.register_id)).toEqual([1, 2]);
    const marks = (await listItems(1)).map((item) => [item.registerId, item.maybeArrived]);
    expect(new Map(marks as [number, boolean | undefined][])).toEqual(
      new Map([
        [2, true],
        [3, undefined],
      ]),
    );
    // Sonst ginge „Rückgängig“ ohne Netz nie.
    expect((await listItems(1)).map((item) => item.attempts)).toEqual([0, 0]);
  });

  it('ohne Netz kann nichts angekommen sein', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    mockServer({ 1: offline });
    await saveReadings(input());
    expect((await listItems(1)).map((item) => item.maybeArrived)).toEqual([undefined, undefined]);
  });

  it('offline unter dem letzten Stand: Warnung statt Warteschlange, nach Bestätigung eingereiht mit acknowledgeWarnings false', async () => {
    mockServer({ 1: offline, 2: offline });
    const lastKnown = new Map([
      [1, '1100.5'],
      [2, null],
    ]);
    const first = await saveReadings(input({ lastKnown }));

    expect(first.warnings).toEqual([
      {
        registerId: 1,
        text: 'Wert liegt unter dem letzten bekannten Stand (1.100,5 kWh).',
        source: 'offline',
      },
    ]);
    expect(first.queued.map((item) => item.registerId)).toEqual([2]);

    const second = await saveReadings(
      input({ entries: [entry(1, '10.5')], acknowledged: new Map([[1, 'offline']]), lastKnown }),
    );
    expect(second.warnings).toEqual([]);
    expect(second.queued.map((item) => item.registerId)).toEqual([1]);
    const items = await listItems(1);
    expect(items.map((item) => item.acknowledgeWarnings)).toEqual([false, false]);
  });

  it('offline bestätigt, Server wieder da und warnt selbst: neue Warnung statt acknowledge_warnings true', async () => {
    const { posted } = mockServer({ 1: warnUnlessAcknowledged });
    const outcome = await saveReadings(
      input({
        entries: [entry(1, '10.5')],
        acknowledged: new Map([[1, 'offline']]),
        lastKnown: new Map([[1, '100']]),
      }),
    );
    expect(posted.map((body) => body.acknowledge_warnings)).toEqual([false]);
    expect(outcome.saved).toEqual([]);
    expect(outcome.warnings).toEqual([
      { registerId: 1, text: 'Wert ist kleiner.', source: 'server' },
    ]);
  });

  it('volle Warteschlange: Stände gesichert, Hinweis zu den Fotos', async () => {
    mockServer({ 1: offline });
    const enqueue = outbox.enqueueGroup;
    vi.spyOn(outbox, 'enqueueGroup').mockImplementation(async (group) => ({
      ...(await enqueue({ ...group, photos: [] })),
      photosDropped: true,
    }));
    const outcome = await saveReadings(input({ photos: [photo()] }));

    expect(outcome.queued).toHaveLength(2);
    expect(outcome.failure).toBeNull();
    expect(outcome.photoWarning).toBe(
      'Speicher voll — Fotos konnten nicht offline gesichert werden.',
    );
  });

  it('Warteschlange nicht nutzbar: Fehler mit Text, schon Gespeichertes bleibt genannt', async () => {
    mockServer({ 2: offline });
    vi.spyOn(outbox, 'enqueueGroup').mockRejectedValue(new DOMException('x', 'QuotaExceededError'));
    const stored: number[] = [];
    const outcome = await saveReadings(input({ onStored: (id) => stored.push(id) }));

    expect(outcome.saved).toEqual([{ registerId: 1, readingId: 1001 }]);
    expect(outcome.queued).toEqual([]);
    expect(outcome.failure).toEqual({
      registerId: 2,
      text: 'Server nicht erreichbar, und der Stand konnte nicht offline gesichert werden.',
    });
    expect(stored).toEqual([1]);
  });
});
