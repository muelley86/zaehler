/** Meldungen zum Ergebnis eines Speichervorgangs. */

import { formatDateTimeDe } from '@/lib/format';

import type { SaveInput, SaveOutcome } from './saveReadings';

export interface Messages {
  error: string | null;
  success: string | null;
  photoWarning: string | null;
}

export const NO_MESSAGES: Messages = { error: null, success: null, photoWarning: null };

const joinTexts = (texts: (string | null)[]): string | null =>
  [...new Set(texts.filter((text) => text !== null))].join(' ') || null;

function queuedMessage(queued: number, saved: number): string {
  const text =
    queued === 1
      ? '1 Stand offline gespeichert — wird synchronisiert, sobald der Server erreichbar ist.'
      : `${queued} Stände offline gespeichert — werden synchronisiert, sobald der Server erreichbar ist.`;
  return saved > 0 ? `${saved} direkt gespeichert; ${text}` : text;
}

function savedMessage(saved: number, photoCount: number, input: SaveInput): string {
  const text =
    saved === 1
      ? '1 Stand gespeichert.'
      : `${saved} Stände gespeichert (${formatDateTimeDe(input.readingAt)}).`;
  if (photoCount === 0) return text;
  return `${text} ${input.photos.length === 1 ? 'Foto' : `${input.photos.length} Fotos`} angehängt.`;
}

/** Ein Speichervorgang besteht aus einem Aufruf und je Rückfrage einem weiteren. */
export function messagesOf(outcomes: SaveOutcome[], input: SaveInput): Messages {
  const saved = outcomes.flatMap((outcome) => outcome.saved);
  const queued = outcomes.flatMap((outcome) => outcome.queued);
  const photoCount = outcomes.reduce((sum, outcome) => sum + outcome.photoCount, 0);
  const photoWarning = joinTexts(outcomes.map((outcome) => outcome.photoWarning));
  const reason = joinTexts(outcomes.map((outcome) => outcome.failure?.text ?? null));
  const offline = queued.length > 0 ? queuedMessage(queued.length, saved.length) : null;
  if (reason !== null) {
    const labels = input.entries
      .filter((entry) => saved.some(({ registerId }) => registerId === entry.registerId))
      .map(({ label }) => label);
    const done = labels.length > 0 ? ` — Bereits gespeichert: ${labels.join(', ')}.` : '';
    return { error: `${reason}${done}`, success: offline, photoWarning };
  }
  if (offline !== null) return { error: null, success: offline, photoWarning };
  if (saved.length === 0) return { ...NO_MESSAGES, error: 'Nichts gespeichert.' };
  return { error: null, success: savedMessage(saved.length, photoCount, input), photoWarning };
}
