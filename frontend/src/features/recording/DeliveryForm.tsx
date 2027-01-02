import type { FormEvent } from 'react';

import { Section, Select, TextField, cx } from '@/components/ui';
import type { RegisterRead } from '@/lib/types';

import type { DeliveryState } from './deliveryState';
import { SaveBar } from './SaveBar';
import { ABOVE_BAR, useFieldAboveBar } from './useFieldAboveBar';
import type { FormActions } from './useRecordForm';

interface DeliveryFormProps {
  registers: RegisterRead[];
  delivery: DeliveryState;
  actions: Pick<FormActions, 'editDelivery' | 'submitDelivery'>;
}

/** Lieferung: ein nachfüllbares Register, Menge und Zeitpunkt. */
export function DeliveryForm({ registers, delivery, actions }: DeliveryFormProps) {
  const { amount, at, note, saving, error, success } = delivery;
  const formRef = useFieldAboveBar();

  // Gewähltes Register gilt nur, solange es zur Liste gehört, sonst das erste.
  const selected = registers.find(({ id }) => id === delivery.registerId) ?? registers[0] ?? null;
  const registerId = selected?.id ?? null;

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (registerId !== null) void actions.submitDelivery(registerId);
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-5 pb-44 md:pb-8">
      <Section header="Lieferung">
        <div className="space-y-3 p-5">
          {registers.length > 1 ? (
            <Select
              label="Register"
              value={registerId ?? ''}
              onChange={(e) => actions.editDelivery({ registerId: Number(e.target.value) })}
            >
              {registers.map((register) => (
                <option key={register.id} value={register.id}>
                  {register.label} ({register.unit})
                </option>
              ))}
            </Select>
          ) : null}
          <TextField
            label={`Menge (${selected?.unit ?? ''})`}
            type="text"
            inputMode="decimal"
            pattern="[0-9.,]+"
            value={amount}
            onChange={(e) => actions.editDelivery({ amount: e.target.value })}
            required
            numeric
            inputClassName={cx('text-headline', ABOVE_BAR)}
          />
          <TextField
            label="Lieferdatum"
            type="datetime-local"
            value={at}
            onChange={(e) => actions.editDelivery({ at: e.target.value })}
            required
          />
          <TextField
            label="Notiz (optional)"
            type="text"
            value={note}
            onChange={(e) => actions.editDelivery({ note: e.target.value })}
            inputClassName={ABOVE_BAR}
          />
        </div>
      </Section>

      <SaveBar
        label="Lieferung speichern"
        busy={saving}
        disabled={registerId === null}
        error={error}
        success={success}
      />
    </form>
  );
}
