import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Building2 } from 'lucide-react';

import { Button, EmptyState, Sheet, TextField } from '@/components/ui';
import { ApiError, api, errorMessage } from '@/lib/api';
import type { LocationRead, MainLocationRead } from '@/lib/types';

import { CreateTitle } from '../_shared/CreateTitle';
import { DeleteAction } from '../_shared/DeleteAction';
import { MasterDataList } from '../_shared/MasterDataList';

export function MainLocationsAdminPage() {
  const [items, setItems] = useState<MainLocationRead[] | null>(null);
  const [locations, setLocations] = useState<LocationRead[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<MainLocationRead | null>(null);

  useEffect(() => {
    api
      .get<MainLocationRead[]>('/main-locations')
      .then(setItems)
      .catch((err: unknown) => {
        setError(errorMessage(err, 'Daten konnten nicht geladen werden.'));
      });
    api
      .get<LocationRead[]>('/locations')
      .then(setLocations)
      .catch(() => {
        /* nicht kritisch — count ist optional */
      });
  }, [tick]);

  const refresh = () => setTick((t) => t + 1);

  // Anzahl der zugeordneten Zaehlerstandorte pro Hauptstandort — fuer die
  // Sublabel-Zeile. Locations ohne ``main_location_id`` werden ignoriert.
  const locationCountByMain = useMemo(() => {
    const map = new Map<number, number>();
    locations?.forEach((loc) => {
      if (loc.main_location_id !== null) {
        map.set(loc.main_location_id, (map.get(loc.main_location_id) ?? 0) + 1);
      }
    });
    return map;
  }, [locations]);

  return (
    <>
      <CreateTitle title="Hauptstandorte" createLabel="Hauptstandort anlegen">
        {(close) => (
          <CreateForm
            onCreated={() => {
              close();
              refresh();
            }}
          />
        )}
      </CreateTitle>
      {error ? (
        <div className="rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-danger">
          {error}
        </div>
      ) : null}

      <MasterDataList
        items={items}
        icon={<Building2 size={18} />}
        getId={(m) => m.id}
        getName={(m) => m.name}
        getSearchText={(m) => m.name.toLowerCase()}
        mpCount={(id) => locationCountByMain.get(id) ?? 0}
        formatCount={(n) =>
          n === 0
            ? 'Keine Zählerstandorte'
            : `${n} ${n === 1 ? 'Zählerstandort' : 'Zählerstandorte'}`
        }
        getDetailHref={(m) => `/admin/hauptstandorte/${m.id}`}
        searchPlaceholder="Hauptstandort suchen…"
        emptyState={
          <EmptyState
            icon={<Building2 size={32} />}
            title="Noch keine Hauptstandorte"
            description="Ein Hauptstandort gruppiert mehrere Zählerstandorte zu einer logischen Einheit."
          />
        }
        onEdit={(m) => setEditing(m)}
      />

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Hauptstandort bearbeiten"
      >
        {editing ? (
          <>
            <EditForm
              item={editing}
              onSaved={() => {
                setEditing(null);
                refresh();
              }}
              onCancel={() => setEditing(null)}
            />
            <DeleteAction
              label="Hauptstandort löschen"
              question={`Hauptstandort „${editing.name}“ löschen?`}
              text="Die Zählerstandorte darunter bleiben erhalten, verlieren aber die Zuordnung."
              path={`/main-locations/${editing.id}`}
              onDeleted={() => {
                setEditing(null);
                refresh();
              }}
            />
          </>
        ) : null}
      </Sheet>
    </>
  );
}

function EditForm({
  item,
  onSaved,
  onCancel,
}: {
  item: MainLocationRead;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [note, setNote] = useState(item.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.patch(`/main-locations/${item.id}`, {
        name,
        note: note || null,
      });
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) setError(err.problem.detail ?? err.problem.title);
      else setError('Speichern fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="space-y-3">
      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
      <TextField label="Notiz" value={note} onChange={(e) => setNote(e.target.value)} />
      {error ? (
        <div role="alert" className="text-caption text-danger">
          {error}
        </div>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" variant="filled" disabled={busy} fullWidth>
          {busy ? 'Speichere…' : 'Speichern'}
        </Button>
        <Button type="button" variant="bordered" onClick={onCancel}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
}

function CreateForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post('/main-locations', { name, note: note || null });
      setName('');
      setNote('');
      onCreated();
    } catch (err) {
      if (err instanceof ApiError) setError(err.problem.detail ?? err.problem.title);
      else setError('Anlegen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
      <TextField
        label="Name"
        placeholder="z. B. Hauptgebäude"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
      />
      <TextField label="Notiz (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      {error ? (
        <div role="alert" className="text-caption text-danger">
          {error}
        </div>
      ) : null}
      <Button type="submit" variant="filled" disabled={busy} fullWidth>
        {busy ? 'Speichere…' : 'Anlegen'}
      </Button>
    </form>
  );
}
