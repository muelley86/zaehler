/**
 * Läufe je Formular, auch nachdem es verworfen wurde: jedes Senden und jeder
 * Abschluss ohne Senden. Daran ist zu erkennen, ob seither ein neuer begann.
 */

import type { FormKey } from './formStore';

const counts = new Map<string, number>();

const idOf = ({ userId, mpId }: FormKey): string => `${userId}:${mpId}`;

export const saveCount = (key: FormKey): number => counts.get(idOf(key)) ?? 0;

export const countSave = (key: FormKey): void => void counts.set(idOf(key), saveCount(key) + 1);

export const resetSaveCountsForTests = (): void => counts.clear();
