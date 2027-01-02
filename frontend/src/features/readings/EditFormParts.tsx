import { Button } from '@/components/ui';

export interface EditFormProps {
  onSaved: () => void;
  onCancel: () => void;
  /** Liegt außen: Während des Speicherns bleibt der Dialog offen, damit ein Fehler sichtbar wird. */
  busy: boolean;
  setBusy: (busy: boolean) => void;
}

export function EditButtons({ busy, onCancel }: Pick<EditFormProps, 'busy' | 'onCancel'>) {
  return (
    <div className="flex gap-2">
      <Button type="submit" variant="filled" disabled={busy} fullWidth>
        {busy ? 'Speichere…' : 'Speichern'}
      </Button>
      <Button onClick={onCancel} disabled={busy}>
        Abbrechen
      </Button>
    </div>
  );
}
