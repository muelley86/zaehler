import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Crosshair, Map as MapIcon, MapPin } from 'lucide-react';

import { Button, EmptyState, MultiSelectDropdown, Sheet, TextField } from '@/components/ui';
import type { DropdownOption } from '@/components/ui';
import { LocationMap } from '@/components/LocationMap';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { setCodec, useStickyState } from '@/lib/useStickyState';
import type { LocationRead, MainLocationRead, MeasuringPointRead } from '@/lib/types';

import { CreateTitle } from '../_shared/CreateTitle';
import { DeleteAction } from '../_shared/DeleteAction';
import { MasterDataList } from '../_shared/MasterDataList';

// Default-Karten-Zentrum (Kassel, Mitte Deutschland) wenn der User noch
// keine Koordinaten hat und auf "Auf Karte wählen" klickt.
const DEFAULT_LAT = 51.16;
const DEFAULT_LNG = 10.45;

// Session-Memory des Hauptstandort-Filters („Filter merken").
const FILTER_NS = 'filters.adminLocations.';
const isIdMember = (x: unknown): x is number | null => x === null || typeof x === 'number';
const ID_CODEC = setCodec<number | null>(isIdMember);

export function LocationsAdminPage() {
  const [locations, setLocations] = useState<LocationRead[] | null>(null);
  const [points, setPoints] = useState<MeasuringPointRead[] | null>(null);
  const [mainLocations, setMainLocations] = useState<MainLocationRead[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<LocationRead | null>(null);
  const { rememberFilters } = useFilterPrefs();
  const [mainFilter, setMainFilter] = useStickyState<Set<number | null>>(
    FILTER_NS + 'mainLocation',
    new Set(),
    rememberFilters,
    ID_CODEC,
  );

  useEffect(() => {
    api
      .get<LocationRead[]>('/locations')
      .then(setLocations)
      .catch((err: unknown) => {
        setError(errorMessage(err, 'Daten konnten nicht geladen werden.'));
      });
    api
      .get<MeasuringPointRead[]>('/measuring-points')
      .then(setPoints)
      .catch(() => {
        /* nicht kritisch — count ist optional */
      });
    api
      .get<MainLocationRead[]>('/main-locations')
      .then(setMainLocations)
      .catch(() => {
        /* nicht kritisch — Dropdown ist optional, leeres Default-Set */
      });
  }, [tick]);

  const refresh = () => setTick((t) => t + 1);

  const mpCountByLocation = useMemo(() => {
    const map = new Map<number, number>();
    points?.forEach((mp) => {
      if (mp.location_id !== null) map.set(mp.location_id, (map.get(mp.location_id) ?? 0) + 1);
    });
    return map;
  }, [points]);

  // Pills aus den geladenen Standorten ableiten — nur Hauptstandorte, die
  // tatsächlich vorkommen (analog zum Standort-Filter in ReadingsListPage).
  const mainLocationPills = useMemo(() => {
    const map = new Map<number, string>();
    (locations ?? []).forEach((loc) => {
      if (loc.main_location_id !== null && !map.has(loc.main_location_id)) {
        map.set(loc.main_location_id, loc.main_location_name ?? `#${loc.main_location_id}`);
      }
    });
    return Array.from(map.entries());
  }, [locations]);
  const hasUnassigned = (locations ?? []).some((l) => l.main_location_id === null);

  const filtered = useMemo(
    () =>
      (locations ?? []).filter(
        (loc) => mainFilter.size === 0 || mainFilter.has(loc.main_location_id),
      ),
    [locations, mainFilter],
  );

  return (
    <>
      <CreateTitle title="Zählerstandorte" createLabel="Zählerstandort anlegen">
        {(close) => (
          <LocationCreateForm
            mainLocations={mainLocations}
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

      {mainLocationPills.length > 0 ? (
        <MultiSelectDropdown
          label="Hauptstandort"
          options={[
            ...mainLocationPills.map(([id, name]): DropdownOption<number | null> => ({
              value: id,
              label: name,
            })),
            ...(hasUnassigned
              ? [
                  { value: null, label: 'ohne Hauptstandort' } satisfies DropdownOption<
                    number | null
                  >,
                ]
              : []),
          ]}
          selected={mainFilter}
          onChange={setMainFilter}
        />
      ) : null}

      {locations && locations.length === 0 ? (
        <EmptyState
          icon={<MapPin size={32} />}
          title="Noch keine Standorte"
          description="Standorte helfen, Messstellen sauber zu gruppieren."
        />
      ) : (
        <MasterDataList
          items={locations === null ? null : filtered}
          icon={<MapPin size={18} />}
          getId={(l) => l.id}
          getName={(l) => l.name}
          getSearchText={(l) =>
            [l.name, l.address_city, l.main_location_name].filter(Boolean).join(' ').toLowerCase()
          }
          mpCount={(id) => mpCountByLocation.get(id) ?? 0}
          getDetailHref={(l) => `/admin/standorte/${l.id}`}
          searchPlaceholder="Standort suchen (Name oder Ort)…"
          emptyState={
            <div className="text-tertiary">Keine Standorte für diesen Hauptstandort.</div>
          }
          onEdit={(l) => setEditing(l)}
        />
      )}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Standort bearbeiten">
        {editing ? (
          <>
            <EditForm
              loc={editing}
              mainLocations={mainLocations}
              onSaved={() => {
                setEditing(null);
                refresh();
              }}
              onCancel={() => setEditing(null)}
            />
            <DeleteAction
              label="Zählerstandort löschen"
              question={`Zählerstandort „${editing.name}“ löschen?`}
              text="Messstellen behalten ihre Daten, verlieren aber ihren Standort."
              path={`/locations/${editing.id}`}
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

// ---------------------------------------------------------------------------
// Geo-Picker — gemeinsame Komponente für Create und Edit
// ---------------------------------------------------------------------------

interface GeoPickerProps {
  latitude: string;
  longitude: string;
  onLatitudeChange: (v: string) => void;
  onLongitudeChange: (v: string) => void;
}

function GeoPicker({ latitude, longitude, onLatitudeChange, onLongitudeChange }: GeoPickerProps) {
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  function fetchGps() {
    setGpsError(null);
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation-API in diesem Browser nicht verfügbar.');
      return;
    }
    if (!window.isSecureContext) {
      setGpsError('GPS nur über HTTPS oder localhost — bitte „Auf Karte wählen" nutzen.');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onLatitudeChange(pos.coords.latitude.toFixed(6));
        onLongitudeChange(pos.coords.longitude.toFixed(6));
        setGpsBusy(false);
      },
      (err) => {
        const detail =
          err.code === err.PERMISSION_DENIED
            ? 'Berechtigung verweigert.'
            : err.code === err.POSITION_UNAVAILABLE
              ? 'Position nicht verfügbar.'
              : err.code === err.TIMEOUT
                ? 'Zeitüberschreitung.'
                : err.message;
        setGpsError(`GPS-Fehler: ${detail}`);
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }

  const parsedLat = Number.parseFloat(latitude.replace(',', '.'));
  const parsedLng = Number.parseFloat(longitude.replace(',', '.'));
  const initialLat = Number.isFinite(parsedLat) ? parsedLat : DEFAULT_LAT;
  const initialLng = Number.isFinite(parsedLng) ? parsedLng : DEFAULT_LNG;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <TextField
          label="Latitude"
          numeric
          inputMode="decimal"
          placeholder="z. B. 48.137154"
          value={latitude}
          onChange={(e) => onLatitudeChange(e.target.value)}
        />
        <TextField
          label="Longitude"
          numeric
          inputMode="decimal"
          placeholder="z. B. 11.575492"
          value={longitude}
          onChange={(e) => onLongitudeChange(e.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="bordered"
          size="sm"
          leftIcon={<Crosshair size={14} />}
          onClick={fetchGps}
          disabled={gpsBusy}
          fullWidth
        >
          {gpsBusy ? 'GPS …' : 'Aktuelle Position'}
        </Button>
        <Button
          type="button"
          variant="bordered"
          size="sm"
          leftIcon={<MapIcon size={14} />}
          onClick={() => setPickerOpen(true)}
          fullWidth
        >
          Auf Karte wählen
        </Button>
      </div>
      {gpsError ? <div className="text-caption text-danger">{gpsError}</div> : null}

      <Sheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="Position wählen">
        <MapPicker
          initialLatitude={initialLat}
          initialLongitude={initialLng}
          onConfirm={(lat, lng) => {
            onLatitudeChange(lat.toFixed(6));
            onLongitudeChange(lng.toFixed(6));
            setPickerOpen(false);
          }}
          onCancel={() => setPickerOpen(false)}
        />
      </Sheet>
    </div>
  );
}

interface NominatimHit {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

function MapPicker({
  initialLatitude,
  initialLongitude,
  onConfirm,
  onCancel,
}: {
  initialLatitude: number;
  initialLongitude: number;
  onConfirm: (lat: number, lng: number) => void;
  onCancel: () => void;
}) {
  const [lat, setLat] = useState(initialLatitude);
  const [lng, setLng] = useState(initialLongitude);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<NominatimHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  async function search() {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setSearchError(null);
    try {
      const url =
        'https://nominatim.openstreetmap.org/search' +
        `?format=jsonv2&limit=5&addressdetails=0&q=${encodeURIComponent(q)}`;
      const r = await fetch(url, { headers: { 'Accept-Language': 'de' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as NominatimHit[];
      setHits(data);
      if (data.length === 0) setSearchError('Keine Treffer.');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Suche fehlgeschlagen.');
      setHits([]);
    } finally {
      setSearching(false);
    }
  }

  function pickHit(hit: NominatimHit) {
    const la = Number.parseFloat(hit.lat);
    const ln = Number.parseFloat(hit.lon);
    if (Number.isFinite(la) && Number.isFinite(ln)) {
      setLat(la);
      setLng(ln);
      setHits([]);
      setQuery(hit.display_name.split(',')[0] ?? '');
    }
  }

  // Suchfeld → optional Trefferliste → Karte → Koord-Zeile → Buttons.
  // Höhen sind so dimensioniert, dass alles in 90vh-Sheet auf iPhone-SE
  // ohne Scrollen Platz findet.
  return (
    <div className="space-y-2">
      {/* KEIN <form> hier — wir sind innerhalb der Edit-/Create-Form, und
          nested forms sind HTML-invalide (Browser flacht sie ab → der Submit
          würde die äußere Form abschicken und das Sheet schließen). Stattdessen
          Suche per Button-Click + Enter-Listener am Eingabefeld. */}
      <div className="flex gap-2">
        <TextField
          type="text"
          placeholder="Adresse oder Ortsname suchen"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void search();
            }
          }}
          className="flex-1"
        />
        <Button type="button" variant="bordered" disabled={searching} onClick={() => void search()}>
          {searching ? '…' : 'Suchen'}
        </Button>
      </div>

      {hits.length > 0 ? (
        <ul className="max-h-[140px] overflow-y-auto rounded-card border-hairline border-border bg-surface-solid">
          {hits.map((hit) => (
            <li key={hit.place_id} className="border-b-hairline border-separator last:border-b-0">
              <button
                type="button"
                onClick={() => pickHit(hit)}
                className="w-full px-3 py-2 text-left transition-colors hover:bg-fill"
              >
                <div className="truncate text-body-sm text-label">{hit.display_name}</div>
                <div className="num truncate text-caption text-tertiary">
                  {Number.parseFloat(hit.lat).toFixed(4)}, {Number.parseFloat(hit.lon).toFixed(4)}
                </div>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {searchError ? <div className="text-caption text-tertiary">{searchError}</div> : null}

      <LocationMap
        latitude={lat}
        longitude={lng}
        height={200}
        interactive
        onChange={(la, ln) => {
          setLat(la);
          setLng(ln);
        }}
      />

      <div className="num text-center text-caption text-tertiary">
        {lat.toFixed(6)}, {lng.toFixed(6)}
      </div>

      <div className="flex gap-2 pt-1">
        <Button type="button" variant="bordered" onClick={onCancel} fullWidth>
          Abbrechen
        </Button>
        <Button type="button" variant="filled" onClick={() => onConfirm(lat, lng)} fullWidth>
          Position übernehmen
        </Button>
      </div>

      <div className="text-center text-[10px] text-tertiary">
        Suche via{' '}
        <a
          href="https://nominatim.openstreetmap.org/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          OpenStreetMap Nominatim
        </a>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Validation-Helper
// ---------------------------------------------------------------------------

function parseGeo(
  latitudeStr: string,
  longitudeStr: string,
): { lat: number | null; lng: number | null; error: string | null } {
  const latTrim = latitudeStr.trim();
  const lngTrim = longitudeStr.trim();
  if (!latTrim && !lngTrim) return { lat: null, lng: null, error: null };
  if (!latTrim || !lngTrim) {
    return {
      lat: null,
      lng: null,
      error: 'Latitude und Longitude beide angeben oder beide leer lassen.',
    };
  }
  const lat = Number.parseFloat(latTrim.replace(',', '.'));
  const lng = Number.parseFloat(lngTrim.replace(',', '.'));
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { lat: null, lng: null, error: 'Latitude muss zwischen -90 und 90 liegen.' };
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { lat: null, lng: null, error: 'Longitude muss zwischen -180 und 180 liegen.' };
  }
  return { lat, lng, error: null };
}

// ---------------------------------------------------------------------------
// Edit-Form
// ---------------------------------------------------------------------------

function MainLocationSelect({
  value,
  onChange,
  options,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  options: MainLocationRead[];
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-caption-bold text-secondary">Hauptstandort</span>
      <select
        value={value === null ? '' : String(value)}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        className="block w-full rounded-pill border-hairline border-border bg-fill px-3 py-2 text-body text-label md:text-body-sm"
      >
        <option value="">— keiner —</option>
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function AddressFields({
  street,
  postcode,
  city,
  onChange,
}: {
  street: string;
  postcode: string;
  city: string;
  onChange: (next: { street?: string; postcode?: string; city?: string }) => void;
}) {
  return (
    <>
      <TextField
        label="Straße + Hausnr. (optional)"
        value={street}
        onChange={(e) => onChange({ street: e.target.value })}
      />
      <div className="grid grid-cols-3 gap-2">
        <TextField
          label="PLZ"
          value={postcode}
          onChange={(e) => onChange({ postcode: e.target.value })}
          inputMode="numeric"
          pattern="\d{5}"
          maxLength={5}
        />
        <div className="col-span-2">
          <TextField
            label="Ort"
            value={city}
            onChange={(e) => onChange({ city: e.target.value })}
          />
        </div>
      </div>
    </>
  );
}

function EditForm({
  loc,
  mainLocations,
  onSaved,
  onCancel,
}: {
  loc: LocationRead;
  mainLocations: MainLocationRead[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(loc.name);
  const [note, setNote] = useState(loc.note ?? '');
  const [latitude, setLatitude] = useState(loc.latitude !== null ? String(loc.latitude) : '');
  const [longitude, setLongitude] = useState(loc.longitude !== null ? String(loc.longitude) : '');
  const [street, setStreet] = useState(loc.address_street ?? '');
  const [postcode, setPostcode] = useState(loc.address_postcode ?? '');
  const [city, setCity] = useState(loc.address_city ?? '');
  const [mainLocationId, setMainLocationId] = useState<number | null>(loc.main_location_id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const geo = parseGeo(latitude, longitude);
    if (geo.error) {
      setError(geo.error);
      return;
    }
    setBusy(true);
    try {
      const body: Record<string, unknown> = { name, note: note || null };
      if (geo.lat === null && geo.lng === null) {
        // Nur senden wenn vorher Koordinaten gesetzt waren — Backend
        // unterscheidet PATCH-leer (= unverändert) von clear_coordinates.
        if (loc.latitude !== null || loc.longitude !== null) {
          body['clear_coordinates'] = true;
        }
      } else {
        body['latitude'] = geo.lat;
        body['longitude'] = geo.lng;
      }
      // Adressfelder: leeren String schicken um zu loeschen; sonst nur,
      // wenn veraendert. Backend strippt und mapt "" → NULL.
      const addressEntries: Array<[string, string, string | null]> = [
        ['address_street', street, loc.address_street],
        ['address_postcode', postcode, loc.address_postcode],
        ['address_city', city, loc.address_city],
      ];
      for (const [key, current, original] of addressEntries) {
        const trimmed = current.trim();
        const target = trimmed || null;
        if (target !== original) body[key] = trimmed;
      }
      // Hauptstandort: ``null`` allein lassen Backend als „nicht aendern"
      // interpretieren — explizit ``clear_main_location: true`` senden, wenn
      // der User die Zuordnung entfernt hat.
      if (mainLocationId === null && loc.main_location_id !== null) {
        body['clear_main_location'] = true;
      } else if (mainLocationId !== null && mainLocationId !== loc.main_location_id) {
        body['main_location_id'] = mainLocationId;
      }
      await api.patch(`/locations/${loc.id}`, body);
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
      <MainLocationSelect
        value={mainLocationId}
        onChange={setMainLocationId}
        options={mainLocations}
      />
      <AddressFields
        street={street}
        postcode={postcode}
        city={city}
        onChange={(next) => {
          if (next.street !== undefined) setStreet(next.street);
          if (next.postcode !== undefined) setPostcode(next.postcode);
          if (next.city !== undefined) setCity(next.city);
        }}
      />
      <GeoPicker
        latitude={latitude}
        longitude={longitude}
        onLatitudeChange={setLatitude}
        onLongitudeChange={setLongitude}
      />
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

// ---------------------------------------------------------------------------
// Create-Form
// ---------------------------------------------------------------------------

/**
 * Das eigentliche Anlege-Formular — ohne Rahmen, damit es auch außerhalb der
 * Standort-Verwaltung nutzbar ist (z. B. im Sheet „Neuer Standort" des
 * Messstellen-Formulars, siehe ``LocationSelectField``).
 */
export function LocationCreateForm({
  onCreated,
  mainLocations,
}: {
  onCreated: (created: LocationRead) => void;
  mainLocations: MainLocationRead[];
}) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [street, setStreet] = useState('');
  const [postcode, setPostcode] = useState('');
  const [city, setCity] = useState('');
  const [mainLocationId, setMainLocationId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const geo = parseGeo(latitude, longitude);
    if (geo.error) {
      setError(geo.error);
      return;
    }
    setBusy(true);
    try {
      const body: Record<string, unknown> = { name, note: note || null };
      if (geo.lat !== null && geo.lng !== null) {
        body['latitude'] = geo.lat;
        body['longitude'] = geo.lng;
      }
      if (street.trim()) body['address_street'] = street.trim();
      if (postcode.trim()) body['address_postcode'] = postcode.trim();
      if (city.trim()) body['address_city'] = city.trim();
      if (mainLocationId !== null) body['main_location_id'] = mainLocationId;
      const created = await api.post<LocationRead>('/locations', body);
      setName('');
      setNote('');
      setLatitude('');
      setLongitude('');
      setStreet('');
      setPostcode('');
      setCity('');
      setMainLocationId(null);
      onCreated(created);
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
        placeholder="z. B. Keller"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
      />
      <TextField label="Notiz (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <MainLocationSelect
        value={mainLocationId}
        onChange={setMainLocationId}
        options={mainLocations}
      />
      <AddressFields
        street={street}
        postcode={postcode}
        city={city}
        onChange={(next) => {
          if (next.street !== undefined) setStreet(next.street);
          if (next.postcode !== undefined) setPostcode(next.postcode);
          if (next.city !== undefined) setCity(next.city);
        }}
      />
      <GeoPicker
        latitude={latitude}
        longitude={longitude}
        onLatitudeChange={setLatitude}
        onLongitudeChange={setLongitude}
      />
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
