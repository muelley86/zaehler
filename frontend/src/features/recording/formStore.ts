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

const forms = new Map<string, FormState>();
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

/** Öffnet das Formular beim ersten Lesen; danach immer dasselbe Objekt. */
export function readForm(key: FormKey): FormState {
  const known = forms.get(idOf(key));
  if (known) return known;
  const opened = openForm(key);
  forms.set(idOf(key), opened);
  return opened;
}

const isOutdated = (form: FormState): boolean => !form.saving && form.day !== todayIso();

/** Eingabe des Benutzers. Die erste an einem neuen Tag verwirft die gestrigen. */
export function editForm(key: FormKey, change: Change): void {
  const current = readForm(key);
  const form = isOutdated(current) ? openForm(key) : current;
  write(key, { ...form, ...change(form) });
}

/** Änderung durch das Speichern; nach dem Abmelden gibt es nichts mehr zu ändern. */
export function updateForm(key: FormKey, change: Change): void {
  const form = forms.get(idOf(key));
  if (form) write(key, { ...form, ...change(form) });
}

/** Tab über Nacht offen: Die Eingabe von gestern gilt nicht mehr. */
export function renewForm(key: FormKey): void {
  if (isOutdated(readForm(key))) write(key, openForm(key));
}

/** Formular verlassen: Der Entwurf bleibt, ein laufendes Speichern auch. */
export function releaseForm(key: FormKey): void {
  if (!forms.get(idOf(key))?.saving) forms.delete(idOf(key));
}

/** Bewusstes Abmelden: offene Formulare und alles Gemerkte löschen. */
export function clearRecordForms(userId: number): void {
  for (const id of forms.keys()) {
    if (id.startsWith(`${userId}:`)) forms.delete(id);
  }
  clearRecordSession(userId);
}

export function resetRecordFormsForTests(): void {
  forms.clear();
}
