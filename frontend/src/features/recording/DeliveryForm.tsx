import { useState } from 'react';
import type { FormEvent } from 'react';

import { Section, Select, TextField, cx } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { formatDateTimeDe, formatDe, localInputToIso, nowForInput, parseDe } from '@/lib/format';
import type { DeliveryRead, RegisterRead } from '@/lib/types';

import { SaveBar } from './SaveBar';
import { ABOVE_BAR, useFieldAboveBar } from './useFieldAboveBar';

/** Lieferung: ein nachfüllbares Register, Menge und Zeitpunkt. */
export function DeliveryForm({
  registers,
  onSaved,
}: {
  registers: RegisterRead[];
  onSaved: () => void;
}) {
  const [chosenRegisterId, setRegisterId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [deliveryAt, setDeliveryAt] = useState(nowForInput());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const formRef = useFieldAboveBar();

  // Gewähltes Register gilt nur, solange es zur Liste gehört — sonst das
  // erste (abgeleitet statt per Effekt nachgezogen).
  const registerId = registers.some((register) => register.id === chosenRegisterId)
    ? chosenRegisterId
    : (registers[0]?.id ?? null);

  const selected = registers.find((register) => register.id === registerId) ?? null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (registerId === null) return;
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const numeric = parseDe(amount);
      const created = await api.post<DeliveryRead>(`/registers/${registerId}/deliveries`, {
        amount: numeric,
        delivery_at: localInputToIso(deliveryAt),
        note: note || null,
      });
      setSuccess(
        `Lieferung gespeichert: ${formatDe(created.amount)} (${formatDateTimeDe(created.delivery_at)}).`,
      );
      setAmount('');
      setNote('');
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) setError(err.problem.detail ?? err.problem.title);
      else if (err instanceof RangeError) setError(err.message);
      else setError('Konnte Lieferung nicht erfassen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={(e) => void handleSubmit(e)} className="space-y-5 pb-44 md:pb-8">
      <Section header="Lieferung">
        <div className="space-y-3 p-5">
          {registers.length > 1 ? (
            <Select
              label="Register"
              value={registerId ?? ''}
              onChange={(e) => setRegisterId(Number(e.target.value))}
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
            onChange={(e) => setAmount(e.target.value)}
            required
            numeric
            inputClassName={cx('text-headline', ABOVE_BAR)}
          />
          <TextField
            label="Lieferdatum"
            type="datetime-local"
            value={deliveryAt}
            onChange={(e) => setDeliveryAt(e.target.value)}
            required
          />
          <TextField
            label="Notiz (optional)"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            inputClassName={ABOVE_BAR}
          />
        </div>
      </Section>

      <SaveBar
        label="Lieferung speichern"
        busy={busy}
        disabled={registerId === null}
        error={error}
        success={success}
      />
    </form>
  );
}
