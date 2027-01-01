/**
 * Zustand der Erfassungsformulare je Benutzer und Messstelle, außerhalb der
 * Komponente: Ein laufendes Speichern übersteht so das Verlassen der Seite, und
 * eine neue Instanz sieht es, statt den Wert aus dem Entwurf noch einmal zu
 * senden. Jede Änderung schreibt auch den Entwurf (`recordDraft`).
 */

import { nowForInput, todayIso } from '@/lib/format';

import { clearRecordSession, readDraft, writeDraft } from './recordDraft';
import type { ReadingTime } from './recordDraft';
import { lastCompletedMonth, readingInput } from './readingTime';
import { NO_MESSAGES } from './saveMessages';
import type { Messages } from './saveMessages';

export interface FormKey {
  userId: number | null;
  mpId: number;
}

export interface FormState {
  /** Tag, an dem das Formular geöffnet wurde: Eingaben gelten nur an ihm. */
  day: string;
  /** Angezeigter Zeitpunkt, solange der Benutzer keinen eigenen wählt. */
  openedAt: string;
  values: Record<number, string>;
  historical: boolean;
  /** Selbst gewählter Zeitpunkt; null = unverändert. */
  ownInput: string | null;
  month: string;
  note: string;
  photos: File[];
  messages: Messages;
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

type SaveResult = Pick<FormState, 'day' | 'messages' | 'photos'>;

const forms = new Map<string, FormState>();
/** Anzahl der Ansichten je Formular. */
const watchers = new Map<string, number>();
/** Laufende Speichervorgänge. */
const runs = new Map<string, SaveRun & { userId: number }>();
/** Ergebnisse, die noch niemand gesehen hat. */
const results = new Map<string, SaveResult>();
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
  const openedAt = nowForInput();
  const day = openedAt.slice(0, 10);
  const draft = userId === null ? null : readDraft(userId, mpId, day);
  const time = draft?.time ?? { kind: 'now' };
  return {
    day,
    openedAt,
    values: draft?.values ?? {},
    historical: time.kind === 'monthEnd',
    ownInput: time.kind === 'at' ? time.input : null,
    month: time.kind === 'monthEnd' ? time.month : lastCompletedMonth(),
    note: draft?.note ?? '',
    photos: [],
    messages: NO_MESSAGES,
    saving: false,
  };
}

export function timeOf({ historical, month, ownInput }: FormState): ReadingTime {
  if (historical) return { kind: 'monthEnd', month };
  return ownInput === null ? { kind: 'now' } : { kind: 'at', input: ownInput };
}

/**
 * Während des Sendens steht „jetzt“ als fester Zeitpunkt im Entwurf: Nach einem
 * Neuladen trifft ein zweites Senden denselben, und der Server erkennt es als doppelt.
 */
function storedTimeOf(form: FormState): ReadingTime {
  const time = timeOf(form);
  return form.saving && time.kind === 'now'
    ? { kind: 'at', input: readingInput(time, form.openedAt) }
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

/**
 * Öffnet das Formular beim ersten Lesen; danach immer dasselbe Objekt. Ein noch
 * nicht gesehenes Ergebnis kommt dazu, der Zeitpunkt ist frisch.
 */
export function readForm(key: FormKey): FormState {
  const id = idOf(key);
  const known = forms.get(id);
  if (known) return known;
  const opened = openForm(key);
  const result = results.get(id);
  results.delete(id);
  const form = result?.day === opened.day ? { ...opened, ...result } : opened;
  forms.set(id, form);
  return form;
}

const isOutdated = (form: FormState): boolean => !form.saving && form.day !== todayIso();

/** Eingabe des Benutzers. Die erste an einem neuen Tag verwirft die gestrigen. */
export function editForm(key: FormKey, change: Change): void {
  const current = readForm(key);
  const form = isOutdated(current) ? openForm(key) : current;
  write(key, { ...form, ...change(form) });
}

/** Meldung ohne Speichern; lässt auch gestrige Eingaben stehen. */
export function showMessages(key: FormKey, messages: Messages): void {
  write(key, { ...readForm(key), messages });
}

/** Sperrt das Formular; der feste Zeitpunkt steht danach im Entwurf. */
export function beginSave(key: FormKey & { userId: number }): SaveRun {
  const id = idOf(key);
  const isCurrent = () => runs.get(id) === run;
  const update = (change: Change) => {
    if (!isCurrent()) return;
    const form = readForm(key);
    write(key, { ...form, ...change(form) });
  };
  const finish = (result: Partial<FormState>) => {
    if (!isCurrent()) return;
    update(() => ({ ...result, saving: false }));
    runs.delete(id);
    if (watchers.has(id)) return;
    // Niemand sieht zu: Beim Wiederöffnen gilt der Entwurf mit frischem „jetzt“.
    const { day, messages, photos } = readForm(key);
    results.set(id, { day, messages, photos });
    forms.delete(id);
  };
  const run = { userId: key.userId, isCurrent, update, finish };
  runs.set(id, run);
  update(() => ({ saving: true, messages: NO_MESSAGES }));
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

/** Tab über Nacht offen: Die Eingabe von gestern gilt nicht mehr. */
export function renewForm(key: FormKey): void {
  if (isOutdated(readForm(key))) write(key, openForm(key));
}

/** Meldet eine Ansicht an. Mit der letzten geht das Formular, außer es speichert noch. */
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
    if (!runs.has(id)) forms.delete(id);
  };
}

/** Bewusstes Abmelden: offene Formulare, laufendes Speichern und alles Gemerkte löschen. */
export function clearRecordForms(userId: number): void {
  for (const entries of [forms, runs, results]) {
    for (const id of entries.keys()) {
      if (id.startsWith(`${userId}:`)) entries.delete(id);
    }
  }
  clearRecordSession(userId);
}

export function resetRecordFormsForTests(): void {
  for (const entries of [forms, watchers, runs, results]) entries.clear();
}
