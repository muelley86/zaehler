/** Einen Stand nachträglich ändern: Wert, Zeitpunkt, Notiz und Fotos. */

import { useRef, useState, type FormEvent } from 'react';
import { TriangleAlert } from 'lucide-react';

import { Button, TextField } from '@/components/ui';
import { ApiError, api, isPlausibilityWarning } from '@/lib/api';
import { localInputToIso, parseDe, toInputDateTime } from '@/lib/format';
import { tryGetDeviceLocation } from '@/lib/geo';
import type { ReadingRead } from '@/lib/types';

import { EditButtons, type EditFormProps } from './EditFormParts';
import type { ReadingItem } from './entryItems';
import { registerText } from './entryText';
import { PhotoEditField } from './PhotoEditField';
import { saveErrorText } from './saveErrorText';

interface ReadingEditFormProps extends EditFormProps {
  item: ReadingItem;
  /** Der Stand ist gespeichert, die Fotos noch nicht alle. */
  onPartlySaved: () => void;
}

/** Entfernt und ergänzt Fotos. Ein zweiter Versuch überspringt, was schon erledigt ist. */
function usePhotoChanges(reading: ReadingRead) {
  const [pending, setPending] = useState<File[]>([]);
  const [removeIds, setRemoveIds] = useState<number[]>([]);
  const removed = useRef(new Set<number>());

  async function apply(): Promise<void> {
    for (const id of removeIds) {
      if (removed.current.has(id)) continue;
      await api.delete(`/readings/${reading.id}/photos/${id}`);
      removed.current.add(id);
    }
    if (pending.length === 0) return;
    // iOS entfernt den Ort aus den Bilddaten; der Server nutzt ihn nur, wenn er dort fehlt.
    const position = await tryGetDeviceLocation();
    for (const file of pending) {
      const data = new FormData();
      data.append('photo', file);
      if (position) {
        data.append('gps_lat', String(position.lat));
        data.append('gps_lon', String(position.lon));
      }
      await api.upload<ReadingRead>(`/readings/${reading.id}/photos`, data, 'POST');
      setPending((prev) => prev.filter((other) => other !== file));
    }
  }

  const field = (
    <PhotoEditField
      readingId={reading.id}
      existing={reading.photos}
      pending={pending}
      removeIds={removeIds}
      onAdd={(files) => setPending((prev) => [...prev, ...files])}
      onRemovePending={(index) => setPending((prev) => prev.filter((_, i) => i !== index))}
      onToggleExisting={(id) =>
        setRemoveIds((prev) =>
          prev.includes(id) ? prev.filter((other) => other !== id) : [...prev, id],
        )
      }
    />
  );
  return { apply, field };
}

export function ReadingEditForm(props: ReadingEditFormProps) {
  const { item, onSaved, onPartlySaved, onCancel, busy, setBusy } = props;
  const { reading, info } = item;
  const initialValue = reading.value.replace('.', ',');
  const initialAt = toInputDateTime(reading.reading_at);
  const [value, setValue] = useState(initialValue);
  const [readingAt, setReadingAt] = useState(initialAt);
  const [note, setNote] = useState(reading.note ?? '');
  const [error, setError] = useState<string | null>(null);
  /** Einwand des Servers; gilt nur für die Werte, zu denen er kam. */
  const [warning, setWarning] = useState<string | null>(null);
  const photos = usePhotoChanges(reading);
  const valueRef = useRef<HTMLInputElement>(null);

  async function save(acknowledge: boolean) {
    setBusy(true);
    setError(null);
    setWarning(null);
    try {
      await api.patch(`/readings/${reading.id}`, {
        note: note || null,
        acknowledge_warnings: acknowledge,
        // Nur bei Änderung: Das Feld kennt keine Sekunden und verschöbe ein
        // Monatsende 23:59:59 sonst auf 23:59:00.
        ...(readingAt === initialAt ? {} : { reading_at: localInputToIso(readingAt) }),
        ...(value === initialValue ? {} : { value: parseDe(value) }),
      });
      onPartlySaved();
      await photos.apply();
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && isPlausibilityWarning(err)) {
        setWarning(err.problem.detail ?? err.problem.title);
      } else {
        setError(saveErrorText(err));
      }
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void save(false);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-body-sm text-secondary">
        {info.mpName}, <span className="num">{registerText(item)}</span>
      </p>
      <TextField
        ref={valueRef}
        label={`Stand (${info.unit})`}
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setWarning(null);
        }}
        numeric
      />
      <TextField
        label="Ablesezeitpunkt"
        type="datetime-local"
        value={readingAt}
        onChange={(e) => {
          setReadingAt(e.target.value);
          setWarning(null);
        }}
      />
      <TextField
        label="Notiz"
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={error}
      />
      {photos.field}
      {warning ? (
        <div
          role="alert"
          className="space-y-2.5 rounded-card border-hairline border-warning/40 bg-warning/10 p-3 text-body-sm text-secondary"
        >
          <p className="flex items-start gap-2">
            <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-warning" />
            <span className="min-w-0 break-words">{warning}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="bordered" onClick={() => void save(true)}>
              Trotzdem speichern
            </Button>
            <Button size="sm" variant="plain" onClick={() => valueRef.current?.focus()}>
              Korrigieren
            </Button>
          </div>
        </div>
      ) : null}
      <EditButtons busy={busy} onCancel={onCancel} />
    </form>
  );
}
