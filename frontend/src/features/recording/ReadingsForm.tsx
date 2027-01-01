import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';

import { Section, TextField } from '@/components/ui';
import { cx } from '@/components/ui/cx';
import { useAuth } from '@/features/auth/auth-context';
import type { MeasuringPointRead, RegisterRead, RegisterStateRead } from '@/lib/types';

import { editForm, readForm, renewForm, subscribeForms, watchForm } from './formStore';
import type { FormKey, FormState } from './formStore';
import { PhotoPicker } from './PhotoPicker';
import { lastCompletedMonth } from './readingTime';
import { RegisterField } from './RegisterField';
import { SaveBar } from './SaveBar';
import { submitForm } from './saveForm';
import { NO_MESSAGES } from './saveMessages';

/** Formular der Messstelle aus dem Speicher, solange es angezeigt wird. */
function useForm(key: FormKey): FormState {
  const form = useSyncExternalStore(subscribeForms, () => readForm(key));
  useEffect(() => {
    const release = watchForm(key);
    const renew = () => {
      if (document.visibilityState === 'visible') renewForm(key);
    };
    renew();
    document.addEventListener('visibilitychange', renew);
    return () => {
      document.removeEventListener('visibilitychange', renew);
      release();
    };
  }, [key]);
  return form;
}

interface ReadingsFormProps {
  mp: MeasuringPointRead;
  registers: RegisterRead[];
  states: ReadonlyMap<number, RegisterStateRead>;
  /** Register, deren „letzter Stand" aus der Offline-Queue stammt. */
  pendingRegisterIds: ReadonlySet<number>;
  /** Ein Speichern ist zu Ende, auch eines, das eine frühere Instanz begonnen hat. */
  onSaved: () => void;
}

/** Alle aktiven Register einer Messstelle gleichzeitig erfassen. */
export function ReadingsForm(props: ReadingsFormProps) {
  const { mp, registers, states, onSaved } = props;
  const userId = useAuth().me?.id ?? null;
  const key = useMemo(() => ({ userId, mpId: mp.id }), [userId, mp.id]);
  const form = useForm(key);
  const { saving, messages } = form;

  const patch = useCallback((changes: Partial<FormState>) => editForm(key, () => changes), [key]);
  // Stabile Referenz, damit React.memo in RegisterField greift.
  const setValue = useCallback(
    (registerId: number, raw: string) =>
      editForm(key, ({ values }) => ({ values: { ...values, [registerId]: raw } })),
    [key],
  );

  // Als Aufräumfunktion: läuft, sobald `saving` endet.
  useEffect(() => (saving ? onSaved : undefined), [saving, onSaved]);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (userId !== null) void submitForm({ userId, mp, registers, states });
    else patch({ messages: { ...NO_MESSAGES, error: 'Keine Anmeldung — bitte neu anmelden.' } });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 pb-44 md:pb-8">
      <fieldset disabled={saving} className="min-w-0 space-y-5">
        <Section header="Stände">
          <RegisterFields {...props} values={form.values} setValue={setValue} />
        </Section>
        <TimeAndNote form={form} onChange={patch} />
        <Section header="Fotos (optional, bis zu 6)">
          <div className="p-5">
            <PhotoPicker photos={form.photos} onChange={(photos) => patch({ photos })} />
          </div>
        </Section>
      </fieldset>
      <SaveBar
        busy={saving}
        disabled={registers.length === 0}
        error={messages.error}
        warning={messages.photoWarning}
        success={messages.success}
      />
    </form>
  );
}

interface RegisterFieldsProps extends Omit<ReadingsFormProps, 'onSaved'> {
  values: FormState['values'];
  setValue: (registerId: number, raw: string) => void;
}

function RegisterFields(props: RegisterFieldsProps) {
  const { mp, registers, states, pendingRegisterIds, values, setValue } = props;
  return (
    <div className="space-y-4 p-5">
      {registers.map((register) => (
        <RegisterField
          key={register.id}
          register={register}
          state={states.get(register.id) ?? null}
          statePending={pendingRegisterIds.has(register.id)}
          value={values[register.id] ?? ''}
          setValue={setValue}
          transformerFactor={mp.transformer_factor}
        />
      ))}
    </div>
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
