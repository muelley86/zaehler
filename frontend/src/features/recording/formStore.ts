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

import { clearRecordSession, readDraft, writeDraft } from './recordDraft';
import type { ReadingTime } from './recordDraft';
import { NO_MESSAGES, storedMessage } from './saveMessages';
import type { Messages, StoredReading } from './saveMessages';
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
  /** Fertiges Erfassen, das noch keine Ansicht abgeholt hat (`takeFinished`). */
  finished: StoredReading[];
  /** Gesendeter Zeitpunkt, solange gespeichert wird. */
  sentInput: string | null;
  /** Speichern läuft; das Formular ist gesperrt. */
  saving: boolean;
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
/** Laufende Speichervorgänge. */
const runs = new Map<string, SaveRun & { userId: number }>();
const listeners = new Set<() => void>();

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
    finished: [],
    sentInput: null,
    saving: false,
  };
}

/** Neuer Tag: Eingaben, Fotos und Warnungen verfallen, Gesichertes nicht. */
function reopenForm(key: FormKey, { stored, finished }: FormState): FormState {
  return { ...openForm(key), stored, finished };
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
    writeDraft(key.userId, key.mpId, { values, note, time: storedTimeOf(form) }, day);
  }
  emit();
}

const isOutdated = (form: FormState): boolean => !form.saving && form.day !== todayIso();

/** Öffnet das Formular beim ersten Lesen; danach immer dasselbe Objekt. */
export function readForm(key: FormKey): FormState {
  const id = idOf(key);
  const known = forms.get(id);
  // Ein angezeigtes Formular vom Vortag erneuert erst `renewForm` oder eine Eingabe.
  if (known && (watchers.has(id) || !isOutdated(known))) return known;
  const form = known ? reopenForm(key, known) : openForm(key);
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

/** Eingabe des Benutzers. Die erste an einem neuen Tag verwirft die gestrigen. */
export function editForm(key: FormKey, change: Change): void {
  const current = readForm(key);
  const form = isOutdated(current) ? reopenForm(key, current) : current;
  const next = { ...form, ...change(form) };
  write(key, { ...next, warnings: validWarnings(form, next) });
}

/** Meldung ohne Speichern; lässt auch gestrige Eingaben stehen. */
export function showMessages(key: FormKey, messages: Messages): void {
  write(key, { ...readForm(key), messages });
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
}

/** Tab über Nacht offen: Die Eingabe von gestern gilt nicht mehr. `true`, wenn sie verfiel. */
export function renewForm(key: FormKey): boolean {
  const form = readForm(key);
  if (!isOutdated(form)) return false;
  write(key, reopenForm(key, form));
  return true;
}

/**
 * Beendet ein Erfassen, von dem etwas gesichert und in keinem der Register mehr
 * ein Wert offen ist. Das nächste beginnt leer und mit „jetzt“.
 */
export function finishIfDone(key: FormKey, registerIds: number[]): boolean {
  const form = readForm(key);
  const open = registerIds.some((id) => (form.values[id] ?? '').trim() !== '');
  if (form.saving || form.stored.length === 0 || open) return false;
  write(key, {
    ...form,
    values: {},
    time: { kind: 'now' },
    note: '',
    photos: [],
    // Ein Fehlschlag am geleerten Feld ist erledigt.
    messages: {
      ...form.messages,
      error: null,
      success: form.messages.success ?? storedMessage(form.stored),
    },
    warnings: [],
    stored: [],
    finished: [...form.finished, ...form.stored],
  });
  return true;
}

/** Holt das fertige Erfassen ab; jeder weitere Aufruf liefert eine leere Liste. */
export function takeFinished(key: FormKey): StoredReading[] {
  const form = readForm(key);
  if (form.finished.length > 0) write(key, { ...form, finished: [] });
  return form.finished;
}

const isPending = ({ warnings, stored, finished }: FormState): boolean =>
  warnings.length + stored.length + finished.length > 0;

/**
 * Meldet eine Ansicht an. Mit der letzten geht das Formular, außer es speichert
 * noch oder wartet auf eine Entscheidung; sonst gilt wieder der Entwurf.
 */
export function watchForm(key: FormKey): () => void {
  const id = idOf(key);
  watchers.set(id, (watchers.get(id) ?? 0) + 1);
  return () => {
    const left = (watchers.get(id) ?? 1) - 1;
    if (left > 0) {
      watchers.set(id, left);
      return;
    }
    watchers.delete(id);
    const form = forms.get(id);
    if (!runs.has(id) && form && !isPending(form)) forms.delete(id);
  };
}

/** Bewusstes Abmelden: offene Formulare, laufendes Speichern und alles Gemerkte löschen. */
export function clearRecordForms(userId: number): void {
  for (const entries of [forms, runs]) {
    for (const id of entries.keys()) {
      if (id.startsWith(`${userId}:`)) entries.delete(id);
    }
  }
  clearRecordSession(userId);
}

export function resetRecordFormsForTests(): void {
  for (const entries of [forms, watchers, runs]) entries.clear();
}
