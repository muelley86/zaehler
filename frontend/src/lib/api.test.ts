import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, NetworkError, api, errorMessage } from './api';
import { subscribeUnauthorized } from './authEvents';
import { FROM_CACHE_HEADER } from './offline/apiCache';
import { getIsOnline, reportOnline } from './offline/connectivity';

afterEach(() => {
  vi.unstubAllGlobals();
  // Konnektivitäts-Zustand normalisieren, damit Tests sich nicht beeinflussen.
  reportOnline();
});

function stubFetch(status: number, body?: unknown): void {
  const text = body === undefined ? '' : JSON.stringify(body);
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(text || null, { status }))),
  );
}

describe('api — gemeinsames Response-Handling (parseJsonResponse)', () => {
  it('204 → undefined', async () => {
    stubFetch(204);
    await expect(api.delete('/x')).resolves.toBeUndefined();
  });

  it('ok → geparste Daten', async () => {
    stubFetch(200, { id: 1, name: 'A' });
    await expect(api.get<{ id: number; name: string }>('/x')).resolves.toEqual({
      id: 1,
      name: 'A',
    });
  });

  it('Fehler-Response → ApiError mit ProblemDetails', async () => {
    stubFetch(409, { title: 'Konflikt', status: 409, detail: 'schon da' });
    await expect(api.post('/x', {})).rejects.toMatchObject({
      status: 409,
      problem: { detail: 'schon da' },
    });
  });

  it('Fehler ohne Body → Fallback aus statusText/status', async () => {
    stubFetch(500);
    const err = await api.get('/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(500);
  });

  it('upload teilt dieselbe Fehlerbehandlung', async () => {
    stubFetch(400, { title: 'Bad', status: 400 });
    await expect(api.upload('/x', new FormData())).rejects.toBeInstanceOf(ApiError);
  });
});

describe('api — Netzfehler (Offline-Erkennung)', () => {
  it('fetch-Rejection → typisierter NetworkError statt rohem TypeError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    const err = await api.get('/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect(err).not.toBeInstanceOf(ApiError);
  });

  it('AbortError wird NICHT gewrappt (Abort-Flows bleiben intakt)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new DOMException('aborted', 'AbortError'))),
    );
    const err = await api.get('/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DOMException);
    expect((err as DOMException).name).toBe('AbortError');
    expect(err).not.toBeInstanceOf(NetworkError);
  });

  it('Netzfehler meldet offline, erfolgreiche Response meldet online', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await api.get('/x').catch(() => undefined);
    expect(getIsOnline()).toBe(false);

    stubFetch(200, { ok: true });
    await api.get('/x');
    expect(getIsOnline()).toBe(true);
  });

  it('auch eine Fehler-Response (4xx) meldet online — der Server hat geantwortet', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await api.get('/x').catch(() => undefined);
    expect(getIsOnline()).toBe(false);

    stubFetch(500);
    await api.get('/x').catch(() => undefined);
    expect(getIsOnline()).toBe(true);
  });

  it('upload wrappt Netzfehler ebenfalls in NetworkError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await expect(api.upload('/x', new FormData())).rejects.toBeInstanceOf(NetworkError);
  });
});

describe('api — Antworten eines Proxys statt des Servers', () => {
  function stubHtml(status: number): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response('<html>Bad Gateway</html>', {
            status,
            headers: { 'content-type': 'text/html' },
          }),
        ),
      ),
    );
  }

  it.each([502, 503, 504])('HTML-Fehlerseite %i → NetworkError und offline', async (status) => {
    stubHtml(status);
    await expect(api.get('/x')).rejects.toBeInstanceOf(NetworkError);
    expect(getIsOnline()).toBe(false);
  });

  it('503 des Servers selbst bleibt ein ApiError mit Klartext', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ title: 'Datenbank beschäftigt', status: 503 }), {
            status: 503,
            headers: { 'content-type': 'application/problem+json' },
          }),
        ),
      ),
    );
    const err = await api.get('/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('Datenbank beschäftigt');
    expect(getIsOnline()).toBe(true);
  });

  it('andere Fehler ohne JSON-Körper → ApiError mit lesbarem Text', async () => {
    stubHtml(413);
    const err = await api.get('/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 413, message: 'Serverfehler (HTTP 413)' });
  });

  it('200 mit HTML (Anmeldeseite eines fremden WLANs) → NetworkError', async () => {
    stubHtml(200);
    await expect(api.get('/x')).rejects.toBeInstanceOf(NetworkError);
    expect(getIsOnline()).toBe(false);
  });
});

describe('api.getWithMeta — Antwort mit Zeitstempel des Servers/Caches', () => {
  it('liefert Daten + servedAt aus dem Date-Header', async () => {
    const headers = { date: 'Sat, 11 Jul 2026 10:00:00 GMT' };
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify({ id: 1 }), { status: 200, headers })),
      ),
    );
    const result = await api.getWithMeta<{ id: number }>('/x');
    expect(result.data).toEqual({ id: 1 });
    expect(result.servedAt).toEqual(new Date('2026-07-11T10:00:00Z'));
  });

  it('fehlender/ungültiger Date-Header → servedAt null', async () => {
    stubFetch(200, { id: 1 });
    const result = await api.getWithMeta<{ id: number }>('/x');
    expect(result.data).toEqual({ id: 1 });
    expect(result.servedAt).toBeNull();
  });
});

describe('api — Antwort aus dem Cache des Service Workers', () => {
  function stubCached(headers: Record<string, string>): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{"id":1}', { status: 200, headers }))),
    );
  }

  it('zählt nicht als Serverkontakt und ist in getWithMeta erkennbar', async () => {
    stubCached({ [FROM_CACHE_HEADER]: '1' });
    const result = await api.getWithMeta<{ id: number }>('/x');
    expect(result.fromCache).toBe(true);
    expect(getIsOnline()).toBe(false);
  });

  it('eine Antwort des Servers ist nicht aus dem Cache', async () => {
    stubCached({});
    expect((await api.getWithMeta('/x')).fromCache).toBe(false);
    expect(getIsOnline()).toBe(true);
  });
});

describe('api — 401 meldet die verlorene Sitzung', () => {
  it('401 einer gewöhnlichen Anfrage benachrichtigt die Zuhörer', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeUnauthorized(listener);
    stubFetch(401, { title: 'Unauthorized', status: 401 });

    await expect(api.upload('/restore/upload', new FormData(), 'POST')).rejects.toMatchObject({
      status: 401,
    });

    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('401 der Auth-Endpunkte selbst meldet nichts (falsches Passwort, /auth/me)', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeUnauthorized(listener);
    stubFetch(401, { title: 'Unauthorized', status: 401 });

    await expect(api.post('/auth/login', {})).rejects.toMatchObject({ status: 401 });
    await expect(api.get('/auth/me')).rejects.toMatchObject({ status: 401 });

    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('andere Fehler melden nichts', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeUnauthorized(listener);
    stubFetch(403, { title: 'Forbidden', status: 403 });

    await expect(api.get('/x')).rejects.toMatchObject({ status: 403 });

    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});

describe('errorMessage — Fehlertext für die Oberfläche', () => {
  it('nimmt den Klartext des Servers', () => {
    const err = new ApiError({ title: 'Konflikt', status: 409, detail: 'schon da' });
    expect(errorMessage(err, 'Löschen fehlgeschlagen.')).toBe('schon da');
  });

  it('nennt bei Netzfehlern den Grund statt zu schweigen', () => {
    expect(errorMessage(new NetworkError(null), 'Löschen fehlgeschlagen.')).toBe(
      'Löschen fehlgeschlagen. Server nicht erreichbar.',
    );
  });

  it('fällt sonst auf den übergebenen Text zurück', () => {
    expect(errorMessage(new Error('intern'), 'Löschen fehlgeschlagen.')).toBe(
      'Löschen fehlgeschlagen.',
    );
  });
});
