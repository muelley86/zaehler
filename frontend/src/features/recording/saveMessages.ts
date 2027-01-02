/** Meldungen zum Ergebnis eines Speichervorgangs. */

import { formatDateTimeDe } from '@/lib/format';

import type { SaveOutcome } from './saveReadings';

export interface Messages {
  error: string | null;
  success: string | null;
  photoWarning: string | null;
}

export const NO_MESSAGES: Messages = { error: null, success: null, photoWarning: null };

/** Ein gesicherter Stand: online mit `readingId`, offline mit `itemId`. */
export interface StoredReading {
  registerId: number;
  label: string;
  readingAt: string;
  readingId: number | null;
  itemId: string | null;
}

const joinTexts = (texts: (string | null)[]): string | null =>
  [...new Set(texts.filter((text) => text !== null))].join(' ') || null;

function queuedMessage(queued: number, saved: number): string {
  const text =
    queued === 1
      ? '1 Stand offline gespeichert — wird synchronisiert, sobald der Server erreichbar ist.'
      : `${queued} Stände offline gespeichert — werden synchronisiert, sobald der Server erreichbar ist.`;
  return saved > 0 ? `${saved} direkt gespeichert; ${text}` : text;
}

function savedMessage(saved: StoredReading[], photosAttached: number): string {
  const [first] = saved;
  const sameTime = saved.every(({ readingAt }) => readingAt === first?.readingAt);
  const when = first && sameTime ? ` (${formatDateTimeDe(first.readingAt)})` : '';
  const text =
    saved.length === 1 ? '1 Stand gespeichert.' : `${saved.length} Stände gespeichert${when}.`;
  if (photosAttached === 0) return text;
  return `${text} ${photosAttached === 1 ? 'Foto' : `${photosAttached} Fotos`} angehängt.`;
}

/** Was insgesamt gesichert ist. */
export function storedMessage(stored: StoredReading[], photosAttached = 0): string {
  const saved = stored.filter(({ readingId }) => readingId !== null);
  const queued = stored.length - saved.length;
  return queued > 0 ? queuedMessage(queued, saved.length) : savedMessage(saved, photosAttached);
}

interface SaveSummary {
  /** Ergebnis des letzten Durchgangs. */
  outcome: SaveOutcome;
  /** Gesichertes aus allen Durchgängen dieses Erfassens. */
  stored: StoredReading[];
  /** Foto-Hinweis aus den Durchgängen davor. */
  earlierPhotoWarning: string | null;
  /** Fotos, die in diesem Erfassen an einem Stand hängen. */
  photosAttached: number;
}

/** Ein Erfassen besteht aus einem Durchgang und je Warnung oder Fehlschlag einem weiteren. */
export function messagesOf(summary: SaveSummary): Messages {
  const { outcome, stored } = summary;
  const photoWarning = joinTexts([summary.earlierPhotoWarning, outcome.photoWarning]);
  if (outcome.failure !== null) {
    const online = stored.filter(({ readingId }) => readingId !== null);
    const labels = [...new Set(online.map(({ label }) => label))];
    const done = labels.length > 0 ? ` — Bereits gespeichert: ${labels.join(', ')}.` : '';
    const success = stored.length > online.length ? storedMessage(stored) : null;
    return { error: `${outcome.failure.text}${done}`, success, photoWarning };
  }
  if (stored.length === 0) {
    // Was eine Warnung zurückhält, meldet das Formular selbst.
    return outcome.warnings.length > 0
      ? NO_MESSAGES
      : { ...NO_MESSAGES, error: 'Nichts gespeichert.' };
  }
  return { error: null, success: storedMessage(stored, summary.photosAttached), photoWarning };
}
