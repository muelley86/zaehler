/** Fotos beim Bearbeiten: vorhandene zum Entfernen vormerken, neue hinzufügen. */

import { useRef, useState } from 'react';
import { Camera, ImageIcon, ImageOff, X } from 'lucide-react';

import { Button, cx } from '@/components/ui';
import type { ReadingPhotoRead } from '@/lib/types';
import { useObjectUrl } from '@/lib/useObjectUrl';

const MAX_PHOTOS_PER_READING = 6;

export function PhotoEditField({
  readingId,
  existing,
  pending,
  removeIds,
  onAdd,
  onRemovePending,
  onToggleExisting,
}: {
  readingId: number;
  existing: ReadingPhotoRead[];
  pending: File[];
  removeIds: number[];
  onAdd: (files: File[]) => void;
  onRemovePending: (idx: number) => void;
  onToggleExisting: (photoId: number) => void;
}) {
  // Zwei separate Inputs: ``capture`` zwingt iOS in die Kamera, ohne
  // ``capture`` greift der System-Picker (Mehrfachauswahl).
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  // Aktuelle Gesamtzahl = behaltene Bestands-Fotos + neue.
  const keptExisting = existing.filter((p) => !removeIds.includes(p.id)).length;
  const total = keptExisting + pending.length;
  const full = total >= MAX_PHOTOS_PER_READING;

  function addFiles(picked: FileList | null) {
    if (!picked || picked.length === 0) return;
    onAdd(Array.from(picked).slice(0, MAX_PHOTOS_PER_READING - total));
  }

  function open(ref: React.RefObject<HTMLInputElement | null>) {
    if (!ref.current) return;
    ref.current.value = '';
    ref.current.click();
  }

  return (
    <div className="space-y-2">
      <div className="text-caption-bold text-tertiary">Fotos ({total}/6)</div>
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => addFiles(e.target.files)}
        className="hidden"
        data-testid="edit-photo-camera-input"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => addFiles(e.target.files)}
        className="hidden"
        data-testid="edit-photo-gallery-input"
      />
      <div className="flex flex-wrap gap-2">
        {existing.map((p) => {
          const markedForRemoval = removeIds.includes(p.id);
          return (
            <div key={p.id} className="relative">
              <img
                src={`/api/v1/readings/${readingId}/photos/${p.id}`}
                alt="Foto"
                className={cx(
                  'h-20 w-20 rounded-card border-hairline border-border object-cover',
                  markedForRemoval && 'opacity-30',
                )}
              />
              <button
                type="button"
                onClick={() => onToggleExisting(p.id)}
                aria-label={markedForRemoval ? 'Doch behalten' : 'Foto entfernen'}
                className={cx(
                  'absolute -top-1.5 -right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-white shadow-sm',
                  markedForRemoval ? 'bg-secondary' : 'bg-danger-fill',
                )}
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
        {pending.map((file, idx) => (
          <PendingThumb key={idx} file={file} onRemove={() => onRemovePending(idx)} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          variant="bordered"
          size="sm"
          leftIcon={<Camera size={14} />}
          onClick={() => open(cameraInputRef)}
          disabled={full}
        >
          Foto aufnehmen
        </Button>
        <Button
          type="button"
          variant="bordered"
          size="sm"
          leftIcon={<ImageIcon size={14} />}
          onClick={() => open(galleryInputRef)}
          disabled={full}
        >
          Aus Galerie
        </Button>
      </div>
    </div>
  );
}

function PendingThumb({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useObjectUrl(file);
  // HEIC/HEIF (iPhone-Standard) kann von Desktop-/Android-Browsern nicht im
  // ``<img>`` dekodiert werden → ohne Abfangen erscheint das Broken-Image-Icon
  // (rotes X). Wir zeigen stattdessen einen Platzhalter (analog PhotoThumb).
  const [error, setError] = useState(false);
  const [errorFile, setErrorFile] = useState(file);
  if (file !== errorFile) {
    setErrorFile(file);
    setError(false);
  }
  return (
    <div className="relative">
      {url && !error ? (
        <img
          src={url}
          alt="Neu"
          onError={() => setError(true)}
          className="h-20 w-20 rounded-card border-hairline border-primary object-cover"
        />
      ) : null}
      {error ? (
        <div className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-card border-hairline border-primary bg-fill px-1 text-center text-tertiary">
          <ImageOff size={20} />
          <span className="text-[10px] leading-tight">Vorschau n. verfügbar</span>
        </div>
      ) : null}
      <button
        type="button"
        onClick={onRemove}
        aria-label="Verwerfen"
        className="absolute -top-1.5 -right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-danger-fill text-white shadow-sm"
      >
        <X size={13} />
      </button>
    </div>
  );
}
