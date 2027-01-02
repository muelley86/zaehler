/**
 * Schmaler fetch-Wrapper für die JSON-API.
 *
 * Setzt automatisch Cookies (`credentials: same-origin`), parst JSON und
 * wandelt Fehler-Responses in eine typisierte `ApiError` um (basierend auf
 * dem RFC-7807-Format des Backends). 204-Antworten werden zu `undefined`.
 */

import { reportUnauthorized } from './authEvents';
import { FROM_CACHE_HEADER } from './offline/apiCache';
import { reportOffline, reportOnline } from './offline/connectivity';
import { problemDetailDe, problemTitleDe } from './problemTitles';
import type { ProblemDetails } from './types';
import { reportWrite } from './writeEvents';

const API_BASE = '/api/v1';

/** 401 der Auth-Endpunkte ist normal (falsches Passwort, `/auth/me` ohne Sitzung). */
const AUTH_PATH_PREFIX = '/auth/';

export class ApiError extends Error {
  status: number;
  problem: ProblemDetails;

  constructor(problem: ProblemDetails) {
    const title = problemTitleDe(problem.title);
    const detail = problem.detail && problemDetailDe(problem.detail);
    super(detail ?? title);
    this.name = 'ApiError';
    this.status = problem.status;
    this.problem = { ...problem, title, ...(detail ? { detail } : {}) };
  }
}

/**
 * Netzfehler (Server nicht erreichbar): fetch hat KEINE Response geliefert —
 * offline, DNS-Fehler, Connection refused. Vorher schlug hier ein roher
 * `TypeError` durch, der alle `instanceof ApiError`-Zweige umging und zu
 * stummen Fehlern führte. Aborts werden bewusst NICHT gewrappt.
 */
export class NetworkError extends Error {
  override cause: unknown;

  constructor(cause: unknown) {
    super('Server nicht erreichbar');
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

/**
 * Fehlertext für die Oberfläche: Klartext des Servers, sonst `fallback` (ganzer
 * Satz) — bei Netzfehlern ergänzt um den Grund.
 */
export function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.problem.detail ?? err.problem.title;
  if (err instanceof NetworkError) return `${fallback} Server nicht erreichbar.`;
  return fallback;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'AbortError' || err.name === 'TimeoutError');
}

/** Statuscodes, mit denen ein Reverse-Proxy den Ausfall des Servers meldet. */
const GATEWAY_STATUSES: readonly number[] = [502, 503, 504];

/**
 * Fehlerseite eines Proxys — der Server selbst antwortet immer mit JSON, auch
 * bei seinem eigenen 503 (Datenbank beschäftigt).
 */
function isGatewayError(resp: Response): boolean {
  return (
    GATEWAY_STATUSES.includes(resp.status) &&
    !(resp.headers.get('content-type') ?? '').includes('json')
  );
}

function isFromCache(resp: Response): boolean {
  return resp.headers.has(FROM_CACHE_HEADER);
}

/**
 * fetch mit Offline-Erkennung: jede Antwort des Servers (auch 4xx/5xx) meldet
 * "online"; Netz-Rejections und Proxy-Fehlerseiten melden "offline" und werden
 * zum `NetworkError`. Liefert der Service Worker aus seinem Cache, hat der
 * Server nicht (rechtzeitig) geantwortet — das meldet ebenfalls "offline".
 */
async function fetchWithConnectivity(input: string, init: RequestInit): Promise<Response> {
  let resp: Response;
  try {
    resp = await fetch(input, init);
  } catch (err) {
    if (isAbortError(err)) {
      throw err;
    }
    reportOffline();
    throw new NetworkError(err);
  }
  if (isGatewayError(resp)) {
    reportOffline();
    throw new NetworkError(new Error(`HTTP ${resp.status}`));
  }
  if (isFromCache(resp)) reportOffline();
  else reportOnline();
  return resp;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

/** `undefined`, wenn der Text kein JSON ist. */
function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Gemeinsames Response-Handling für ``request`` und ``upload``: 204 → undefined,
 * sonst JSON parsen; Fehler-Responses werden zur typisierten ``ApiError``
 * (RFC-7807, Fallback aus dem Statuscode). Ein 401 außerhalb der
 * Auth-Endpunkte meldet zusätzlich die verlorene Sitzung (`authEvents`).
 */
async function parseJsonResponse<T>(resp: Response, path: string): Promise<T> {
  if (resp.status === 204) {
    return undefined as T;
  }
  const text = await resp.text();
  const data: unknown = text ? tryParseJson(text) : null;
  if (!resp.ok) {
    const problem: ProblemDetails =
      data && typeof data === 'object'
        ? (data as ProblemDetails)
        : { title: `Serverfehler (HTTP ${resp.status})`, status: resp.status };
    if (resp.status === 401 && !path.startsWith(AUTH_PATH_PREFIX)) {
      reportUnauthorized();
    }
    throw new ApiError(problem);
  }
  if (data === undefined) {
    // 200 ohne JSON kommt nicht vom Server, sondern z. B. von der
    // Anmeldeseite eines fremden WLANs.
    reportOffline();
    throw new NetworkError(new Error('Antwort ist kein JSON'));
  }
  return data as T;
}

function buildRequestInit(options: RequestOptions): RequestInit {
  const { method = 'GET', body, signal } = options;
  const init: RequestInit = {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  };
  if (signal) init.signal = signal;
  if (body !== undefined) {
    init.headers = { ...init.headers, 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  return init;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const resp = await fetchWithConnectivity(`${API_BASE}${path}`, buildRequestInit(options));
  const data = await parseJsonResponse<T>(resp, path);
  if (options.method !== undefined) reportWrite(path);
  return data;
}

async function upload<T>(path: string, method: 'PUT' | 'POST', formData: FormData): Promise<T> {
  // Multipart-Upload: kein Content-Type setzen — der Browser muss den
  // ``multipart/form-data; boundary=…`` selbst generieren.
  const resp = await fetchWithConnectivity(`${API_BASE}${path}`, {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    body: formData,
  });
  return parseJsonResponse<T>(resp, path);
}

/**
 * GET-Antwort inkl. Zeitstempel: `servedAt` stammt aus dem `Date`-Header.
 * Kommt die Antwort aus dem Service-Worker-Cache (Workbox speichert die
 * Response samt Headern), ist das der Zeitpunkt der URSPRÜNGLICHEN
 * Server-Antwort — genau das "Stand von …" für die Offline-Anzeige.
 */
export interface WithMeta<T> {
  data: T;
  servedAt: Date | null;
  /** Vom Service Worker aus dem Cache geliefert, nicht vom Server. */
  fromCache: boolean;
}

async function getWithMeta<T>(path: string, signal?: AbortSignal): Promise<WithMeta<T>> {
  const resp = await fetchWithConnectivity(
    `${API_BASE}${path}`,
    buildRequestInit(signal ? { signal } : {}),
  );
  const dateHeader = resp.headers.get('date');
  const parsed = dateHeader ? new Date(dateHeader) : null;
  const servedAt = parsed !== null && !Number.isNaN(parsed.getTime()) ? parsed : null;
  const data = await parseJsonResponse<T>(resp, path);
  return { data, servedAt, fromCache: isFromCache(resp) };
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, signal ? { signal } : {}),
  getWithMeta,
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, formData: FormData, method: 'PUT' | 'POST' = 'PUT') =>
    upload<T>(path, method, formData),
};

/**
 * Erkennt einen Plausibilitäts-Warning-Fehler des Backends:
 * Status 400 mit ``acknowledge_field === 'acknowledge_warnings'``. CLAUDE.md
 * verlangt eine Warnung statt eines harten Blocks — der Aufrufer zeigt einen
 * Confirm-Dialog und sendet die zweite Anfrage mit ``acknowledge_warnings: true``.
 */
export function isPlausibilityWarning(err: ApiError): boolean {
  if (err.status !== 400) return false;
  const problem = err.problem as unknown as Record<string, unknown>;
  return problem['acknowledge_field'] === 'acknowledge_warnings';
}
