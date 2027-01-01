/** Speichert ein Formular samt Rückfragen; läuft weiter, wenn die Seite verlassen wird. */

import { refreshOverview } from '@/features/overview/overviewStore';
import { localInputToIso, parseDe } from '@/lib/format';
import type { MeasuringPointRead, RegisterRead, RegisterStateRead } from '@/lib/types';

import { readForm, timeOf, updateForm } from './formStore';
import type { FormKey, FormState } from './formStore';
import { withoutStored } from './recordDraft';
import { readingInput, readingTimeError } from './readingTime';
import { NO_MESSAGES, messagesOf } from './saveMessages';
import type { Messages } from './saveMessages';
import { saveReadings } from './saveReadings';
import type { ReadingEntry, SaveInput, SaveOutcome, SaveWarning } from './saveReadings';

export interface FormSubmit {
  userId: number;
  mp: MeasuringPointRead;
  registers: RegisterRead[];
  states: ReadonlyMap<number, RegisterStateRead>;
}

/** Ausgefüllte Register mit geprüften Werten, sonst der Fehlertext. */
function entriesOf(registers: RegisterRead[], form: FormState): ReadingEntry[] | string {
  const filled = registers.filter((r) => (form.values[r.id] ?? '').trim() !== '');
  if (filled.length === 0) return 'Bitte mindestens einen Wert eingeben.';
  const timeError = readingTimeError(timeOf(form), form.openedAt);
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

function isConfirmed(entry: ReadingEntry, { text, source }: SaveWarning): boolean {
  const question = source === 'offline' ? 'Trotzdem offline speichern?' : 'Trotzdem speichern?';
  return window.confirm(`${entry.label} (${entry.obisCode}): ${text}\n\n${question}`);
}

/**
 * Was eine Warnung zurückhält, geht nach Rückfrage noch einmal hinaus. Endet
 * spätestens beim dritten Mal: Nach einer Bestätigung gegenüber dem Server warnt
 * `saveReadings` nicht mehr, nach einer offline nur noch der Server.
 */
async function saveWithConfirm(input: SaveInput): Promise<SaveOutcome[]> {
  const outcomes: SaveOutcome[] = [];
  let next = input;
  while (next.entries.length > 0) {
    const outcome = await saveReadings(next);
    outcomes.push(outcome);
    const acknowledged = new Map<number, SaveWarning['source']>();
    for (const warning of outcome.warnings) {
      const entry = next.entries.find((e) => e.registerId === warning.registerId);
      if (entry && isConfirmed(entry, warning)) acknowledged.set(entry.registerId, warning.source);
    }
    const entries = next.entries.filter((e) => acknowledged.has(e.registerId));
    next = { ...next, entries, acknowledged };
  }
  return outcomes;
}

async function save(
  key: FormKey,
  submit: FormSubmit,
  entries: ReadingEntry[],
): Promise<Partial<FormState>> {
  const { registers, states } = submit;
  const form = readForm(key);
  const { values, note, photos } = form;
  const input: SaveInput = {
    userId: submit.userId,
    mpName: submit.mp.name,
    entries,
    readingAt: localInputToIso(readingInput(timeOf(form), form.openedAt)),
    note: note || null,
    photos,
    acknowledged: new Map(),
    lastKnown: new Map(registers.map((r) => [r.id, states.get(r.id)?.current_value ?? null])),
    onStored: (registerId) =>
      updateForm(key, withoutStored({ registerId, raw: values[registerId] ?? '' }, note)),
  };
  const outcomes = await saveWithConfirm(input);
  const messages = messagesOf(outcomes, input);
  const stored = outcomes.some(({ saved, queued }) => saved.length + queued.length > 0);
  if (stored) void refreshOverview();
  return stored && messages.error === null ? { messages, note: '', photos: [] } : { messages };
}

const errorOnly = (error: string): Messages => ({ ...NO_MESSAGES, error });

export async function submitForm(submit: FormSubmit): Promise<void> {
  const key: FormKey = { userId: submit.userId, mpId: submit.mp.id };
  const form = readForm(key);
  if (form.saving) return;
  const entries = entriesOf(submit.registers, form);
  if (typeof entries === 'string') {
    updateForm(key, () => ({ messages: errorOnly(entries) }));
    return;
  }
  // Schreibt zugleich den festen Zeitpunkt in den Entwurf, noch vor dem ersten POST.
  updateForm(key, () => ({ saving: true, messages: NO_MESSAGES }));
  let result: Partial<FormState>;
  try {
    result = await save(key, submit, entries);
  } catch (err) {
    console.error('Speichern abgebrochen', err);
    result = { messages: errorOnly('Konnte Eintrag nicht speichern.') };
  }
  updateForm(key, () => ({ ...result, saving: false }));
}
