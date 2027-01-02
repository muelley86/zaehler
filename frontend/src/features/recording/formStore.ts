/**
 * Zustand der Erfassungsformulare je Benutzer und Messstelle, außerhalb der
 * Komponente: Ein laufendes Speichern übersteht so das Verlassen der Seite, und
 * eine neue Instanz sieht es, statt den Wert aus dem Entwurf noch einmal zu
 * senden. Jede Änderung schreibt auch den Entwurf (`recordDraft`).
 *
 * Ein Erfassen kann mehrere Durchgänge brauchen (Warnung, Fehlschlag). Solange
 * etwas offen ist, bleibt das Formular auch ohne Ansicht stehen.
 */

import { todayIso } from '@/lib/format';

import { deliveryDraft, hasDeliveryInput, openDelivery } from './deliveryState';
import type { DeliveryState } from './deliveryState';
import { clearRecordSession, isBlank, readDraft, writeDraft } from './recordDraft';
import type { ReadingTime } from './recordDraft';
import { markSaved } from './round';
import { NO_MESSAGES, storedMessage } from './saveMessages';
import type { Messages, StoredReading } from './saveMessages';
import { clearStored } from './savedMarks';
import type { SaveWarning } from './saveReadings';

export interface FormKey {
  userId: number | null;
  mpId: number;
}

/** Zurückgehaltener Stand samt dem Zeitpunkt (datetime-local), zu dem gewarnt wurde. */
export interface OpenWarning extends SaveWarning {
  input: string;
}

export interface FormState {
  /** Tag, an dem das Formular geöffnet wurde: Eingaben gelten nur an ihm. */
  day: string;
  values: Record<number, string>;
  time: ReadingTime;
  note: string;
  photos: File[];
  messages: Messages;
  /** Wartet auf „Trotzdem speichern“ oder eine Korrektur. */
  warnings: OpenWarning[];
  /** In diesem Erfassen schon gesichert, über alle Durchgänge. */
  stored: StoredReading[];
  /** Fotos, die in diesem Erfassen schon an einem Stand hängen. */
  attached: File[];
  /** Fertiges Erfassen, bis die Ansicht es abholt (`takeFinished`). */
  finished: StoredReading[];
  /** Gesendeter Zeitpunkt, solange gespeichert wird. */
  sentInput: string | null;
  /** Speichern läuft; das Formular ist gesperrt. */
  saving: boolean;
  /** Gezeigt wird der Stand oder die Lieferung; beide behalten ihre Eingaben. */
  mode: 'reading' | 'delivery';
  delivery: DeliveryState;
}

type Change = (form: FormState) => Partial<FormState>;

/** Ein Speichervorgang; nach Abmelden oder Benutzerwechsel ist er überholt. */
export interface SaveRun {
  isCurrent: () => boolean;
  /** Wirkungslos, sobald der Vorgang überholt ist. */
  update: (change: Change) => void;
  finish: (result: Partial<FormState>) => void;
}

const forms = new Map<string, FormState>();
/** Anzahl der Ansichten je Formular. */
const watchers = new Map<string, number>();
/** Formulare, die gerade zwischen Seite und Spalte umziehen. */
const moving = new Set<string>();
/** Formulare, die der Benutzer seit dem Laden der App schon verlassen hat. */
const left = new Set<string>();
/** Laufende Speichervorgänge. */
const runs = new Map<string, SaveRun & { userId: number }>();
const listeners = new Set<() => void>();
/** Begonnene Speichervorgänge je Formular, auch nachdem es verworfen wurde. */
const saveCounts = new Map<string, number>();
/** Laufende „Rückgängig“. */
const guards = new Set<{ userId: number | null }>();

const idOf = ({ userId, mpId }: FormKey): string => `${userId}:${mpId}`;

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeForms(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function openForm({ userId, mpId }: FormKey): FormState {
  const day = todayIso();
  const draft = userId === null ? null : readDraft(userId, mpId, day);
  return {
    day,
    values: draft?.values ?? {},
    time: draft?.time ?? { kind: 'now' },
    note: draft?.note ?? '',
    photos: [],
    messages: NO_MESSAGES,
    warnings: [],
    stored: [],
    attached: [],
    finished: [],
    sentInput: null,
    saving: false,
    mode: draft?.delivery && isBlank(draft.values) ? 'delivery' : 'reading',
    delivery: openDelivery(draft?.delivery),
  };
}

/**
 * Während des Sendens steht „jetzt“ als fester Zeitpunkt im Entwurf: Nach einem
 * Neuladen trifft ein zweites Senden denselben, und der Server erkennt es als doppelt.
 */
function storedTimeOf({ time, saving, sentInput }: FormState): ReadingTime {
  return saving && time.kind === 'now' && sentInput !== null
    ? { kind: 'at', input: sentInput }
    : time;
}

function write(key: FormKey, form: FormState): void {
  forms.set(idOf(key), form);
  if (key.userId !== null) {
    const { values, note, day } = form;
    const delivery = deliveryDraft(form.delivery);
    const draft = { values, note, time: storedTimeOf(form), delivery };
    writeDraft(key.userId, key.mpId, draft, day);
  }
  emit();
}

const isSending = (form: FormState): boolean => form.saving || form.delivery.saving;

const isOutdated = (form: FormState): boolean => !isSending(form) && form.day !== todayIso();

/** Öffnet das Formular beim ersten Lesen; danach immer dasselbe Objekt. */
export function readForm(key: FormKey): FormState {
  const id = idOf(key);
  const known = forms.get(id);
  // Ein angezeigtes Formular vom Vortag erneuert erst `renewForm` oder eine Eingabe.
  if (known && (watchers.has(id) || !isOutdated(known))) return known;
  const form = openForm(key);
  forms.set(id, form);
  return form;
}

/** Eine Warnung gilt für genau den Wert und den Zeitpunkt, zu denen sie kam. */
function validWarnings(before: FormState, after: FormState): OpenWarning[] {
  if (after.time !== before.time) return [];
  return after.warnings.filter(
    ({ registerId }) => after.values[registerId] === before.values[registerId],
  );
}

/**
 * Eingabe des Benutzers; die alte Erfolgsmeldung gilt ihr nicht mehr. Die erste
 * an einem neuen Tag verwirft das gestrige Erfassen.
 */
export function editForm(key: FormKey, change: Change): void {
  const current = readForm(key);
  const form = isOutdated(current) ? openForm(key) : current;
  const next = { ...form, ...change(form) };
  write(key, {
    ...next,
    messages: { ...next.messages, success: null },
    warnings: validWarnings(form, next),
  });
}

/** Ohne Eingabe des Benutzers; lässt auch gestrige Eingaben stehen. */
export function updateForm(key: FormKey, change: Change): void {
  const form = readForm(key);
  write(key, { ...form, ...change(form) });
}

export const showMessages = (key: FormKey, messages: Messages): void =>
  updateForm(key, () => ({ messages }));

/** Ein Teil der Register ist gesichert, am Rest wartet noch ein Wert. */
export const isHalfSaved = (key: FormKey): boolean =>
  (forms.get(idOf(key))?.stored.length ?? 0) > 0;

/** Alle halb gespeicherten Messstellen des Benutzers von heute. */
export const halfSavedIds = (userId: number | null): number[] =>
  [...forms].flatMap(([id, form]) => {
    const isOwn = id.startsWith(`${userId}:`);
    return isOwn && form.stored.length > 0 && !isOutdated(form) ? [Number(id.split(':')[1])] : [];
  });

/** Ein Erfassen läuft: etwas ist gesichert oder unterwegs und noch nicht abgeholt. */
export function isInProgress(key: FormKey): boolean {
  const form = forms.get(idOf(key));
  return form !== undefined && (form.saving || form.stored.length + form.finished.length > 0);
}

/** Eingaben, Fotos, offene Warnungen oder ein laufendes Speichern, auch ohne Ansicht. */
export function hasUnsaved(key: FormKey): boolean {
  const { userId, mpId } = key;
  const form = forms.get(idOf(key));
  if (!form || isOutdated(form)) {
    return userId !== null && readDraft(userId, mpId, todayIso()) !== null;
  }
  const { values, note, photos, warnings, delivery } = form;
  const filled = !isBlank(values) || note.trim() !== '' || photos.length + warnings.length > 0;
  return filled || hasDeliveryInput(delivery) || delivery.saving || isInProgress(key);
}

export const isSaving = (key: FormKey): boolean => forms.get(idOf(key))?.saving ?? false;

export const saveCount = (key: FormKey): number => saveCounts.get(idOf(key)) ?? 0;

/** Ohne Ansicht hört niemand mehr auf das Ergebnis. */
export const isWatched = (key: FormKey): boolean => watchers.has(idOf(key));

/** Wie `SaveRun`: nach Abmelden oder Benutzerwechsel überholt. `end` gibt ihn frei. */
export function userGuard(userId: number | null) {
  const guard = { userId };
  guards.add(guard);
  return { isCurrent: () => guards.has(guard), end: () => void guards.delete(guard) };
}

/** Sperrt das Formular; der feste Zeitpunkt steht danach im Entwurf. */
export function beginSave(key: FormKey & { userId: number }, sentInput: string): SaveRun {
  const id = idOf(key);
  const isCurrent = () => runs.get(id) === run;
  const update = (change: Change) => {
    if (!isCurrent()) return;
    const form = readForm(key);
    write(key, { ...form, ...change(form) });
  };
  const finish = (result: Partial<FormState>) => {
    if (!isCurrent()) return;
    update(() => ({ ...result, saving: false, sentInput: null }));
    runs.delete(id);
  };
  const run = { userId: key.userId, isCurrent, update, finish };
  runs.set(id, run);
  saveCounts.set(id, saveCount(key) + 1);
  update(() => ({ saving: true, sentInput, messages: NO_MESSAGES }));
  return run;
}

/**
 * Nach einem Benutzerwechsel gälte für den Rest ein fremdes Cookie. Was noch
 * nicht bestätigt ist, steht weiter im Entwurf des bisherigen Benutzers.
 */
export function endSavesOfOthers(userId: number | null): void {
  for (const [id, run] of runs) {
    if (run.userId === userId) continue;
    runs.delete(id);
    forms.delete(id);
  }
  for (const [id, form] of forms) {
    if (form.delivery.saving && !id.startsWith(`${userId}:`)) forms.delete(id);
  }
  for (const guard of guards) {
    if (guard.userId !== userId) guards.delete(guard);
  }
}

/** Tab über Nacht offen: Die Eingabe von gestern gilt nicht mehr. `true`, wenn sie verfiel. */
export function renewForm(key: FormKey): boolean {
  if (!isOutdated(readForm(key))) return false;
  write(key, openForm(key));
  return true;
}

/** Beginnt leer und mit „jetzt“; nur die Meldung bleibt stehen. */
function completeForm(form: FormState, finished: StoredReading[]): FormState {
  const { messages, stored, attached } = form;
  return {
    ...form,
    day: todayIso(),
    values: {},
    time: { kind: 'now' },
    note: '',
    photos: [],
    // Ein Fehlschlag am geleerten Feld ist erledigt.
    messages: {
      ...messages,
      error: null,
      success: messages.success ?? storedMessage(stored, attached.length),
    },
    warnings: [],
    stored: [],
    attached: [],
    finished,
  };
}

/**
 * Beendet ein Erfassen, von dem etwas gesichert und in keinem der Register mehr
 * ein Wert offen ist. Abgeholt wird es nur von einer offenen Ansicht und am
 * selben Tag: Ein spätes `onSaved` ließe den Rundgang die Messstelle gleich
 * wieder verlassen.
 */
export function finishIfDone(key: FormKey, registerIds: number[]): boolean {
  const form = readForm(key);
  const open = registerIds.some((id) => (form.values[id] ?? '').trim() !== '');
  if (form.saving || form.stored.length === 0 || open) return false;
  const seen = watchers.has(idOf(key)) && !isOutdated(form);
  write(key, completeForm(form, seen ? form.stored : []));
  if (key.userId !== null) markSaved(key.userId, key.mpId);
  return true;
}

export interface Finished {
  stored: StoredReading[];
  /** Erfolgsmeldung; ab jetzt zeigt sie die Ansicht, nicht mehr das Formular. */
  message: string;
}

/** Holt das fertige Erfassen ab; jeder weitere Aufruf liefert `null`. */
export function takeFinished(key: FormKey): Finished | null {
  const form = readForm(key);
  const { finished: stored, messages } = form;
  if (stored.length === 0) return null;
  write(key, { ...form, finished: [], messages: { ...messages, success: null } });
  return { stored, message: messages.success ?? storedMessage(stored) };
}

/** Nach „Rückgängig“ stimmen die Hinweise zum Gespeicherten nicht mehr. */
export function forgetReport(key: FormKey): void {
  const form = readForm(key);
  const messages = { ...form.messages, success: null, photoWarning: null };
  write(key, { ...form, messages });
}

/**
 * Die letzte Ansicht ist weg: Nur ein Erfassen, von dem noch etwas offen ist,
 * bleibt stehen. Sonst gilt wieder der Entwurf.
 */
function releaseForm(key: FormKey): void {
  const id = idOf(key);
  const form = forms.get(id);
  if (!form || isSending(form)) return;
  const halfDone = form.stored.length > 0;
  if (form.warnings.length > 0 || (halfDone && !isBlank(form.values))) return;
  // Feld geleert und gegangen: still abschließen, auch Notiz und Entwurf.
  if (halfDone) {
    write(key, completeForm(form, []));
    if (key.userId !== null) markSaved(key.userId, key.mpId);
  }
  forms.delete(id);
}

/**
 * Das angezeigte Formular zieht auf die andere Seite von 1200 px um: Die alte Ansicht
 * verwirft es beim Gehen nicht, sonst wären Fotos und Zeitpunkt weg.
 */
export function keepForm(key: FormKey): void {
  const id = idOf(key);
  if (watchers.has(id)) moving.add(id);
}

/** `true` nach „Zurück“ aus dem Formular, `false` nach einem Neuladen. */
export const wasLeft = (key: FormKey): boolean => left.has(idOf(key));

/** Meldet eine Ansicht an. */
export function watchForm(key: FormKey): () => void {
  const id = idOf(key);
  watchers.set(id, (watchers.get(id) ?? 0) + 1);
  return () => {
    const others = (watchers.get(id) ?? 1) - 1;
    if (others > 0) {
      watchers.set(id, others);
      return;
    }
    watchers.delete(id);
    if (moving.delete(id)) return;
    left.add(id);
    releaseForm(key);
  };
}

/** Bewusstes Abmelden: offene Formulare, laufendes Speichern und alles Gemerkte löschen. */
export function clearRecordForms(userId: number): void {
  for (const entries of [forms, runs]) {
    for (const id of entries.keys()) {
      if (id.startsWith(`${userId}:`)) entries.delete(id);
    }
  }
  for (const guard of guards) {
    if (guard.userId === userId) guards.delete(guard);
  }
  clearStored(userId);
  clearRecordSession(userId);
}

export function resetRecordFormsForTests(): void {
  clearStored(null);
  for (const entries of [forms, watchers, moving, left, runs, saveCounts, guards]) entries.clear();
}
