import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import { Section, TextField } from '@/components/ui';
import { cx } from '@/components/ui/cx';
import { useAuth } from '@/features/auth/auth-context';
import { formatDateTimeDe, localInputToIso, nowForInput, parseDe, todayIso } from '@/lib/format';
import type { MeasuringPointRead, RegisterRead, RegisterStateRead } from '@/lib/types';

import { PhotoPicker } from './PhotoPicker';
import { editDraft, readDraft, withoutStored, writeDraft } from './recordDraft';
import type { DraftEdit, ReadingTime } from './recordDraft';
import { RegisterField } from './RegisterField';
import { SaveBar } from './SaveBar';
import { saveReadings } from './saveReadings';
import type { ReadingEntry, SaveInput, SaveOutcome } from './saveReadings';

/** datetime-local-String für den letzten Tag des Monats "YYYY-MM" um 23:59:59 lokal
 * (Monatsende = Ende des Tages, konsistent mit der App-„Periodenende"-Konvention).
 * 23:59:59 ist nicht Mitternacht -> keine Mitternacht-Normalisierung; das lokale
 * Datum bleibt über _local_date in jeder Zeitzone stabil. */
function monthEndInput(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return '';
  const lastDay = new Date(y, m, 0).getDate(); // Tag 0 des Folgemonats = Monatsletzter
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${y}-${pad(m)}-${pad(lastDay)}T23:59:59`;
}

/** Letzter abgeschlossener Monat "YYYY-MM" — Vorbelegung und Obergrenze für
 * historische Monatswerte (ein laufender Monat endet in der Zukunft, das lehnt
 * der Server ab). */
function lastCompletedMonth(): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Gleiche Toleranz wie der Server (`_FUTURE_TOLERANCE` in schemas/reading.py). */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

interface Messages {
  error: string | null;
  success: string | null;
  photoWarning: string | null;
}

const NO_MESSAGES: Messages = { error: null, success: null, photoWarning: null };

interface FormState {
  userId: number | null;
  mpId: number;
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
}

function openForm(userId: number | null, mpId: number): FormState {
  const openedAt = nowForInput();
  const day = openedAt.slice(0, 10);
  const draft = userId === null ? null : readDraft(userId, mpId, day);
  const time = draft?.time ?? { kind: 'now' };
  return {
    userId,
    mpId,
    day,
    openedAt,
    values: draft?.values ?? {},
    historical: time.kind === 'monthEnd',
    ownInput: time.kind === 'at' ? time.input : null,
    month: time.kind === 'monthEnd' ? time.month : lastCompletedMonth(),
    note: draft?.note ?? '',
    photos: [],
    messages: NO_MESSAGES,
  };
}

function timeOf({ historical, month, ownInput }: FormState): ReadingTime {
  if (historical) return { kind: 'monthEnd', month };
  return ownInput === null ? { kind: 'now' } : { kind: 'at', input: ownInput };
}

const readingInputOf = ({ historical, month, ownInput, openedAt }: FormState): string =>
  historical ? monthEndInput(month) : (ownInput ?? openedAt);

/** Prüft den Zeitpunkt vor dem Absenden — offline würde ein Eintrag in der
 * Zukunft sonst erst beim Synchronisieren abgelehnt. */
function readingTimeError(form: FormState): string | null {
  if (form.historical) {
    const valid = /^\d{4}-\d{2}$/.test(form.month);
    return valid && form.month <= lastCompletedMonth()
      ? null
      : 'Bitte einen abgeschlossenen Monat wählen (JJJJ-MM).';
  }
  return new Date(readingInputOf(form)).getTime() > Date.now() + FUTURE_TOLERANCE_MS
    ? 'Das Ablesedatum darf nicht in der Zukunft liegen.'
    : null;
}

/** Ausgefüllte Register mit geprüften Werten, sonst der Fehlertext. */
function entriesOf(registers: RegisterRead[], form: FormState): ReadingEntry[] | string {
  const filled = registers.filter((r) => (form.values[r.id] ?? '').trim() !== '');
  if (filled.length === 0) return 'Bitte mindestens einen Wert eingeben.';
  const timeError = readingTimeError(form);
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

/** Speichert; was eine Warnung zurückhält, geht nach Rückfrage ein zweites Mal hinaus. */
async function saveWithConfirm(input: SaveInput): Promise<SaveOutcome[]> {
  const first = await saveReadings(input);
  const confirmed = first.warnings.flatMap(({ registerId, text }) => {
    const entry = input.entries.find((e) => e.registerId === registerId);
    if (!entry) return [];
    const question = `${entry.label} (${entry.obisCode}): ${text}\n\nTrotzdem speichern?`;
    return window.confirm(question) ? [entry] : [];
  });
  if (confirmed.length === 0) return [first];
  const acknowledged = new Set(confirmed.map(({ registerId }) => registerId));
  return [first, await saveReadings({ ...input, entries: confirmed, acknowledged })];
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

function savedMessage(saved: number, photoCount: number, input: SaveInput): string {
  const text =
    saved === 1
      ? '1 Stand gespeichert.'
      : `${saved} Stände gespeichert (${formatDateTimeDe(input.readingAt)}).`;
  if (photoCount === 0) return text;
  return `${text} ${input.photos.length === 1 ? 'Foto' : `${input.photos.length} Fotos`} angehängt.`;
}

/** Meldungen zu einem Speichervorgang aus einem oder zwei Aufrufen. */
function messagesOf(outcomes: SaveOutcome[], input: SaveInput): Messages {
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

/** Formularzustand samt Entwurf: je Messstelle eigene Eingaben, nur für heute. */
function useFormState(mpId: number) {
  const userId = useAuth().me?.id ?? null;
  const [form, setForm] = useState(() => openForm(userId, mpId));
  // Beim Rendern wechseln, damit keine Eingabe der alten Messstelle (oder eines
  // anderen Benutzers) einen Frame lang an der neuen hängt.
  if (form.mpId !== mpId || form.userId !== userId) setForm(openForm(userId, mpId));

  const patch = useCallback(
    (changes: Partial<FormState>) => setForm((prev) => ({ ...prev, ...changes })),
    [],
  );

  // Stabile Referenz, damit React.memo in RegisterField greift.
  const setValue = useCallback(
    (registerId: number, raw: string) =>
      setForm((prev) => ({ ...prev, values: { ...prev.values, [registerId]: raw } })),
    [],
  );

  useEffect(() => {
    if (form.userId === null) return;
    const { values, note } = form;
    writeDraft(form.userId, form.mpId, { values, time: timeOf(form), note }, form.day);
  }, [form]);

  // Tab über Nacht offen: Die Eingabe von gestern gilt nicht mehr.
  useEffect(() => {
    const renewOnNewDay = () => {
      if (document.visibilityState !== 'visible') return;
      setForm((prev) => (prev.day === todayIso() ? prev : openForm(prev.userId, prev.mpId)));
    };
    document.addEventListener('visibilitychange', renewOnNewDay);
    return () => document.removeEventListener('visibilitychange', renewOnNewDay);
  }, []);

  /** Auch im Speicher ändern: Die Seite kann inzwischen verlassen sein. */
  const edit = (change: DraftEdit) => {
    if (form.userId !== null) editDraft(form.userId, form.mpId, form.day, change);
    setForm((prev) => (prev.mpId === form.mpId ? { ...prev, ...change(prev) } : prev));
  };
  return { form, patch, setValue, setForm, edit };
}

interface ReadingsFormProps {
  mp: MeasuringPointRead;
  registers: RegisterRead[];
  states: ReadonlyMap<number, RegisterStateRead>;
  /** Register, deren „letzter Stand" aus der Offline-Queue stammt. */
  pendingRegisterIds: ReadonlySet<number>;
  onSaved: () => void;
}

/** Absenden samt Rückfragen, Meldungen und Aufräumen des Formulars. */
function useSubmit(props: ReadingsFormProps, state: ReturnType<typeof useFormState>) {
  const { mp, registers, states, onSaved } = props;
  const { form, patch, setForm, edit } = state;
  const { userId } = form;
  const [busy, setBusy] = useState(false);

  async function save(entries: ReadingEntry[], saveUserId: number): Promise<void> {
    const { values, note, photos } = form;
    const input: SaveInput = {
      userId: saveUserId,
      mpName: mp.name,
      entries,
      readingAt: localInputToIso(readingInputOf(form)),
      note: note || null,
      photos,
      acknowledged: new Set(),
      lastKnown: new Map(registers.map((r) => [r.id, states.get(r.id)?.current_value ?? null])),
      onStored: (registerId) =>
        edit(withoutStored({ registerId, raw: values[registerId] ?? '' }, note)),
    };
    const outcomes = await saveWithConfirm(input);
    const messages = messagesOf(outcomes, input);
    if (outcomes.some(({ saved, queued }) => saved.length + queued.length > 0)) {
      onSaved();
      if (messages.error === null) {
        edit((draft) => (draft.note === note ? { ...draft, note: '' } : draft));
        setForm((prev) => (prev.photos === photos ? { ...prev, photos: [] } : prev));
      }
    }
    patch({ messages });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const entries = entriesOf(registers, form);
    if (typeof entries === 'string' || userId === null) {
      const error = typeof entries === 'string' ? entries : 'Keine Anmeldung — bitte neu anmelden.';
      patch({ messages: { ...NO_MESSAGES, error } });
      return;
    }
    patch({ messages: NO_MESSAGES });
    setBusy(true);
    try {
      await save(entries, userId);
    } catch (err) {
      console.error('Speichern abgebrochen', err);
      patch({ messages: { ...NO_MESSAGES, error: 'Konnte Eintrag nicht speichern.' } });
    } finally {
      setBusy(false);
    }
  }

  return { busy, handleSubmit };
}

/** Alle aktiven Register einer Messstelle gleichzeitig erfassen. */
export function ReadingsForm(props: ReadingsFormProps) {
  const { mp, registers, states, pendingRegisterIds } = props;
  const state = useFormState(mp.id);
  const { form, patch, setValue } = state;
  const { busy, handleSubmit } = useSubmit(props, state);

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 pb-44 md:pb-8">
      <Section header="Stände">
        <div className="space-y-4 p-5">
          {registers.map((register) => (
            <RegisterField
              key={register.id}
              register={register}
              state={states.get(register.id) ?? null}
              statePending={pendingRegisterIds.has(register.id)}
              value={form.values[register.id] ?? ''}
              setValue={setValue}
              transformerFactor={mp.transformer_factor}
            />
          ))}
        </div>
      </Section>
      <TimeAndNote form={form} onChange={patch} />
      <Section header="Fotos (optional, bis zu 6)">
        <div className="p-5">
          <PhotoPicker photos={form.photos} onChange={(photos) => patch({ photos })} />
        </div>
      </Section>
      <SaveBar
        busy={busy}
        disabled={registers.length === 0}
        error={form.messages.error}
        warning={form.messages.photoWarning}
        success={form.messages.success}
      />
    </form>
  );
}

function ModeButton(props: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={cx(
        'flex-1 rounded-pill border-hairline px-3 py-2 text-body-sm font-semibold',
        props.active
          ? 'border-primary bg-primary-fill text-white'
          : 'border-border bg-fill text-secondary',
      )}
    >
      {props.children}
    </button>
  );
}

function TimeAndNote(props: { form: FormState; onChange: (changes: Partial<FormState>) => void }) {
  const { form, onChange } = props;
  return (
    <Section header="Zeitpunkt & Notiz">
      <div className="space-y-3 p-5">
        <div>
          <span className="mb-1.5 block text-caption-bold text-tertiary">Ablesung</span>
          <div className="flex gap-1.5">
            <ModeButton active={!form.historical} onClick={() => onChange({ historical: false })}>
              Aktueller Stand
            </ModeButton>
            <ModeButton active={form.historical} onClick={() => onChange({ historical: true })}>
              Historischer Monatswert
            </ModeButton>
          </div>
        </div>
        {form.historical ? (
          <TextField
            label="Abrechnungsmonat"
            type="month"
            value={form.month}
            max={lastCompletedMonth()}
            onChange={(e) => onChange({ month: e.target.value })}
            hint="Im Zähler gespeicherter Monatsend-Stand — wird dem Monatsende zugeordnet."
            required
          />
        ) : (
          <TextField
            label="Ablesedatum"
            type="datetime-local"
            value={form.ownInput ?? form.openedAt}
            onChange={(e) => onChange({ ownInput: e.target.value })}
            required
          />
        )}
        <TextField
          label="Notiz (optional)"
          type="text"
          value={form.note}
          onChange={(e) => onChange({ note: e.target.value })}
          hint="Wird auf alle Register dieser Erfassung übernommen."
        />
      </div>
    </Section>
  );
}
