/** Speichert ein Formular; läuft weiter, wenn die Seite verlassen wird. */

import { refreshOverview } from '@/features/overview/overviewStore';
import { localInputToIso, parseDe } from '@/lib/format';
import type { MeasuringPointRead, RegisterRead, RegisterStateRead } from '@/lib/types';

import { beginSave, finishIfDone, readForm, renewForm, showMessages } from './formStore';
import type { FormKey, FormState, SaveRun } from './formStore';
import { withoutStored } from './recordDraft';
import { readingInput, readingTimeError } from './readingTime';
import { NO_MESSAGES, messagesOf } from './saveMessages';
import type { Messages, StoredReading } from './saveMessages';
import { countSave } from './saveCounts';
import { markStored } from './savedMarks';
import { saveReadings } from './saveReadings';
import type { ReadingEntry, SaveInput, SaveOutcome } from './saveReadings';

export interface FormSubmit {
  userId: number;
  mp: MeasuringPointRead;
  registers: RegisterRead[];
  states: ReadonlyMap<number, RegisterStateRead>;
}

/** Ein Durchgang: diese Werte mit diesem einen Zeitpunkt. */
interface Pass {
  entries: ReadingEntry[];
  /** datetime-local-String. */
  input: string;
  acknowledged: SaveInput['acknowledged'];
}

const keyOf = ({ userId, mp }: FormSubmit) => ({ userId, mpId: mp.id });
const errorOnly = (error: string): Messages => ({ ...NO_MESSAGES, error });

const isFilled = (form: FormState, registerId: number): boolean =>
  (form.values[registerId] ?? '').trim() !== '';

/** Ausgefüllte Register mit geprüften Werten, sonst der Fehlertext. */
function entriesOf(registers: RegisterRead[], form: FormState): ReadingEntry[] | string {
  const filled = registers.filter(({ id }) => isFilled(form, id));
  if (filled.length === 0) return 'Bitte mindestens einen Wert eingeben.';
  const timeError = readingTimeError(form.time);
  if (timeError) return timeError;
  const entries: ReadingEntry[] = [];
  for (const { id, label, obis_code: obisCode, unit } of filled) {
    try {
      const value = parseDe(form.values[id] ?? '');
      entries.push({ registerId: id, label, obisCode, unit, value });
    } catch (err) {
      return err instanceof RangeError
        ? `${label}: ${err.message}`
        : `${label}: Keine gültige Zahl.`;
    }
  }
  return entries;
}

function storedBy(outcome: SaveOutcome, { entries, input }: Pass): StoredReading[] {
  const readingAt = localInputToIso(input);
  const labels = new Map(entries.map(({ registerId, label }) => [registerId, label]));
  const base = (registerId: number) => ({
    registerId,
    label: labels.get(registerId) ?? '',
    readingAt,
  });
  return [
    ...outcome.saved.map(({ registerId, readingId }) => ({
      ...base(registerId),
      readingId,
      itemId: null,
    })),
    ...outcome.queued.map(({ registerId, itemId }) => ({
      ...base(registerId),
      readingId: null,
      itemId,
    })),
  ];
}

/** Vergleichswerte ohne Server, mit dessen Regeln: nie nachfüllbar, nie vor der letzten Ablesung. */
function lastKnownAt({ registers, states }: FormSubmit, input: string): SaveInput['lastKnown'] {
  const at = new Date(input).getTime();
  return new Map(
    registers.map(({ id, accepts_deliveries: refillable }) => {
      const state = states.get(id);
      const earlier = state?.last_reading_at ? at <= Date.parse(state.last_reading_at) : false;
      return [id, refillable || earlier ? null : (state?.current_value ?? null)];
    }),
  );
}

async function save(
  form: FormState,
  submit: FormSubmit,
  pass: Pass,
  run: SaveRun,
): Promise<Partial<FormState>> {
  const { values, note, photos } = form;
  const { entries, input, acknowledged } = pass;
  const outcome = await saveReadings({
    userId: submit.userId,
    mpName: submit.mp.name,
    entries,
    readingAt: localInputToIso(input),
    note: note || null,
    photos,
    acknowledged,
    lastKnown: lastKnownAt(submit, input),
    onStored: (registerId) =>
      run.update(withoutStored({ registerId, raw: values[registerId] ?? '' }, note)),
    isCurrent: run.isCurrent,
  });
  const added = storedBy(outcome, pass);
  if (added.length > 0) {
    if (run.isCurrent()) markStored(submit.userId, submit.mp.id);
    void refreshOverview();
  }
  const stored = [...form.stored, ...added];
  // Beim ersten Stand gehen die Fotos der Reihe nach hinaus.
  const attached = [...new Set([...form.attached, ...photos.slice(0, outcome.photoCount)])];
  const sent = new Set(entries.map(({ registerId }) => registerId));
  return {
    stored,
    attached,
    warnings: [
      ...form.warnings.filter(({ registerId }) => !sent.has(registerId)),
      ...outcome.warnings.map((warning) => ({ ...warning, input })),
    ],
    messages: messagesOf({
      outcome,
      stored,
      earlierPhotoWarning: form.stored.length > 0 ? form.messages.photoWarning : null,
      photosAttached: attached.length,
    }),
  };
}

async function send(submit: FormSubmit, pass: Pass): Promise<void> {
  const key = keyOf(submit);
  const form = readForm(key);
  const run = beginSave(key, pass.input);
  try {
    const result = await save(form, submit, pass, run);
    if (!run.isCurrent()) return;
    run.finish(result);
    finishIfDone(
      key,
      submit.registers.map(({ id }) => id),
    );
  } catch (err) {
    console.error('Speichern abgebrochen', err);
    run.finish({ messages: errorOnly('Konnte Eintrag nicht speichern.') });
  }
}

/**
 * Der Benutzer schließt ab, ohne dass noch etwas zu senden ist. Das zählt als eigener
 * Lauf: Ein Code aus dem Durchgang davor hält das Weitergehen nicht mehr auf.
 */
export function finishUnsent(key: FormKey, registerIds: number[]): boolean {
  const isDone = finishIfDone(key, registerIds);
  if (isDone) countSave(key);
  return isDone;
}

/** „Speichern“: alle ausgefüllten Register, „jetzt“ ist dieser Augenblick. */
export async function submitForm(submit: FormSubmit): Promise<void> {
  const key = keyOf(submit);
  const { registers } = submit;
  const before = readForm(key);
  const registerIds = registers.map(({ id }) => id);
  if (before.saving) return;
  const filled = registerIds.some((id) => isFilled(before, id));
  if (renewForm(key) && filled) {
    const text = 'Ein neuer Tag hat begonnen. Bitte den Stand noch einmal eingeben.';
    showMessages(key, errorOnly(text));
    return;
  }
  // Das zurückgehaltene Feld ist geleert: Das Übrige ist schon gesichert.
  if (finishUnsent(key, registerIds)) return;
  const form = readForm(key);
  const entries = entriesOf(registers, form);
  if (typeof entries === 'string') {
    // Ein „Speichern“ zu viel verdrängt weder Erfolg noch Foto-Hinweis.
    showMessages(key, { ...form.messages, error: entries });
    return;
  }
  await send(submit, { entries, input: readingInput(form.time), acknowledged: new Map() });
}

/** „Trotzdem speichern“: nur dieses Register, mit dem Zeitpunkt, zu dem gewarnt wurde. */
export async function confirmWarning(submit: FormSubmit, registerId: number): Promise<void> {
  const form = readForm(keyOf(submit));
  const warning = form.warnings.find((w) => w.registerId === registerId);
  if (form.saving || !warning) return;
  const entries = entriesOf(
    submit.registers.filter(({ id }) => id === registerId),
    form,
  );
  if (typeof entries === 'string') {
    showMessages(keyOf(submit), errorOnly(entries));
    return;
  }
  const acknowledged = new Map([[registerId, warning.source]]);
  await send(submit, { entries, input: warning.input, acknowledged });
}
