import { useRef, useState } from 'react';
import { Camera, ImageIcon, ImageOff, X } from 'lucide-react';

import { Button } from '@/components/ui';
import { useObjectUrl } from '@/lib/useObjectUrl';

const MAX_PHOTOS = 6;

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
        className="absolute -top-1.5 -right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-danger-fill text-white shadow-sm"
      >
        <X size={13} />
      </button>
    </div>
  );
}

export function PhotoPicker({
  photos,
  onChange,
}: {
  photos: File[];
  onChange: (files: File[]) => void;
}) {
  // Zwei separate Inputs: Kamera mit ``capture``, Galerie ohne. Auf
  // iOS-Standalone-PWAs faellt der Picker ohne ``capture`` oft trotzdem
  // direkt auf die Kamera zurueck. Mit zwei Inputs entscheidet der User
  // schon per Button-Klick eindeutig. Galerie erlaubt Mehrfachauswahl.
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const full = photos.length >= MAX_PHOTOS;

  function addFiles(picked: FileList | null) {
    if (!picked || picked.length === 0) return;
    const room = MAX_PHOTOS - photos.length;
    onChange([...photos, ...Array.from(picked).slice(0, room)]);
  }

  function open(ref: React.RefObject<HTMLInputElement | null>) {
    if (!ref.current) return;
    ref.current.value = '';
    ref.current.click();
  }

  return (
    <div className="space-y-3">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => addFiles(e.target.files)}
        className="hidden"
        data-testid="record-photo-camera-input"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => addFiles(e.target.files)}
        className="hidden"
        data-testid="record-photo-gallery-input"
      />
      {photos.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {photos.map((file, idx) => (
            <PhotoThumb
              key={idx}
              file={file}
              onRemove={() => onChange(photos.filter((_, i) => i !== idx))}
            />
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          variant="bordered"
          size="sm"
          leftIcon={<Camera size={16} />}
          onClick={() => open(cameraInputRef)}
          disabled={full}
        >
          Foto aufnehmen
        </Button>
        <Button
          type="button"
          variant="bordered"
          size="sm"
          leftIcon={<ImageIcon size={16} />}
          onClick={() => open(galleryInputRef)}
          disabled={full}
        >
          Aus Galerie
        </Button>
        <span className="text-caption text-tertiary">
          {photos.length}/{MAX_PHOTOS}
        </span>
      </div>
    </div>
  );
}
