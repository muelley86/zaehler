import { useCallback, useMemo, useRef } from 'react';
import type { FocusEvent, FormEvent, PointerEvent } from 'react';
import { Camera, NotebookPen } from 'lucide-react';

import { TextField } from '@/components/ui';
import { monthWindow } from '@/features/overview/monthWindow';
import { useOverview } from '@/features/overview/useOverview';
import type {
  ConsumptionPoint,
  MeasuringPointRead,
  RegisterRead,
  RegisterStateRead,
} from '@/lib/types';

import { DisclosureRow } from './DisclosureRow';
import { showMessages } from './formStore';
import type { FormState } from './formStore';
import { PhotoPicker } from './PhotoPicker';
import { ReadingTimeField } from './ReadingTimeField';
import { RegisterField } from './RegisterField';
import { SaveBar } from './SaveBar';
import { confirmWarning, submitForm } from './saveForm';
import { NO_MESSAGES } from './saveMessages';
import { scaleMonths } from './usageHint';
import { ABOVE_BAR, useFieldAboveBar } from './useFieldAboveBar';
import type { FormActions } from './useRecordForm';

interface ReadingsFormProps {
  userId: number | null;
  mp: MeasuringPointRead;
  registers: RegisterRead[];
  states: ReadonlyMap<number, RegisterStateRead>;
  /** Register, deren „letzter Stand" aus der Offline-Queue stammt. */
  pendingRegisterIds: ReadonlySet<number>;
  form: FormState;
  actions: FormActions;
  suggestedMonth: string | null;
  saveLabel: string;
}

/** Nennt, was noch auf eine Entscheidung wartet: Das Feld kann außer Sicht sein. */
function heldBack(registers: RegisterRead[], { warnings }: FormState): string | null {
  const labels = registers
    .filter(({ id }) => warnings.some(({ registerId }) => registerId === id))
    .map(({ label }) => label);
  return labels.length > 0
    ? `Noch nicht gespeichert: ${labels.join(', ')}. Bitte die Warnung am Feld prüfen.`
    : null;
}

const SUBMIT = 'button[type="submit"]';
const within = (target: EventTarget | null, selector: string): boolean =>
  target instanceof Element && target.closest(selector) !== null;

/**
 * Ein geleertes zurückgehaltenes Feld schließt das Erfassen erst beim Verlassen
 * der Felder ab: Oft folgt gleich der richtige Wert. Auf dem Weg zu „Speichern“
 * entscheidet das Absenden; Safari gibt dem Knopf keinen Fokus, dort zählt das
 * Antippen. Wechselt nur die App, bleibt das Feld das aktive Element.
 */
function useFinishOnLeave(registers: RegisterRead[], actions: FormActions) {
  const submitPressed = useRef(false);
  return {
    onPointerDownCapture: ({ target }: PointerEvent) => {
      submitPressed.current = within(target, SUBMIT);
    },
    onBlur: ({ relatedTarget }: FocusEvent) => {
      const stays = [relatedTarget, document.activeElement].some((element) =>
        within(element, `[data-register-fields], ${SUBMIT}`),
      );
      if (!stays && !submitPressed.current) actions.finishUnsent(registers.map(({ id }) => id));
    },
  };
}

/** Alle aktiven Register einer Messstelle gleichzeitig erfassen. */
export function ReadingsForm(props: ReadingsFormProps) {
  const { userId, mp, registers, states, form, actions, saveLabel } = props;
  const { saving, messages } = form;
  const finishOnLeave = useFinishOnLeave(registers, actions);
  const formRef = useFieldAboveBar();

  const onConfirm = useCallback(
    (registerId: number) => {
      if (userId !== null) void confirmWarning({ userId, mp, registers, states }, registerId);
    },
    [userId, mp, registers, states],
  );

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (userId !== null) {
      void submitForm({ userId, mp, registers, states });
      return;
    }
    const error = 'Keine Anmeldung — bitte neu anmelden.';
    showMessages({ userId, mpId: mp.id }, { ...NO_MESSAGES, error });
  }

  return (
    <form
      ref={formRef}
      {...finishOnLeave}
      onSubmit={handleSubmit}
      className="space-y-4 pb-44 md:pb-8"
    >
      <fieldset disabled={saving} className="min-w-0 space-y-4">
        <RegisterFields {...props} onConfirm={onConfirm} />
        <FormRows {...props} />
      </fieldset>
      <SaveBar
        label={saveLabel}
        busy={saving}
        disabled={registers.length === 0}
        error={messages.error}
        held={saving ? null : heldBack(registers, form)}
        warning={messages.photoWarning}
        success={messages.success}
      />
    </form>
  );
}

/** Maßstab je Register aus der gemeinsamen Übersicht; fehlt sie, bleibt er leer. */
function useScale(mpId: number, registers: RegisterRead[]): Map<number, ConsumptionPoint[]> {
  const { items } = useOverview(monthWindow(new Date()));
  return useMemo(() => {
    const points = items?.find(({ id }) => id === mpId)?.consumption ?? [];
    return new Map(registers.map((r) => [r.id, scaleMonths(points, r, new Date())]));
  }, [items, mpId, registers]);
}

const NO_MONTHS: ConsumptionPoint[] = [];

function emptyHintOf(form: FormState, registerId: number, anyFilled: boolean): string | null {
  if (form.saving) return null; // Gerade Gespeichertes ist schon leer.
  if (form.stored.some((stored) => stored.registerId === registerId)) return 'gespeichert';
  return anyFilled ? 'bleibt ohne neuen Stand' : null;
}

type RegisterFieldsProps = ReadingsFormProps & { onConfirm: (registerId: number) => void };

function RegisterFields(props: RegisterFieldsProps) {
  const { mp, registers, states, pendingRegisterIds, form, actions, onConfirm } = props;
  const scale = useScale(mp.id, registers);
  const anyFilled = registers.some(({ id }) => (form.values[id] ?? '').trim() !== '');

  return (
    <div data-register-fields className="space-y-4">
      {registers.map((register) => (
        <RegisterField
          key={register.id}
          register={register}
          state={states.get(register.id) ?? null}
          statePending={pendingRegisterIds.has(register.id)}
          value={form.values[register.id] ?? ''}
          time={form.time}
          transformerFactor={mp.transformer_factor}
          months={scale.get(register.id) ?? NO_MONTHS}
          emptyHint={emptyHintOf(form, register.id, anyFilled)}
          warning={form.warnings.find(({ registerId }) => registerId === register.id) ?? null}
          setValue={actions.setValue}
          onConfirm={onConfirm}
        />
      ))}
    </div>
  );
}

function photoCount({ length }: File[]): string {
  if (length === 0) return 'Keins';
  return length === 1 ? '1 Foto' : `${length} Fotos`;
}

/** Zeitpunkt, Foto und Notiz, zugeklappt mit ihrem Wert. */
function FormRows({ form, actions, suggestedMonth }: ReadingsFormProps) {
  return (
    <div className="divide-y divide-separator border-y border-separator">
      <ReadingTimeField
        time={form.time}
        suggestedMonth={suggestedMonth}
        onChange={actions.setTime}
      />
      <DisclosureRow icon={<Camera size={18} />} label="Foto" value={photoCount(form.photos)}>
        <PhotoPicker
          photos={form.photos}
          onAdd={actions.addPhotos}
          onRemove={actions.removePhoto}
        />
      </DisclosureRow>
      <DisclosureRow
        icon={<NotebookPen size={18} />}
        label="Notiz"
        value={form.note.trim() || 'Keine'}
      >
        <TextField
          label="Notiz (optional)"
          type="text"
          value={form.note}
          onChange={(e) => actions.setNote(e.target.value)}
          inputClassName={ABOVE_BAR}
          hint="Wird auf alle Register dieser Erfassung übernommen."
        />
      </DisclosureRow>
    </div>
  );
}
