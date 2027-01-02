/**
 * Alle Messstellen als Zeilen, mit Filtern. Bearbeiten und Löschen stehen auf der Detailseite
 * (`/admin/messstellen/:id`), Anlegen neben dem Titel.
 */

import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Gauge } from 'lucide-react';
import { Link } from 'react-router';

import { Button, Card, EmptyState, MultiSelectDropdown, Pill, TypeBadge } from '@/components/ui';
import type { DropdownOption } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { TYPE_LABELS, describeMeterType } from '@/lib/meterLabels';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { daysSince, isMeasuringPointDue } from '@/lib/readingDue';
import { boolCodec, setCodec, useStickyState } from '@/lib/useStickyState';
import type {
  LocationRead,
  MeasuringPointRead,
  MeterType,
  MieterRead,
  OwnerRead,
  SupplierRead,
} from '@/lib/types';

import { CreateTitle } from '../_shared/CreateTitle';
import { CreateMeasuringPoint } from './CreateMeasuringPoint';

// Session-Memory der Filter („Filter merken") — Muster wie Dashboard/Readings.
const FILTER_NS = 'filters.adminMeasuringPoints.';
const isMeterType = (x: unknown): x is MeterType =>
  typeof x === 'string' && Object.prototype.hasOwnProperty.call(TYPE_LABELS, x);
const TYPE_CODEC = setCodec<MeterType>(isMeterType);
// Id-Filter mit „ohne …"-Option: null = Messstellen ohne Zuordnung.
const isIdMember = (x: unknown): x is number | null => x === null || typeof x === 'number';
const ID_CODEC = setCodec<number | null>(isIdMember);

// Client-seitiges inkrementelles Rendern: bei Firmen-Skala (hunderte MPs)
// nicht alle Karten auf einmal in den DOM haengen. Filter grenzt zuerst ein;
// „Weitere anzeigen" blendet die naechste Portion ein.
const MP_PAGE_SIZE = 100;

export function MeasuringPointsAdminPage() {
  const [points, setPoints] = useState<MeasuringPointRead[] | null>(null);
  const [locations, setLocations] = useState<LocationRead[]>([]);
  const [owners, setOwners] = useState<OwnerRead[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRead[]>([]);
  const [mieters, setMieters] = useState<MieterRead[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [visibleCount, setVisibleCount] = useState(MP_PAGE_SIZE);
  // „Filter merken": Filter je Seite in sessionStorage gespiegelt; sonst
  // normales useState (unverändertes Verhalten).
  const { rememberFilters } = useFilterPrefs();
  const [typeFilter, setTypeFilter] = useStickyState<Set<MeterType>>(
    FILTER_NS + 'type',
    new Set(),
    rememberFilters,
    TYPE_CODEC,
  );
  const [ownerFilter, setOwnerFilter] = useStickyState<Set<number | null>>(
    FILTER_NS + 'owner',
    new Set(),
    rememberFilters,
    ID_CODEC,
  );
  const [supplierFilter, setSupplierFilter] = useStickyState<Set<number | null>>(
    FILTER_NS + 'supplier',
    new Set(),
    rememberFilters,
    ID_CODEC,
  );
  const [mainLocationFilter, setMainLocationFilter] = useStickyState<Set<number | null>>(
    FILTER_NS + 'mainLocation',
    new Set(),
    rememberFilters,
    ID_CODEC,
  );
  const [locationFilter, setLocationFilter] = useStickyState<Set<number | null>>(
    FILTER_NS + 'location',
    new Set(),
    rememberFilters,
    ID_CODEC,
  );
  const [mieterFilter, setMieterFilter] = useStickyState<Set<number | null>>(
    FILTER_NS + 'mieter',
    new Set(),
    rememberFilters,
    ID_CODEC,
  );
  const [dueOnly, setDueOnly] = useStickyState<boolean>(
    FILTER_NS + 'dueOnly',
    false,
    rememberFilters,
    boolCodec,
  );
  // Referenzzeitpunkt der Fälligkeit — einmal je Datenladen, nicht je Render.
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    Promise.all([
      api.get<MeasuringPointRead[]>('/measuring-points'),
      api.get<LocationRead[]>('/locations'),
      api.get<OwnerRead[]>('/owners'),
      api.get<SupplierRead[]>('/suppliers'),
      api.get<MieterRead[]>('/mieters'),
    ])
      .then(([mps, locs, owns, supps, mits]) => {
        setPoints(mps);
        setNow(new Date());
        setLocations(locs);
        setOwners(owns);
        setSuppliers(supps);
        setMieters(mits);
      })
      .catch((err: unknown) => {
        setError(errorMessage(err, 'Daten konnten nicht geladen werden.'));
      });
  }, [tick]);

  const refresh = () => setTick((t) => t + 1);

  // Filter-Optionen aus der MP-Liste selbst ableiten (Dashboard-Muster):
  // nur tatsächlich verwendete Werte anbieten, jeweils + „ohne …"-Option.
  const ownerOptions = useMemo(() => {
    const map = new Map<number, string>();
    points?.forEach((mp) => {
      if (mp.current_owner_id !== null && !map.has(mp.current_owner_id)) {
        map.set(mp.current_owner_id, mp.current_owner_name ?? `#${mp.current_owner_id}`);
      }
    });
    return Array.from(map.entries());
  }, [points]);

  // Mieter abweichend aus der Stammliste (wie Lieferant): das Dropdown soll
  // sichtbar sein, sobald Mieter existieren — auch wenn noch keine Messstelle
  // einen zugeordnet hat (Zuordnung passiert auf der Detailseite).
  const mieterOptions = useMemo(
    () => mieters.map((m): [number, string] => [m.id, m.display_name]),
    [mieters],
  );

  // Lieferant abweichend aus der Stammliste (bereits fuers Create-Formular
  // gefetcht): das Dropdown soll sichtbar sein, sobald Lieferanten existieren —
  // auch wenn noch keine Messstelle einen zugeordnet hat.
  const supplierOptions = useMemo(
    () => suppliers.map((s): [number, string] => [s.id, s.name]),
    [suppliers],
  );

  const mainLocationOptions = useMemo(() => {
    const map = new Map<number, string>();
    points?.forEach((mp) => {
      if (mp.main_location_id !== null && !map.has(mp.main_location_id)) {
        map.set(mp.main_location_id, mp.main_location_name ?? `#${mp.main_location_id}`);
      }
    });
    return Array.from(map.entries());
  }, [points]);

  const locationOptions = useMemo(() => {
    const map = new Map<number, string>();
    points?.forEach((mp) => {
      if (mp.location_id !== null && !map.has(mp.location_id)) {
        map.set(mp.location_id, mp.location_name ?? `#${mp.location_id}`);
      }
    });
    return Array.from(map.entries());
  }, [points]);

  const filtered = useMemo(
    () =>
      (points ?? []).filter(
        (mp) =>
          (typeFilter.size === 0 || typeFilter.has(mp.type)) &&
          (ownerFilter.size === 0 || ownerFilter.has(mp.current_owner_id)) &&
          (supplierFilter.size === 0 || supplierFilter.has(mp.current_supplier_id)) &&
          (mainLocationFilter.size === 0 || mainLocationFilter.has(mp.main_location_id)) &&
          (locationFilter.size === 0 || locationFilter.has(mp.location_id)) &&
          (mieterFilter.size === 0 || mieterFilter.has(mp.current_mieter_id)) &&
          (!dueOnly || isMeasuringPointDue(mp, now)),
      ),
    [
      points,
      typeFilter,
      ownerFilter,
      supplierFilter,
      mainLocationFilter,
      locationFilter,
      mieterFilter,
      dueOnly,
      now,
    ],
  );

  const hasActiveFilters =
    typeFilter.size > 0 ||
    ownerFilter.size > 0 ||
    supplierFilter.size > 0 ||
    mainLocationFilter.size > 0 ||
    locationFilter.size > 0 ||
    mieterFilter.size > 0 ||
    dueOnly;

  function resetFilters() {
    setTypeFilter(new Set());
    setOwnerFilter(new Set());
    setSupplierFilter(new Set());
    setMainLocationFilter(new Set());
    setLocationFilter(new Set());
    setMieterFilter(new Set());
    setDueOnly(false);
  }

  return (
    <>
      <CreateTitle title="Messstellen" createLabel="Messstelle anlegen">
        {(close) => (
          <CreateMeasuringPoint
            {...{ locations, owners, suppliers }}
            onCreated={() => {
              close();
              refresh();
            }}
            onCancel={close}
          />
        )}
      </CreateTitle>
      {error ? (
        <div className="rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-danger">
          {error}
        </div>
      ) : null}

      {points && points.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <MultiSelectDropdown
            label="Typ"
            options={(Object.keys(TYPE_LABELS) as MeterType[]).map((t) => ({
              value: t,
              label: TYPE_LABELS[t],
            }))}
            selected={typeFilter}
            onChange={setTypeFilter}
          />
          {ownerOptions.length > 0 ? (
            <MultiSelectDropdown
              label="Eigentümer"
              options={[
                ...ownerOptions.map(([id, name]): DropdownOption<number | null> => ({
                  value: id,
                  label: name,
                })),
                { value: null, label: 'ohne Eigentümer' } satisfies DropdownOption<number | null>,
              ]}
              selected={ownerFilter}
              onChange={setOwnerFilter}
            />
          ) : null}
          {supplierOptions.length > 0 ? (
            <MultiSelectDropdown
              label="Lieferant"
              options={[
                ...supplierOptions.map(([id, name]): DropdownOption<number | null> => ({
                  value: id,
                  label: name,
                })),
                { value: null, label: 'ohne Lieferant' } satisfies DropdownOption<number | null>,
              ]}
              selected={supplierFilter}
              onChange={setSupplierFilter}
            />
          ) : null}
          {mieterOptions.length > 0 ? (
            <MultiSelectDropdown
              label="Mieter"
              options={[
                ...mieterOptions.map(([id, name]): DropdownOption<number | null> => ({
                  value: id,
                  label: name,
                })),
                { value: null, label: 'ohne Mieter' } satisfies DropdownOption<number | null>,
              ]}
              selected={mieterFilter}
              onChange={setMieterFilter}
            />
          ) : null}
          {mainLocationOptions.length > 0 ? (
            <MultiSelectDropdown
              label="Hauptstandort"
              options={[
                ...mainLocationOptions.map(([id, name]): DropdownOption<number | null> => ({
                  value: id,
                  label: name,
                })),
                {
                  value: null,
                  label: 'ohne Hauptstandort',
                } satisfies DropdownOption<number | null>,
              ]}
              selected={mainLocationFilter}
              onChange={setMainLocationFilter}
            />
          ) : null}
          {locationOptions.length > 0 ? (
            <MultiSelectDropdown
              label="Standort"
              options={[
                ...locationOptions.map(([id, name]): DropdownOption<number | null> => ({
                  value: id,
                  label: name,
                })),
                { value: null, label: 'ohne Standort' } satisfies DropdownOption<number | null>,
              ]}
              selected={locationFilter}
              onChange={setLocationFilter}
            />
          ) : null}
          <Pill active={dueOnly} onClick={() => setDueOnly((v) => !v)}>
            Nur fällige
          </Pill>
          {hasActiveFilters ? (
            <Button variant="plain" size="sm" onClick={resetFilters}>
              Filter zurücksetzen
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-3">
        {points === null && !error ? <div className="text-tertiary">Lade…</div> : null}
        {points?.length === 0 ? (
          <EmptyState
            icon={<Gauge size={28} />}
            title="Noch keine Messstellen"
            description="Jede Messstelle steht für einen Zähler im Haus."
          />
        ) : null}
        {filtered.length > 0 ? (
          <Card padded={false}>
            <ul className="divide-y divide-separator">
              {filtered.slice(0, visibleCount).map((mp) => (
                <li key={mp.id}>
                  <MeasuringPointRow mp={mp} now={now} />
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        {filtered.length > visibleCount ? (
          <Button
            variant="bordered"
            size="sm"
            onClick={() => setVisibleCount((c) => c + MP_PAGE_SIZE)}
          >
            Weitere anzeigen ({filtered.length - visibleCount})
          </Button>
        ) : null}
        {points && points.length > 0 && filtered.length === 0 ? (
          <div className="text-tertiary">Keine Messstellen für diese Filter.</div>
        ) : null}
      </div>
    </>
  );
}

function MeasuringPointRow({ mp, now }: { mp: MeasuringPointRead; now: Date }) {
  return (
    <Link
      to={`/admin/messstellen/${mp.id}`}
      className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-fill/40 active:bg-fill/70"
    >
      <TypeBadge type={mp.type} size="sm" />
      {/* Ist kein Platz daneben, rutscht „fällig“ unter den Namen, statt ihn abzuschneiden. */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-[1_1_12rem]">
          <span className="block text-body font-medium break-words text-label">{mp.name}</span>{' '}
          <span className="block text-caption text-tertiary">
            {describeMeterType(mp.type, mp.heating_source)}
            {mp.location_name ? `, ${mp.location_name}` : ''}
          </span>
        </span>{' '}
        {isMeasuringPointDue(mp, now) ? (
          <DueBadge lastReadingAt={mp.last_reading_at} now={now} />
        ) : null}
      </span>
      <ChevronRight size={18} aria-hidden className="shrink-0 text-tertiary" />
    </Link>
  );
}

/** Hinweis-Badge für fällige Messstellen (Ableseintervall überschritten bzw. nie abgelesen). */
function DueBadge({ lastReadingAt, now }: { lastReadingAt: string | null | undefined; now: Date }) {
  const days = daysSince(lastReadingAt, now);
  return (
    <span className="shrink-0 rounded-full bg-warning/15 px-2 py-0.5 text-caption font-medium whitespace-nowrap text-warning">
      {days === null ? 'nie abgelesen' : `fällig · ${days} ${days === 1 ? 'Tag' : 'Tage'}`}
    </span>
  );
}
