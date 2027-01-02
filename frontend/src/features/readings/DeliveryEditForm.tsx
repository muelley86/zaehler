/** Eine Lieferung nachträglich ändern: Menge, Zeitpunkt und Notiz. */

import { useState, type FormEvent } from 'react';

import { TextField } from '@/components/ui';
import { api } from '@/lib/api';
import { localInputToIso, parseDe, toInputDateTime } from '@/lib/format';

import { EditButtons, type EditFormProps } from './EditFormParts';
import type { DeliveryItem } from './entryItems';
import { saveErrorText } from './saveErrorText';

interface DeliveryEditFormProps extends EditFormProps {
  item: DeliveryItem;
}

export function DeliveryEditForm(props: DeliveryEditFormProps) {
  const { item, onSaved, onCancel, busy, setBusy } = props;
  const { delivery, info } = item;
  const initialAmount = delivery.amount.replace('.', ',');
  const initialAt = toInputDateTime(delivery.delivery_at);
  const [amount, setAmount] = useState(initialAmount);
  const [deliveryAt, setDeliveryAt] = useState(initialAt);
  const [note, setNote] = useState(delivery.note ?? '');
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/deliveries/${delivery.id}`, {
        note: note || null,
        ...(deliveryAt === initialAt ? {} : { delivery_at: localInputToIso(deliveryAt) }),
        ...(amount === initialAmount ? {} : { amount: parseDe(amount) }),
      });
      onSaved();
    } catch (err) {
      setError(saveErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void save();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-body-sm text-secondary">
        {info.mpName}, {info.label}
      </p>
      <TextField
        label={`Menge (${info.unit})`}
        type="text"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        numeric
      />
      <TextField
        label="Lieferzeitpunkt"
        type="datetime-local"
        value={deliveryAt}
        onChange={(e) => setDeliveryAt(e.target.value)}
      />
      <TextField
        label="Notiz"
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={error}
      />
      <EditButtons busy={busy} onCancel={onCancel} />
    </form>
  );
}
