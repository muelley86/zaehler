import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Camera, ImageIcon, ImageOff, X } from 'lucide-react';

import { Button } from '@/components/ui';
import { useObjectUrl } from '@/lib/useObjectUrl';

/** Wie `MAX_PHOTOS_PER_READING` im Backend. */
export const MAX_PHOTOS = 6;

function PhotoThumb({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useObjectUrl(file);
  // HEIC/HEIF (iPhone-Standard) kann von Desktop-/Android-Browsern nicht im
  // ``<img>`` dekodiert werden → ohne Abfangen erscheint das Broken-Image-Icon
  // (rotes X). Wir zeigen stattdessen einen Platzhalter; Upload + spätere
  // Server-JPEG-Ansicht sind davon unberührt.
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
          alt="Vorschau"
          onError={() => setError(true)}
          className="h-20 w-20 rounded-card border-hairline border-border object-cover"
        />
      ) : null}
      {error ? (
        <div className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-card border-hairline border-border bg-fill px-1 text-center text-tertiary">
          <ImageOff size={20} />
          <span className="text-[10px] leading-tight">Vorschau n. verfügbar</span>
        </div>
      ) : null}
      <button
        type="button"
        onClick={onRemove}
        aria-label="Foto entfernen"
        className="absolute -top-3.5 -right-3.5 flex h-10 w-10 items-center justify-center rounded-full"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-danger-fill text-white">
          <X size={13} aria-hidden />
        </span>
      </button>
    </div>
  );
}

interface PhotoSourceProps {
  label: string;
  icon: ReactNode;
  testId: string;
  disabled: boolean;
  onAdd: (files: File[]) => void;
  /** Nur Kamera; sonst Galerie mit Mehrfachauswahl. */
  camera?: boolean;
}

// Je Quelle ein eigenes Input: Auf iOS-Standalone-PWAs faellt der Picker ohne
// ``capture`` oft trotzdem direkt auf die Kamera zurueck. Mit zwei Inputs
// entscheidet der User schon per Button-Klick eindeutig.
function PhotoSource({ label, icon, testId, disabled, onAdd, camera = false }: PhotoSourceProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function open() {
    if (!inputRef.current) return;
    inputRef.current.value = '';
    inputRef.current.click();
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        {...(camera ? { capture: 'environment' } : { multiple: true })}
        onChange={(e) => {
          if (e.target.files?.length) onAdd(Array.from(e.target.files));
        }}
        className="hidden"
        data-testid={testId}
      />
      <Button variant="bordered" size="sm" leftIcon={icon} onClick={open} disabled={disabled}>
        {label}
      </Button>
    </>
  );
}

interface PhotoPickerProps {
  photos: File[];
  /** Begrenzt selbst auf `MAX_PHOTOS`. */
  onAdd: (files: File[]) => void;
  onRemove: (file: File) => void;
}

export function PhotoPicker({ photos, onAdd, onRemove }: PhotoPickerProps) {
  const full = photos.length >= MAX_PHOTOS;
  return (
    <div className="space-y-3">
      {photos.length > 0 ? (
        <div className="flex flex-wrap gap-3.5 pt-3.5">
          {photos.map((file, idx) => (
            <PhotoThumb key={idx} file={file} onRemove={() => onRemove(file)} />
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <PhotoSource
          label="Foto aufnehmen"
          icon={<Camera size={16} />}
          testId="record-photo-camera-input"
          disabled={full}
          onAdd={onAdd}
          camera
        />
        <PhotoSource
          label="Aus Galerie"
          icon={<ImageIcon size={16} />}
          testId="record-photo-gallery-input"
          disabled={full}
          onAdd={onAdd}
        />
        <span className="text-caption text-tertiary">
          {photos.length}/{MAX_PHOTOS}
        </span>
      </div>
    </div>
  );
}
