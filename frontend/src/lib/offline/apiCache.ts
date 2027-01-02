/**
 * Regeln für den API-Cache des Service Workers. Wird von `vite.config.ts`
 * (Workbox-Konfiguration) und von der App (Leeren beim Benutzerwechsel) benutzt.
 */

export const API_CACHE_NAME = 'api-json';

/** Cache früherer Versionen — enthielt auch Voll-Backups, Exporte und PDFs. */
export const LEGACY_API_CACHE_NAME = 'api-get';

/**
 * Nur Lesedaten der App: `lib/api.ts` fragt immer mit `Accept: application/json`
 * an, Downloads (`<a href>`, `window.open`) und Bilder nie. `Cache-Control:
 * no-store` wertet Workbox selbst nicht aus.
 *
 * Auth-Endpunkte bleiben draußen, sonst könnte nach Logout/Session-Wechsel eine
 * veraltete `/auth/me`-Antwort den User fälschlich als angemeldet ausgeben.
 *
 * MUSS ohne äußere Bezüge auskommen: Workbox schreibt den Funktionstext nach sw.js.
 */
export function isCacheableApiRead({ url, request }: { url: URL; request: Request }): boolean {
  return (
    request.method === 'GET' &&
    request.headers.get('accept') === 'application/json' &&
    url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/api/v1/auth/') &&
    !url.pathname.startsWith('/api/v1/export/')
  );
}

/**
 * Berichte rechnen bei vielen Messstellen länger als die übrigen Abfragen. Mit deren
 * kurzem Zeitlimit käme der alte Bericht aus dem Cache, obwohl der Server arbeitet.
 *
 * MUSS ohne äußere Bezüge auskommen (siehe oben).
 */
export function isReportRead({ url, request }: { url: URL; request: Request }): boolean {
  return (
    request.method === 'GET' &&
    request.headers.get('accept') === 'application/json' &&
    url.pathname.startsWith('/api/v1/reports/')
  );
}

/** Kennzeichnet Antworten, die der Service Worker aus seinem Cache geliefert hat. */
export const FROM_CACHE_HEADER = 'x-zaehler-from-cache';

/**
 * Workbox-Plugin `cachedResponseWillBeUsed`: ergänzt `FROM_CACHE_HEADER`, damit
 * `lib/api.ts` alte Daten nicht für eine frische Antwort des Servers hält.
 *
 * MUSS ohne äußere Bezüge auskommen (siehe oben) — daher der Header als Text.
 */
export function markCachedResponse({
  cachedResponse,
}: {
  cachedResponse?: Response | null;
}): Promise<Response | null> {
  if (!cachedResponse) return Promise.resolve(null);
  const headers = new Headers(cachedResponse.headers);
  headers.set('x-zaehler-from-cache', '1');
  const { body, status, statusText } = cachedResponse;
  return Promise.resolve(new Response(body, { status, statusText, headers }));
}

async function deleteCaches(names: readonly string[]): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await Promise.all(names.map((name) => caches.delete(name)));
  } catch {
    /* Cache-API nicht nutzbar (Test/SSR/HTTP) — dann gibt es auch nichts zu löschen. */
  }
}

/** Beim App-Start: Altbestand früherer Versionen entsorgen. */
export function purgeLegacyApiCache(): Promise<void> {
  return deleteCaches([LEGACY_API_CACHE_NAME]);
}

/** Beim Abmelden/Benutzerwechsel: alle gespeicherten API-Antworten entsorgen. */
export function purgeApiCaches(): Promise<void> {
  return deleteCaches([API_CACHE_NAME, LEGACY_API_CACHE_NAME]);
}
