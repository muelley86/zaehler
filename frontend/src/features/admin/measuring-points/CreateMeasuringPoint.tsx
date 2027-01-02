/** Neue Messstelle: erst die Zählerart, dann die Angaben dazu. */

import { useState, type FormEvent } from 'react';

import { Button, Select, TextField, TypeBadge } from '@/components/ui';
import { LocationSelectField } from '@/features/admin/locations/LocationSelectField';
import { ApiError, api } from '@/lib/api';
import { parseDe, todayIso } from '@/lib/format';
import { HEATING_SOURCE_LABELS, TYPE_LABELS } from '@/lib/meterLabels';
import { DEFAULT_READING_INTERVAL_DAYS } from '@/lib/readingDue';
import type { HeatingSource, LocationRead, MeterType, OwnerRead, SupplierRead } from '@/lib/types';

import { RegisterDraftList, ToggleRow } from './RegisterDraftList';
import { HEATING_PRESETS, type RegisterDraft } from './registerPresets';

const METER_TYPES: MeterType[] = ['electricity', 'water', 'heating'];

interface CreateMeasuringPointProps {
  locations: LocationRead[];
  owners: OwnerRead[];
  suppliers: SupplierRead[];
  onCreated: () => void;
  onCancel: () => void;
}

export function CreateMeasuringPoint(props: CreateMeasuringPointProps) {
  const [type, setType] = useState<MeterType | null>(null);
  if (type !== null)
    return <CreateFormFields type={type} onBack={() => setType(null)} {...props} />;
  return (
    <div className="space-y-2">
      <p className="text-body-sm text-secondary">Was misst der Zähler?</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {METER_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setType(t)}
            className="flex items-center gap-3 rounded-card border-hairline border-border bg-surface-high px-4 py-3 text-left transition-colors hover:bg-fill"
          >
            <TypeBadge type={t} size="md" />
            <span className="text-body font-semibold text-label">{TYPE_LABELS[t]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function CreateFormFields({
  type,
  locations,
  owners,
  suppliers,
  onBack,
  onCancel,
  onCreated,
}: CreateMeasuringPointProps & { type: MeterType; onBack: () => void }) {
  const [name, setName] = useState('');
  const [locationId, setLocationId] = useState<number | null>(null);
  const [ownerId, setOwnerId] = useState<number | null>(null);
  const [supplierId, setSupplierId] = useState<number | null>(null);
  const [serial, setSerial] = useState('');
  const [installedAt, setInstalledAt] = useState(todayIso);

  // Strom
  const [bidi, setBidi] = useState(false);
  const [dual, setDual] = useState(false);
  const [transformerFactor, setTransformerFactor] = useState('');

  // Vertragsnummer + Marktlokation (siehe Typ-Gating beim Submit).
  const [contractNumber, setContractNumber] = useState('');
  const [marketLocation, setMarketLocation] = useState('');

  // Einbauort (alle Typen)
  const [installationLocation, setInstallationLocation] = useState('');

  // Kostenstelle (alle Typen, optional)
  const [kostenstelle, setKostenstelle] = useState('');

  // Ableseintervall in Tagen (alle Typen, Default 35)
  const [readingInterval, setReadingInterval] = useState(String(DEFAULT_READING_INTERVAL_DAYS));

  // Heizung
  const [heatingSource, setHeatingSource] = useState<HeatingSource>('oil');
  const [registers, setRegisters] = useState<RegisterDraft[]>(HEATING_PRESETS.oil);
  const [tankCapacity, setTankCapacity] = useState('');

  function applyPreset(src: HeatingSource) {
    setHeatingSource(src);
    setRegisters(HEATING_PRESETS[src].map((r) => ({ ...r })));
  }

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        name,
        type,
        location_id: locationId,
        is_bidirectional: bidi,
        has_dual_tariff: dual,
        serial_number: serial,
        installed_at: installedAt,
        initial_values: {},
      };
      if (type === 'electricity' && transformerFactor.trim()) {
        const parsed = Number(transformerFactor.trim());
        if (!Number.isInteger(parsed) || parsed <= 0) {
          throw new RangeError('Wandlerfaktor muss eine positive Ganzzahl sein.');
        }
        body['transformer_factor'] = parsed;
      }
      // Vertragsnummer fuer Strom + Wasser; Marktlokation nur Strom.
      if ((type === 'electricity' || type === 'water') && contractNumber.trim()) {
        body['contract_number'] = contractNumber.trim();
      }
      if (type === 'electricity' && marketLocation.trim()) {
        body['market_location'] = marketLocation.trim();
      }
      if (ownerId !== null) {
        body['owner_id'] = ownerId;
        // valid_from = installed_at (= Default beim Erstanlegen).
        body['owner_valid_from'] = installedAt;
      }
      if (supplierId !== null) {
        body['supplier_id'] = supplierId;
        body['supplier_valid_from'] = installedAt;
      }
      if (installationLocation.trim()) {
        body['installation_location'] = installationLocation.trim();
      }
      if (kostenstelle.trim()) {
        const parsed = Number(kostenstelle.trim());
        if (!Number.isInteger(parsed) || parsed < 0 || parsed > 99999) {
          throw new RangeError('Kostenstelle muss eine Ganzzahl zwischen 0 und 99999 sein.');
        }
        body['kostenstelle'] = parsed;
      }
      const interval = Number(readingInterval.trim());
      if (!Number.isInteger(interval) || interval < 1 || interval > 3650) {
        throw new RangeError('Ableseintervall muss eine Ganzzahl zwischen 1 und 3650 Tagen sein.');
      }
      body['reading_interval_days'] = interval;
      if (type === 'heating') {
        body['heating_source'] = heatingSource;
        // Fernwärme: kein Tankvolumen (Feld ist ausgeblendet) — ggf. veraltet
        // eingetippten Wert nicht mitschicken.
        if (heatingSource !== 'district_heat' && tankCapacity.trim()) {
          body['tank_capacity'] = parseDe(tankCapacity);
        }
        body['registers'] = registers.map((r) => {
          const out: Record<string, unknown> = {
            label: r.label,
            unit: r.unit,
            accepts_deliveries: r.accepts_deliveries,
          };
          if (r.initial_value.trim()) out['initial_value'] = parseDe(r.initial_value);
          if (r.max_value.trim()) out['max_value'] = parseDe(r.max_value);
          return out;
        });
      }
      await api.post('/measuring-points', body);
      onCreated();
    } catch (err) {
      if (err instanceof ApiError) setError(err.problem.detail ?? err.problem.title);
      else if (err instanceof RangeError) setError(err.message);
      else setError('Konnte Messstelle nicht anlegen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
      <div className="flex items-center gap-2 text-caption text-tertiary">
        <button type="button" onClick={onBack} className="text-primary-deep hover:underline">
          ← Typ ändern
        </button>
        <span>·</span>
        <TypeBadge type={type} size="sm" />
        <span className="font-semibold text-label">{TYPE_LABELS[type]}</span>
      </div>
      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
      <LocationSelectField locations={locations} value={locationId} onChange={setLocationId} />
      <Select
        label="Eigentümer (optional)"
        value={ownerId ?? ''}
        onChange={(e) => setOwnerId(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">— kein Eigentümer —</option>
        {owners.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
      <Select
        label="Lieferant (optional)"
        value={supplierId ?? ''}
        onChange={(e) => setSupplierId(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">— kein Lieferant —</option>
        {suppliers.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      <TextField
        label="Einbauort (optional)"
        value={installationLocation}
        onChange={(e) => setInstallationLocation(e.target.value)}
        hint="z. B. 1. Stock, Wohnung 4b oder Heizungsraum links."
      />
      <TextField
        label="Kostenstelle (optional)"
        inputMode="numeric"
        value={kostenstelle}
        onChange={(e) => setKostenstelle(e.target.value.replace(/\D/g, '').slice(0, 5))}
        hint="5-stellige Zahl (0–99999); leer = nicht gesetzt"
      />
      <TextField
        label="Ableseintervall (Tage)"
        inputMode="numeric"
        value={readingInterval}
        onChange={(e) => setReadingInterval(e.target.value.replace(/\D/g, '').slice(0, 4))}
        hint="Nach so vielen Tagen gilt die Messstelle als fällig (Standard 35)."
      />
      <TextField
        label="Seriennummer"
        value={serial}
        onChange={(e) => setSerial(e.target.value)}
        required
      />
      <TextField
        label="Eingebaut am"
        type="date"
        value={installedAt}
        onChange={(e) => setInstalledAt(e.target.value)}
        required
      />

      {type === 'electricity' ? (
        <>
          <ToggleRow label="Bidirektional (Einspeisung)" checked={bidi} onChange={setBidi} />
          <ToggleRow label="Doppeltarif (HT/NT)" checked={dual} onChange={setDual} />
          <TextField
            label="Wandlerfaktor (optional)"
            inputMode="numeric"
            pattern="[0-9]*"
            value={transformerFactor}
            onChange={(e) => setTransformerFactor(e.target.value)}
            hint="leer = kein Wandler; Verbräuche werden mit dem Faktor multipliziert."
            numeric
          />
          <TextField
            label="Vertragsnummer (optional)"
            value={contractNumber}
            onChange={(e) => setContractNumber(e.target.value)}
            hint="Kundennummer beim Versorger — hilft beim Rechnungs-Abgleich."
          />
          <TextField
            label="Marktlokation / MaLo-ID (optional)"
            value={marketLocation}
            onChange={(e) => setMarketLocation(e.target.value)}
            hint="11-stellige MaLo aus der Stromrechnung."
            inputMode="numeric"
            pattern="\d{11}"
            maxLength={11}
          />
        </>
      ) : null}

      {type === 'water' ? (
        <TextField
          label="Vertragsnummer (optional)"
          value={contractNumber}
          onChange={(e) => setContractNumber(e.target.value)}
          hint="Kundennummer beim Wasserversorger."
        />
      ) : null}

      {type === 'heating' ? (
        <>
          <Select
            label="Energieträger"
            value={heatingSource}
            onChange={(e) => applyPreset(e.target.value as HeatingSource)}
          >
            {(Object.keys(HEATING_SOURCE_LABELS) as HeatingSource[]).map((s) => (
              <option key={s} value={s}>
                {HEATING_SOURCE_LABELS[s]}
              </option>
            ))}
          </Select>
          {/* Fernwärme hat keinen Vorratstank und kein Nachfüllen -> beides ausblenden. */}
          {heatingSource !== 'district_heat' ? (
            <TextField
              label="Tankvolumen / Vorratsmenge (optional)"
              inputMode="decimal"
              value={tankCapacity}
              onChange={(e) => setTankCapacity(e.target.value)}
              hint="für Prozent-Anzeige des Vorrats"
              numeric
            />
          ) : null}
          <RegisterDraftList
            registers={registers}
            onChange={setRegisters}
            allowDeliveries={heatingSource !== 'district_heat'}
          />
        </>
      ) : null}

      {error ? (
        <div className="rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-caption text-danger">
          {error}
        </div>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" variant="filled" fullWidth disabled={busy}>
          {busy ? 'Speichere…' : 'Anlegen'}
        </Button>
        <Button type="button" variant="bordered" onClick={onCancel}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
}
