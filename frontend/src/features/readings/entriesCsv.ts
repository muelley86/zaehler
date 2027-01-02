/** CSV der Erfassungsliste im deutschen Excel-Format. */

import { csvField } from '@/lib/csv';
import { formatDateTimeDe, formatDateTimeSecDe } from '@/lib/format';
import { TYPE_LABELS } from '@/lib/meterLabels';

import type { EntryItem } from './entryItems';

const HEADER = [
  'Datum',
  'Art',
  'Messstelle',
  'Standort',
  'Typ',
  'Seriennummer',
  'OBIS',
  'Bezeichnung',
  'Wert',
  'Einheit',
  'Notiz',
  'Erfasser',
  'Erfasst_am',
];

const KIND_LABELS: Record<EntryItem['kind'], string> = {
  reading: 'Erfassung',
  correction: 'Bestandskorrektur',
  delivery: 'Lieferung',
};

function toLine(item: EntryItem): string {
  const { info } = item;
  const entry = item.kind === 'delivery' ? item.delivery : item.reading;
  const value = item.kind === 'delivery' ? item.delivery.amount : item.reading.value;
  return [
    formatDateTimeDe(item.at),
    KIND_LABELS[item.kind],
    info.mpName,
    info.locationName ?? '',
    TYPE_LABELS[info.mpType],
    info.serialNumber,
    info.obisCode,
    info.label,
    value.replace('.', ','),
    info.unit,
    entry.note ?? '',
    entry.created_by_username ?? '',
    formatDateTimeSecDe(entry.created_at),
  ]
    .map(csvField)
    .join(';');
}

export function entriesToCsv(items: readonly EntryItem[]): string {
  return [HEADER.join(';'), ...items.map(toLine)].join('\n');
}

export function downloadCsvFile(filename: string, csv: string): void {
  // Die Bytefolge am Anfang sagt Excel, dass der Text UTF-8 ist.
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
