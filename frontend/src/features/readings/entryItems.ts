/** Regeln der Erfassungsliste: aus Server-Einträgen werden Zeilen mit Messstelle und Verbrauch. */

import { formatDateDe } from '@/lib/format';
import { isObisCode } from '@/lib/meterLabels';
import { canRecord } from '@/lib/permissions';
import type {
  DeliveryRead,
  EntryRead,
  Me,
  MeasuringPointRead,
  MeterType,
  ReadingRead,
} from '@/lib/types';

/** So lange darf ein Erfasser eigene Stände noch ändern, wie im Backend. */
const EDIT_WINDOW_MS = 24 * 3600_000;

export interface RegisterInfo {
  obisCode: string;
  unit: string;
  label: string;
  serialNumber: string;
  mpId: number;
  mpName: string;
  mpType: MeterType;
  locationName: string | null;
  /** Faktor des Geräts, an dem das Register hängt (nicht der aktive der Messstelle). */
  transformerFactor: number | null;
  /** Tank und Ähnliches: Der Stand sinkt im Normalfall. */
  refillable: boolean;
}

export type RegisterIndex = ReadonlyMap<number, RegisterInfo>;

interface ItemBase {
  /** `r-<id>` für Stände und Korrekturen, `d-<id>` für Lieferungen. */
  key: string;
  /** Tag in Ortszeit, `YYYY-MM-DD`. */
  day: string;
  at: string;
  info: RegisterInfo;
}

export interface ReadingItem extends ItemBase {
  kind: 'reading' | 'correction';
  reading: ReadingRead;
  previous: number | null;
}

export interface DeliveryItem extends ItemBase {
  kind: 'delivery';
  delivery: DeliveryRead;
}

export type EntryItem = ReadingItem | DeliveryItem;

export function buildRegisterIndex(points: readonly MeasuringPointRead[]): RegisterIndex {
  return new Map(
    points.flatMap((mp) =>
      mp.physical_meters.flatMap((meter) =>
        meter.registers.map((register): [number, RegisterInfo] => [
          register.id,
          {
            obisCode: register.obis_code,
            unit: register.unit,
            label: register.label,
            serialNumber: meter.serial_number,
            mpId: mp.id,
            mpName: mp.name,
            mpType: mp.type,
            locationName: mp.location_name,
            transformerFactor: meter.transformer_factor ?? null,
            refillable: register.accepts_deliveries,
          },
        ]),
      ),
    ),
  );
}

/**
 * Die OBIS-Kennzahl; wo es keine gibt (Wasser, Heizung), die Bezeichnungen der Register. Heizungen
 * zählen ihre Register nur durch, derselbe Code kann dort Verschiedenes heißen: dann stehen alle da.
 */
export function codeLabel(
  code: string,
  index: RegisterIndex,
  mpIds: ReadonlySet<number> = new Set(),
): string {
  if (isObisCode(code)) return code;
  const labelsOf = (infos: RegisterInfo[]) => [...new Set(infos.map((info) => info.label))];
  const infos = [...index.values()].filter((info) => info.obisCode === code);
  const labels = labelsOf(infos.filter((info) => mpIds.has(info.mpId)));
  return (labels.length > 0 ? labels : labelsOf(infos)).join(' / ') || code;
}

function toLocalDayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toItem(entry: EntryRead, index: RegisterIndex): EntryItem | null {
  if (entry.kind === 'delivery') {
    const { delivery } = entry;
    const info = delivery && index.get(delivery.register_id);
    if (!info) return null;
    const at = delivery.delivery_at;
    const day = toLocalDayKey(new Date(at));
    return { kind: 'delivery', key: `d-${delivery.id}`, day, at, info, delivery };
  }
  const { reading } = entry;
  const info = reading && index.get(reading.register_id);
  if (!info) return null;
  const at = reading.reading_at;
  const day = toLocalDayKey(new Date(at));
  const previous = entry.previous_value === null ? null : Number(entry.previous_value);
  return { kind: entry.kind, key: `r-${reading.id}`, day, at, info, reading, previous };
}

/** Die Reihenfolge des Servers bleibt: neueste zuerst. */
export function entriesToItems(entries: readonly EntryRead[], index: RegisterIndex): EntryItem[] {
  return entries.flatMap((entry) => toItem(entry, index) ?? []);
}

/**
 * Änderung seit dem vorigen Stand, mal Wandlerfaktor. Nur für die Anzeige. Bei nachfüllbaren
 * Registern ist das nicht der Verbrauch: Die Lieferungen dazwischen kennt die Liste nicht.
 */
export function itemDelta(item: EntryItem): number | null {
  if (item.kind !== 'reading' || item.previous === null) return null;
  return (Number(item.reading.value) - item.previous) * (item.info.transformerFactor ?? 1);
}

export function itemEditable(item: EntryItem, me: Me | null, now = Date.now()): boolean {
  if (!me || !canRecord(me)) return false;
  if (me.role === 'admin') return true;
  if (item.kind === 'delivery') return false;
  const { created_by_user_id: author, created_at: createdAt } = item.reading;
  return author === me.id && now - new Date(createdAt).getTime() <= EDIT_WINDOW_MS;
}

export function groupByDay(items: readonly EntryItem[]): [day: string, items: EntryItem[]][] {
  const groups = new Map<string, EntryItem[]>();
  for (const item of items) groups.set(item.day, [...(groups.get(item.day) ?? []), item]);
  return [...groups].sort((a, b) => b[0].localeCompare(a[0]));
}

export function dayLabel(day: string, now = new Date()): string {
  const date = formatDateDe(`${day}T00:00`);
  if (day === toLocalDayKey(now)) return `Heute, ${date}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return day === toLocalDayKey(yesterday) ? `Gestern, ${date}` : date;
}
