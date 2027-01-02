/** Lieferung eingeben und senden; läuft wie das Speichern der Stände ohne Ansicht weiter. */

import { refreshOverview } from '@/features/overview/overviewStore';
import { ApiError, api } from '@/lib/api';
import { formatDateTimeDe, formatDe, localInputToIso, nowForInput, parseDe } from '@/lib/format';
import type { DeliveryRead } from '@/lib/types';

import { hasDeliveryInput } from './deliveryState';
import type { DeliveryInput, DeliveryState } from './deliveryState';
import { editForm, isWatched, readForm, renewForm, updateForm, userGuard } from './formStore';
import type { FormKey, FormState } from './formStore';

const NEW_DAY = 'Ein neuer Tag hat begonnen. Bitte die Lieferung noch einmal eingeben.';

/** Schaltet um. Ohne Eingabe beginnt die Lieferung mit dem jetzigen Zeitpunkt. */
export function showMode(key: FormKey, mode: FormState['mode']): void {
  editForm(key, ({ delivery }) => {
    const at = hasDeliveryInput(delivery) ? delivery.at : nowForInput();
    return { mode, delivery: { ...delivery, at, success: null } };
  });
}

export function editDelivery(key: FormKey, change: Partial<DeliveryInput>): void {
  editForm(key, ({ delivery }) => ({
    mode: 'delivery', // Nach Mitternacht beginnt das Formular sonst beim Stand.
    delivery: { ...delivery, ...change, success: null },
  }));
}

function errorText(err: unknown): string {
  if (err instanceof ApiError) return err.problem.detail ?? err.problem.title;
  return err instanceof RangeError ? err.message : 'Konnte Lieferung nicht erfassen.';
}

const successText = ({ amount, delivery_at }: DeliveryRead): string =>
  `Lieferung gespeichert: ${formatDe(amount)} (${formatDateTimeDe(delivery_at)}).`;

/** Was inzwischen neu eingegeben wurde, bleibt stehen. */
const withoutSent = (now: DeliveryState, sent: DeliveryState) => ({
  amount: now.amount === sent.amount ? '' : now.amount,
  note: now.note === sent.note ? '' : now.note,
});

/** Je Messstelle ist höchstens eine Lieferung unterwegs, auch bei einem Doppeltipp. */
export async function submitDelivery(key: FormKey, registerId: number): Promise<void> {
  const update = (change: Partial<DeliveryState>) =>
    updateForm(key, ({ delivery }) => ({ delivery: { ...delivery, ...change } }));
  if (readForm(key).delivery.saving) return;
  if (renewForm(key)) {
    updateForm(key, () => ({ mode: 'delivery' }));
    update({ error: NEW_DAY });
    return;
  }
  const sent = readForm(key).delivery;
  const guard = userGuard(key.userId);
  update({ saving: true, error: null, success: null });
  try {
    const created = await api.post<DeliveryRead>(`/registers/${registerId}/deliveries`, {
      amount: parseDe(sent.amount),
      delivery_at: localInputToIso(sent.at),
      note: sent.note || null,
    });
    if (!guard.isCurrent()) return;
    const rest = withoutSent(readForm(key).delivery, sent);
    const finished = isWatched(key);
    update({ ...rest, saving: false, success: successText(created), finished });
    void refreshOverview();
  } catch (err) {
    if (guard.isCurrent()) update({ saving: false, error: errorText(err) });
  } finally {
    guard.end();
  }
}

/** Holt das Ergebnis ab; jeder weitere Aufruf liefert `false`. */
export function takeDelivered(key: FormKey): boolean {
  const { delivery } = readForm(key);
  if (!delivery.finished) return false;
  updateForm(key, () => ({ delivery: { ...delivery, finished: false } }));
  return true;
}
