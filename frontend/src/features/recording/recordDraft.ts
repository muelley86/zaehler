/**
 * Angefangene Eingaben je Benutzer und Messstelle im `sessionStorage`, damit ein
 * Neuladen (App-Update, Kamera) sie nicht kostet. Sie gelten nur am selben Tag.
 * Im selben Objekt liegt der Rundgang (`round`); andere Felder bleiben beim
 * Schreiben stehen. Ein gesperrter oder voller Speicher stört das Erfassen nicht.
 */

export type ReadingTime =
  { kind: 'now' } | { kind: 'at'; input: string } | { kind: 'monthEnd'; month: string };

/** Angefangene Lieferung. */
export interface DeliveryDraft {
  /** `null`: das erste nachfüllbare Register. */
  registerId: number | null;
  amount: string;
  /** datetime-local-String. */
  at: string;
  note: string;
  /** Beim letzten Schreiben war sie unterwegs; ob sie ankam, ist offen. */
  sending: boolean;
}

export interface RecordDraft {
  /** Register → Eingabe, wie getippt. */
  values: Record<number, string>;
  time: ReadingTime;
  note: string;
  /** Fehlt ohne Menge und Notiz. */
  delivery?: DeliveryDraft | undefined;
}

type JsonObject = Record<string, unknown>;

const keyOf = (userId: number): string => `app.record.${userId}`;

export const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function readSession(userId: number): JsonObject {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(keyOf(userId)) ?? 'null');
    return isObject(parsed) ? parsed : {};
  } catch {
    return {}; // Speicher gesperrt oder Inhalt kaputt
  }
}

export function writeSession(userId: number, session: JsonObject): void {
  try {
    if (Object.keys(session).length === 0) window.sessionStorage.removeItem(keyOf(userId));
    else window.sessionStorage.setItem(keyOf(userId), JSON.stringify(session));
  } catch {
    /* Speicher gesperrt oder voll: Die Eingabe steht weiter im Formular. */
  }
}

function parseTime(value: unknown): ReadingTime | null {
  if (!isObject(value)) return null;
  const { kind, input, month } = value;
  if (kind === 'now') return { kind };
  if (kind === 'at' && typeof input === 'string') return { kind, input };
  if (kind === 'monthEnd' && typeof month === 'string') return { kind, month };
  return null;
}

function parseValues(value: unknown): Record<number, string> | null {
  if (!isObject(value)) return null;
  const values: Record<number, string> = {};
  for (const [id, raw] of Object.entries(value)) {
    if (!/^\d+$/.test(id) || typeof raw !== 'string') return null;
    values[Number(id)] = raw;
  }
  return values;
}

function parseDelivery(value: unknown): DeliveryDraft | null {
  if (!isObject(value)) return null;
  const { registerId, amount, at, note, sending } = value;
  if (registerId !== null && typeof registerId !== 'number') return null;
  if (typeof amount !== 'string' || typeof at !== 'string' || typeof note !== 'string') return null;
  return { registerId, amount, at, note, sending: sending === true };
}

export function readDraft(userId: number, mpId: number, today: string): RecordDraft | null {
  const { drafts } = readSession(userId);
  const stored = isObject(drafts) ? drafts[mpId] : null;
  if (!isObject(stored) || stored['day'] !== today) return null;
  const values = parseValues(stored['values']);
  const time = parseTime(stored['time']);
  const note = stored['note'];
  const delivery = parseDelivery(stored['delivery']);
  if (!values || !time || typeof note !== 'string') return null;
  return { values, time, note, ...(delivery ? { delivery } : {}) };
}

export const isBlank = (values: Record<number, string>): boolean =>
  Object.values(values).every((raw) => raw.trim() === '');

/** Der Zeitpunkt allein zählt nicht als Eingabe. */
function isEmpty({ values, note, delivery }: RecordDraft): boolean {
  return note.trim() === '' && isBlank(values) && delivery === undefined;
}

/** Leerer Entwurf → löschen. Entwürfe früherer Tage fallen dabei weg. */
export function writeDraft(userId: number, mpId: number, draft: RecordDraft, today: string): void {
  const { drafts, ...others } = readSession(userId);
  const kept = Object.entries(isObject(drafts) ? drafts : {}).filter(
    ([id, stored]) =>
      id !== String(mpId) &&
      isObject(stored) &&
      typeof stored['day'] === 'string' &&
      stored['day'] >= today,
  );
  const next = Object.fromEntries(
    isEmpty(draft) ? kept : [...kept, [String(mpId), { day: today, ...draft }]],
  );
  writeSession(userId, Object.keys(next).length === 0 ? others : { ...others, drafts: next });
}

/** Änderung an einer vorhandenen Eingabe. */
type DraftEdit = (
  draft: Pick<RecordDraft, 'values' | 'note'>,
) => Pick<RecordDraft, 'values' | 'note'>;

/**
 * Nimmt einen gespeicherten Stand heraus, mit dem letzten auch die Notiz. Was
 * der Benutzer inzwischen geändert hat, bleibt.
 */
export function withoutStored(
  stored: { registerId: number; raw: string },
  sentNote: string,
): DraftEdit {
  return ({ values, note }) => {
    if (values[stored.registerId] !== stored.raw) return { values, note };
    const rest = Object.fromEntries(
      Object.entries(values).filter(([id]) => Number(id) !== stored.registerId),
    );
    return { values: rest, note: isBlank(rest) && note === sentNote ? '' : note };
  };
}

/** Bewusstes Abmelden: alles Angefangene dieses Benutzers löschen. */
export function clearRecordSession(userId: number): void {
  writeSession(userId, {});
}
