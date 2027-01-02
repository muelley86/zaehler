/**
 * Speichern einer Erfassung: je Register ein Stand, danach die Fotos. Ist der
 * Server weg, gehen die übrigen Register samt Fotos in die Warteschlange.
 * Wirft nicht für erwartbare Fälle; `SaveOutcome` beschreibt sie.
 */

import { ApiError, NetworkError, api, errorMessage, isPlausibilityWarning } from '@/lib/api';
import { formatDe } from '@/lib/format';
import { tryGetDeviceLocation } from '@/lib/geo';
import { compressImage } from '@/lib/imageCompression';
import { enqueueGroup } from '@/lib/offline/outbox';
import type { EnqueueResult } from '@/lib/offline/outbox';
import type { ReadingRead } from '@/lib/types';

export interface ReadingEntry {
  registerId: number;
  label: string;
  obisCode: string;
  unit: string;
  /** Decimal-String aus `parseDe`. */
  value: string;
}

export interface SaveInput {
  userId: number;
  mpName: string;
  entries: ReadingEntry[];
  readingAt: string;
  note: string | null;
  photos: File[];
  /**
   * Bestätigte Register und wer gewarnt hatte. Nur `server` schaltet dessen
   * Prüfung ab; `offline` befreit allein vom Vergleich mit `lastKnown`.
   */
  acknowledged: ReadonlyMap<number, WarningSource>;
  /** Letzter Stand je Register für die Prüfung, wenn der Server fehlt. */
  lastKnown: ReadonlyMap<number, string | null>;
  /**
   * Sofort, wenn ein Stand gespeichert oder eingereiht ist, also vor dem
   * Hochladen der Fotos. Wird die Seite dabei neu geladen, darf der Entwurf den
   * Stand nicht mehr enthalten, sonst entsteht er doppelt.
   */
  onStored?: (registerId: number) => void;
  /**
   * `false`, sobald der Benutzer abgemeldet oder gewechselt ist: Dann geht
   * nichts mehr hinaus und nichts in die Warteschlange.
   */
  isCurrent?: () => boolean;
}

export type WarningSource = 'server' | 'offline';

interface RegisterNotice {
  registerId: number;
  text: string;
}

export interface SaveWarning extends RegisterNotice {
  source: WarningSource;
}

export interface SaveOutcome {
  saved: { registerId: number; readingId: number }[];
  queued: { registerId: number; itemId: string }[];
  /** Nicht gespeichert, wartet auf Entscheidung. */
  warnings: SaveWarning[];
  /** Bricht ab; spätere Register bleiben ungesendet. */
  failure: RegisterNotice | null;
  photoCount: number;
  photoWarning: string | null;
}

type SendResult =
  | { kind: 'saved'; readingId: number }
  | { kind: 'warning'; text: string }
  | { kind: 'failure'; text: string }
  /** `sent`: Nur die Antwort fehlt, der Stand kann angekommen sein. */
  | { kind: 'offline'; sent: boolean };

type PhotoResult = Pick<SaveOutcome, 'photoCount' | 'photoWarning'>;

const NO_PHOTOS: PhotoResult = { photoCount: 0, photoWarning: null };

const isOutdated = (input: SaveInput): boolean => input.isCurrent?.() === false;

async function sendReading(input: SaveInput, entry: ReadingEntry): Promise<SendResult> {
  const acknowledged = input.acknowledged.get(entry.registerId) === 'server';
  // Vor dem Senden gefragt: Danach kann das Netz gerade deshalb weg sein.
  const sent = navigator.onLine;
  try {
    const reading = await api.post<ReadingRead>('/readings', {
      register_id: entry.registerId,
      value: entry.value,
      reading_at: input.readingAt,
      note: input.note,
      acknowledge_warnings: acknowledged,
    });
    return { kind: 'saved', readingId: reading.id };
  } catch (err) {
    if (err instanceof NetworkError) return { kind: 'offline', sent };
    const warned = !acknowledged && err instanceof ApiError && isPlausibilityWarning(err);
    return {
      kind: warned ? 'warning' : 'failure',
      text: errorMessage(err, 'Konnte Eintrag nicht speichern.'),
    };
  }
}

/** Scheitert das Verkleinern, bleibt das Original; der Server rechnet selbst klein. */
function compressPhotos(photos: File[]): Promise<File[]> {
  return Promise.all(photos.map((photo) => compressImage(photo).catch(() => photo)));
}

/** Läuft NACH den Ständen: Scheitert ein Foto, bleibt der Stand erhalten. */
async function uploadPhotos(input: SaveInput, saved: SaveOutcome['saved']): Promise<PhotoResult> {
  const { photos } = input;
  if (photos.length === 0 || saved.length === 0 || isOutdated(input)) return NO_PHOTOS;
  // Nur Rückfall: Das Backend bevorzugt die Position aus dem Foto (EXIF).
  const gps = await tryGetDeviceLocation();
  const files = await compressPhotos(photos);
  let photoCount = 0;
  for (const { readingId } of saved) {
    for (const file of files) {
      if (isOutdated(input)) return { photoCount, photoWarning: null };
      const form = new FormData();
      form.append('photo', file);
      if (gps) {
        form.append('gps_lat', String(gps.lat));
        form.append('gps_lon', String(gps.lon));
      }
      try {
        await api.upload<ReadingRead>(`/readings/${readingId}/photos`, form, 'POST');
        photoCount += 1;
      } catch (err) {
        const reason = errorMessage(err, 'Übertragung fehlgeschlagen.');
        return {
          photoCount,
          photoWarning: `Foto konnte nicht hochgeladen werden (${reason}). Du kannst es später im Bearbeiten-Dialog nachreichen.`,
        };
      }
    }
  }
  const photoWarning = gps
    ? null
    : 'Foto hochgeladen, aber kein Standort verfügbar (Browser-Standort verweigert oder kein GPS im Foto).';
  return { photoCount, photoWarning };
}

/** Ohne Server kann nur der letzte bekannte Stand warnen. */
function belowLastKnown(input: SaveInput, entry: ReadingEntry): SaveWarning | null {
  if (input.acknowledged.has(entry.registerId)) return null;
  const last = input.lastKnown.get(entry.registerId) ?? null;
  if (last === null || !(Number(entry.value) < Number(last))) return null;
  return {
    registerId: entry.registerId,
    text: `Wert liegt unter dem letzten bekannten Stand (${formatDe(last)} ${entry.unit}).`,
    source: 'offline',
  };
}

/** `null`: Der Vorgang ist überholt, nichts eingereiht. */
async function enqueue(
  input: SaveInput,
  entries: ReadingEntry[],
  sentId: number | null,
): Promise<EnqueueResult | null> {
  const files = await compressPhotos(input.photos);
  const gps = files.length > 0 ? await tryGetDeviceLocation() : null;
  if (isOutdated(input)) return null;
  return enqueueGroup({
    userId: input.userId,
    readings: entries.map((entry) => ({
      registerId: entry.registerId,
      mpName: input.mpName,
      registerLabel: entry.label,
      registerUnit: entry.unit,
      obisCode: entry.obisCode,
      value: entry.value,
      readingAt: input.readingAt,
      note: input.note,
      maybeArrived: entry.registerId === sentId,
    })),
    photos: files.map((blob) => ({ blob, gpsLat: gps?.lat ?? null, gpsLon: gps?.lon ?? null })),
  });
}

function offlinePhotoWarning(
  input: SaveInput,
  saved: SaveOutcome['saved'],
  photosDropped: boolean,
): string | null {
  if (photosDropped) return 'Speicher voll — Fotos konnten nicht offline gesichert werden.';
  if (saved.length === 0 || input.photos.length === 0) return null;
  return 'Fotos werden an die offline gespeicherten Einträge angehängt — bei den bereits online gespeicherten ggf. im Bearbeiten-Dialog nachreichen.';
}

/**
 * Server weg: `rest` einreihen. Beim Synchronisieren entscheidet wieder der
 * Server, deshalb geht auch Bestätigtes ohne `acknowledge_warnings` hinein.
 * `sentId`: Register, dessen Antwort verloren ging; die übrigen sind nie gesendet.
 */
async function queueRest(
  input: SaveInput,
  rest: ReadingEntry[],
  sent: Pick<SaveOutcome, 'saved' | 'warnings'>,
  sentId: number | null,
): Promise<SaveOutcome> {
  const notices = rest.flatMap((entry) => belowLastKnown(input, entry) ?? []);
  const held = new Set(notices.map(({ registerId }) => registerId));
  const toQueue = rest.filter(({ registerId }) => !held.has(registerId));
  const base = { saved: sent.saved, queued: [], warnings: [...sent.warnings, ...notices] };

  const [firstToQueue] = toQueue;
  if (firstToQueue === undefined) {
    return { ...base, failure: null, ...(await uploadPhotos(input, sent.saved)) };
  }
  let result: EnqueueResult | null;
  try {
    result = await enqueue(input, toQueue, sentId);
  } catch (err) {
    console.error('Warteschlange nicht nutzbar', err);
    const failure = {
      registerId: firstToQueue.registerId,
      text: 'Server nicht erreichbar, und der Stand konnte nicht offline gesichert werden.',
    };
    return { ...base, failure, ...(await uploadPhotos(input, sent.saved)) };
  }
  if (result === null) return { ...base, failure: null, ...NO_PHOTOS };
  const { itemIds, photosDropped } = result;
  for (const { registerId } of toQueue) input.onStored?.(registerId);
  return {
    ...base,
    queued: toQueue.flatMap(({ registerId }, index) => {
      const itemId = itemIds[index];
      return itemId === undefined ? [] : [{ registerId, itemId }];
    }),
    failure: null,
    photoCount: 0,
    photoWarning: offlinePhotoWarning(input, sent.saved, photosDropped),
  };
}

export async function saveReadings(input: SaveInput): Promise<SaveOutcome> {
  const saved: SaveOutcome['saved'] = [];
  const warnings: SaveWarning[] = [];
  let failure: RegisterNotice | null = null;
  for (const [index, entry] of input.entries.entries()) {
    if (isOutdated(input)) break;
    const { registerId } = entry;
    const result = await sendReading(input, entry);
    if (result.kind === 'offline') {
      const sentId = result.sent ? registerId : null;
      return queueRest(input, input.entries.slice(index), { saved, warnings }, sentId);
    }
    if (result.kind === 'failure') {
      failure = { registerId, text: result.text };
      break;
    }
    if (result.kind === 'warning') {
      warnings.push({ registerId, text: result.text, source: 'server' });
    } else {
      saved.push({ registerId, readingId: result.readingId });
      input.onStored?.(registerId);
    }
  }
  const photos = await uploadPhotos(input, saved);
  return { saved, queued: [], warnings, failure, ...photos };
}
