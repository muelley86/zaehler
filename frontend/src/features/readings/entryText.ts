/** Wortlaut einer Erfassung für Zeilen, Details und Rückfragen. */

import { formatDateTimeDe, formatDe } from '@/lib/format';
import { isObisCode } from '@/lib/meterLabels';

import { itemDelta, type EntryItem } from './entryItems';

/** „1.8.0“; bei Lieferungen und Registern ohne OBIS-Kennzahl (Wasser) die Bezeichnung. */
export function registerText({ kind, info }: EntryItem): string {
  return kind !== 'delivery' && isObisCode(info.obisCode) ? info.obisCode : info.label;
}

export function valueText(item: EntryItem): string {
  return item.kind === 'delivery'
    ? `+ ${formatDe(item.delivery.amount)}`
    : formatDe(item.reading.value);
}

/** Verbrauch mit Vorzeichen, `null` ohne Vorgänger und bei Korrekturen. */
export function deltaText(item: EntryItem): string | null {
  const delta = itemDelta(item);
  if (delta === null) return null;
  return delta < 0 ? formatDe(delta) : `+${formatDe(delta)}`;
}

/** Ein sinkender Stand ist nur bei nachfüllbaren Registern normal. */
export function isSuspicious(item: EntryItem): boolean {
  return (itemDelta(item) ?? 0) < 0 && !item.info.refillable;
}

/** Nennt genau diesen Eintrag, für Ankreuzfelder und Rückfragen. */
export function entryName(item: EntryItem): string {
  const noun = item.kind === 'delivery' ? 'Lieferung' : 'Erfassung';
  return `${noun} ${item.info.mpName} ${registerText(item)} vom ${formatDateTimeDe(item.at)}`;
}
