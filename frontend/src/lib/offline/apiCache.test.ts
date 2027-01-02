import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  API_CACHE_NAME,
  FROM_CACHE_HEADER,
  isCacheableApiRead,
  isReportRead,
  markCachedResponse,
  purgeLegacyApiCache,
} from './apiCache';

function matches(path: string, init: RequestInit = {}): boolean {
  const url = new URL(path, 'http://zaehler.local');
  return isCacheableApiRead({ url, request: new Request(url, init) });
}

const JSON_READ: RequestInit = { headers: { Accept: 'application/json' } };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isCacheableApiRead — Runtime-Cache des Service Workers', () => {
  it('speichert Lesedaten der App', () => {
    expect(matches('/api/v1/measuring-points', JSON_READ)).toBe(true);
    expect(matches('/api/v1/entries?limit=50', JSON_READ)).toBe(true);
  });

  it('speichert keine Downloads (Backup, Exporte, PDFs, Fotos)', () => {
    const navigation = { headers: { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' } };
    expect(matches('/api/v1/export/backup.zip', navigation)).toBe(false);
    expect(matches('/api/v1/export/dump.json', navigation)).toBe(false);
    expect(matches('/api/v1/export/readings.csv')).toBe(false);
    expect(matches('/api/v1/readings/1/photos/2', { headers: { Accept: 'image/*' } })).toBe(false);
  });

  it('speichert Exporte auch dann nicht, wenn sie als JSON angefragt werden', () => {
    expect(matches('/api/v1/export/dump.json', JSON_READ)).toBe(false);
  });

  it('lässt Anmeldung, Schreibzugriffe und Fremdpfade aus', () => {
    expect(matches('/api/v1/auth/me', JSON_READ)).toBe(false);
    expect(matches('/api/v1/readings', { ...JSON_READ, method: 'POST' })).toBe(false);
    expect(matches('/assets/index.js', JSON_READ)).toBe(false);
  });

  it('kommt ohne äußere Bezüge aus (Workbox schreibt die Funktion als Text in sw.js)', () => {
    // Bewusst aus dem Text neu erzeugt — genau das tut der Browser mit sw.js.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call
    const revived = new Function(
      `return (${isCacheableApiRead.toString()})`,
    )() as typeof isCacheableApiRead;
    const url = new URL('http://zaehler.local/api/v1/owners');
    expect(revived({ url, request: new Request(url, JSON_READ) })).toBe(true);
  });
});

describe('markCachedResponse — Kennzeichen für Antworten aus dem Cache', () => {
  // Aus dem Text neu erzeugt wie in sw.js, siehe oben.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call
  const revived = new Function(
    `return (${markCachedResponse.toString()})`,
  )() as typeof markCachedResponse;

  it('ergänzt den Header und lässt Inhalt, Status und Datum stehen', async () => {
    const date = 'Sat, 11 Jul 2026 10:00:00 GMT';
    const cachedResponse = new Response('{"id":1}', { status: 200, headers: { date } });
    const marked = await revived({ cachedResponse });
    expect(marked?.headers.get(FROM_CACHE_HEADER)).toBe('1');
    expect(marked?.headers.get('date')).toBe(date);
    expect(marked?.status).toBe(200);
    expect(await marked?.json()).toEqual({ id: 1 });
  });

  it('ohne Treffer bleibt es bei keinem Treffer', async () => {
    expect(await revived({})).toBeNull();
  });
});

describe('purgeLegacyApiCache', () => {
  it('löscht den alten Cache, der Backups und PDFs enthalten kann', async () => {
    const del = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal('caches', { delete: del });
    await purgeLegacyApiCache();
    expect(del).toHaveBeenCalledWith('api-get');
    expect(del).not.toHaveBeenCalledWith(API_CACHE_NAME);
  });
});

it('erkennt Berichte, damit sie länger rechnen dürfen als andere Abfragen', () => {
  const report = (path: string, init: RequestInit = JSON_READ): boolean => {
    const url = new URL(path, 'http://zaehler.local');
    return isReportRead({ url, request: new Request(url, init) });
  };
  expect(report('/api/v1/reports/aggregate?dimension=owner')).toBe(true);
  expect(report('/api/v1/reports/aggregate.xlsx', {})).toBe(false);
  expect(report('/api/v1/dashboard')).toBe(false);
});
