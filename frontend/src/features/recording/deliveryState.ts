/** Lieferung im Formular einer Messstelle (`FormState.delivery`). */

import { nowForInput } from '@/lib/format';

import type { DeliveryDraft } from './recordDraft';

/** Was der Benutzer eingibt. */
export type DeliveryInput = Omit<DeliveryDraft, 'sending'>;

export interface DeliveryState extends DeliveryInput {
  saving: boolean;
  error: string | null;
  success: string | null;
  /** Gespeichert, bis die Ansicht es abholt (`takeDelivered`). */
  finished: boolean;
}

const MAYBE_SENT =
  'Die Lieferung wurde vielleicht schon gespeichert. Bitte prüfe in den Erfassungen, bevor du sie noch einmal sendest.';

export function openDelivery(draft?: DeliveryDraft): DeliveryState {
  const { sending = false, ...input } = draft ?? {
    registerId: null,
    amount: '',
    at: nowForInput(),
    note: '',
  };
  return {
    ...input,
    saving: false,
    error: sending ? MAYBE_SENT : null,
    success: null,
    finished: false,
  };
}

/** Umgeschaltet, Register und Lieferdatum allein zählen nicht als Eingabe. */
export const hasDeliveryInput = ({ amount, note }: DeliveryInput): boolean =>
  amount.trim() !== '' || note.trim() !== '';

export function deliveryDraft(delivery: DeliveryState): DeliveryDraft | undefined {
  if (!hasDeliveryInput(delivery)) return undefined;
  const { registerId, amount, at, note, saving, error } = delivery;
  // Der Hinweis gilt, bis noch einmal gesendet wird, auch nach einem weiteren Neuladen.
  return { registerId, amount, at, note, sending: saving || error === MAYBE_SENT };
}
