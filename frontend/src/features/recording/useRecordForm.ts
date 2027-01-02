/** Formular der Messstelle aus dem Speicher (`formStore`), solange es angezeigt wird. */

import { useEffect, useMemo, useSyncExternalStore } from 'react';

import type { DeliveryInput } from './deliveryState';
import {
  editForm,
  readForm,
  renewForm,
  subscribeForms,
  takeFinished,
  watchForm,
} from './formStore';
import type { FormKey, FormState } from './formStore';
import { MAX_PHOTOS } from './PhotoPicker';
import type { ReadingTime } from './recordDraft';
import { editDelivery, showMode, submitDelivery, takeDelivered } from './saveDelivery';
import { finishUnsent } from './saveForm';
import type { StoredReading } from './saveMessages';

/**
 * Änderungen gehen vom gespeicherten Formular aus, nicht vom angezeigten: Nach
 * Mitternacht ist es leer, und Gestriges darf nicht hineingeraten.
 */
function actionsFor(key: FormKey) {
  return {
    setValue: (registerId: number, raw: string) =>
      editForm(key, ({ values }) => ({ values: { ...values, [registerId]: raw } })),
    setTime: (time: ReadingTime) => editForm(key, () => ({ time })),
    setNote: (note: string) => editForm(key, () => ({ note })),
    addPhotos: (files: File[]) =>
      editForm(key, ({ photos }) => ({ photos: [...photos, ...files].slice(0, MAX_PHOTOS) })),
    removePhoto: (file: File) =>
      editForm(key, ({ photos }) => ({ photos: photos.filter((photo) => photo !== file) })),
    finishUnsent: (registerIds: number[]) => finishUnsent(key, registerIds),
    showMode: (mode: FormState['mode']) => showMode(key, mode),
    editDelivery: (change: Partial<DeliveryInput>) => editDelivery(key, change),
    submitDelivery: (registerId: number) => submitDelivery(key, registerId),
  };
}

export type FormActions = ReturnType<typeof actionsFor>;

interface FormEvents {
  /** Ein Speichern ist zu Ende, auch eines, das eine frühere Instanz begonnen hat. */
  onSettled: () => void;
  /** Das Erfassen ist vor dieser Ansicht fertig geworden; genau einmal. Ohne Stände: eine Lieferung. */
  onFinished: (stored: StoredReading[], message: string) => void;
}

export function useRecordForm(
  key: FormKey,
  { onSettled, onFinished }: FormEvents,
): { form: FormState; actions: FormActions } {
  const form = useSyncExternalStore(subscribeForms, () => readForm(key));
  const actions = useMemo(() => actionsFor(key), [key]);
  useEffect(() => {
    const release = watchForm(key);
    const renew = () => {
      if (document.visibilityState === 'visible') renewForm(key);
    };
    renew();
    document.addEventListener('visibilitychange', renew);
    return () => {
      document.removeEventListener('visibilitychange', renew);
      release();
    };
  }, [key]);

  // Als Aufräumfunktion: läuft, sobald `saving` endet.
  const { saving, finished, delivery } = form;
  useEffect(() => (saving ? onSettled : undefined), [saving, onSettled]);
  useEffect(() => (delivery.saving ? onSettled : undefined), [delivery.saving, onSettled]);

  useEffect(() => {
    if (finished.length === 0) return;
    const done = takeFinished(key);
    if (done) onFinished(done.stored, done.message);
  }, [finished, key, onFinished]);

  // Die Lieferung meldet ihr Formular selbst.
  useEffect(() => {
    if (delivery.finished && takeDelivered(key)) onFinished([], '');
  }, [delivery.finished, key, onFinished]);
  return { form, actions };
}
