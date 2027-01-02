import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { NavigationType, useLocation, useNavigationType, useSearchParams } from 'react-router';
import {
  Camera,
  Download,
  ImageIcon,
  ImageOff,
  ListChecks,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';

import { useAuth } from '@/features/auth/auth-context';
import { refreshOverview } from '@/features/overview/overviewStore';
import { PhotoLightbox } from '@/features/readings/PhotoLightbox';
import {
  Button,
  EmptyState,
  LargeTitle,
  MultiSelectDropdown,
  Section,
  Sheet,
  TextField,
  TypeBadge,
} from '@/components/ui';
import type { DropdownOption } from '@/components/ui';
import { GlobalDateRange } from '@/components/GlobalDateRange';
import { StaleDataHint } from '@/components/StaleDataHint';
import { PendingEntriesSection } from '@/features/offline/PendingEntriesSection';
import { ApiError, api, isPlausibilityWarning, errorMessage } from '@/lib/api';
import { csvField } from '@/lib/csv';
import {
  formatDateDe,
  formatDateTimeDe,
  formatDateTimeSecDe,
  formatDe,
  localInputToIso,
  parseDe,
  toInputDateTime,
  todayIso,
} from '@/lib/format';
import { tryGetDeviceLocation } from '@/lib/geo';
import type {
  BulkDeleteResult,
  DeliveryRead,
  EntriesPage,
  EntryRead,
  Me,
  MeasuringPointRead,
  MeterType,
  ReadingPhotoRead,
  ReadingRead,
} from '@/lib/types';
import { cx } from '@/components/ui/cx';

import { MeasuringPointNotes } from '@/features/measuring-point-notes/MeasuringPointNotes';
import { canRecord } from '@/lib/permissions';
import { TYPE_LABELS } from '@/lib/meterLabels';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { setCodec, stringCodec, useStickyState } from '@/lib/useStickyState';
import { useObjectUrl } from '@/lib/useObjectUrl';

import {
  readReadingsListSnapshot,
  saveReadingsListSnapshot,
  type ItemKind,
} from './readingsListCache';

// Session-Memory der Erfassungs-Filter („Filter merken"). Namespace + Codecs als
// Modul-Consts → stabile Referenzen.
const FILTER_NS = 'filters.readings.';
const isIdMember = (x: unknown): x is number | null => x === null || typeof x === 'number';
const isNumber = (x: unknown): x is number => typeof x === 'number';
const isString = (x: unknown): x is string => typeof x === 'string';
const isMeterType = (x: unknown): x is MeterType =>
  typeof x === 'string' && Object.prototype.hasOwnProperty.call(TYPE_LABELS, x);
const isItemKind = (x: unknown): x is ItemKind =>
  x === 'reading' || x === 'correction' || x === 'delivery';
const ID_CODEC = setCodec<number | null>(isIdMember);
const TYPE_CODEC = setCodec<MeterType>(isMeterType);
const MP_CODEC = setCodec<number>(isNumber);
const OBIS_CODEC = setCodec<string>(isString);
const KIND_CODEC = setCodec<ItemKind>(isItemKind);

interface RegisterIndex {
  registerId: number;
  obisCode: string;
  unit: string;
  label: string;
  meterId: number;
  serialNumber: string;
  meterRemovedAt: string | null;
  mpId: number;
  mpName: string;
  mpType: MeterType;
  locationId: number | null;
  locationName: string | null;
  transformerFactor: number | null;
}

type EditTarget =
  | { kind: 'reading'; reading: ReadingRead; info: RegisterIndex }
  | { kind: 'delivery'; delivery: DeliveryRead; info: RegisterIndex };

type Item =
  | {
      kind: 'reading' | 'correction';
      day: string;
      date: string;
      info: RegisterIndex;
      reading: ReadingRead;
      previous: number | null;
      sortKey: string;
    }
  | {
      kind: 'delivery';
      day: string;
      date: string;
      info: RegisterIndex;
      delivery: DeliveryRead;
      sortKey: string;
    };

// Server-Einträge (Readings/Lieferungen) → gerenderte Items, angereichert mit
// Register-Metadaten aus dem registerIndex. Reihenfolge bleibt (Server liefert
// nach Datum absteigend sortiert). Vorwert/kind kommen vom Server.
function entriesToItems(entries: EntryRead[], registerIndex: Map<number, RegisterIndex>): Item[] {
  const out: Item[] = [];
  for (const e of entries) {
    if (e.kind === 'delivery') {
      const d = e.delivery;
      if (!d) continue;
      const info = registerIndex.get(d.register_id);
      if (!info) continue;
      out.push({
        kind: 'delivery',
        day: toLocalDayKey(new Date(d.delivery_at)),
        date: d.delivery_at,
        info,
        delivery: d,
        sortKey: `${d.delivery_at}-${String(d.id).padStart(8, '0')}`,
      });
    } else {
      const r = e.reading;
      if (!r) continue;
      const info = registerIndex.get(r.register_id);
      if (!info) continue;
      out.push({
        kind: e.kind,
        day: toLocalDayKey(new Date(r.reading_at)),
        date: r.reading_at,
        info,
        reading: r,
        previous: e.previous_value !== null ? Number(e.previous_value) : null,
        sortKey: `${r.reading_at}-${String(r.id).padStart(8, '0')}`,
      });
    }
  }
  return out;
}

// Seitengröße der serverseitigen Pagination; „Weitere 50" lädt die nächste
// Seite vom Server nach, „Alle" lädt alle Treffer.
const PAGE_SIZE = 50;
// Obergrenze des Servers je Abfrage (`limit` in api/v1/entries.py).
const MAX_LIMIT = 5000;
// Ab dieser Trefferzahl fragt „Alle anzeigen" vorher nach — das Laden UND
// Rendern der vollen Menge (bei Firmen-Skala evtl. tausende) kann kurz haken.
const ALL_CONFIRM_THRESHOLD = 500;

export function ReadingsListPage() {
  const { me } = useAuth();
  const navigationType = useNavigationType();
  const { key: locationKey } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  // Nach „Zurück“ weiter mit dem letzten Stand. Ein Link mit Filtern geht vor.
  const [restored] = useState(() =>
    navigationType === NavigationType.Pop && !searchParams.has('mp') && !searchParams.has('obis')
      ? readReadingsListSnapshot(locationKey)
      : null,
  );
  const [points, setPoints] = useState<MeasuringPointRead[] | null>(restored?.points ?? null);
  const [pointsError, setPointsError] = useState<string | null>(null);
  const [entriesError, setEntriesError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [pointsTick, setPointsTick] = useState(0);
  // Generationszähler: jede Filter-/Refresh-Neuladung erhöht ihn; späte
  // „Weitere/Alle"-Antworten einer alten Generation werden verworfen.
  const genRef = useRef(0);

  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    id: number;
    photos: ReadingPhotoRead[];
  } | null>(null);

  // „Filter merken": wenn aktiv, je Seite in sessionStorage gespiegelt; sonst
  // verhalten sich diese wie normales useState (unverändertes Verhalten).
  const { rememberFilters, dateRange } = useFilterPrefs();
  const [locationFilter, setLocationFilter] = useStickyState<Set<number | null>>(
    FILTER_NS + 'location',
    restored?.filters.location ?? new Set(),
    rememberFilters,
    ID_CODEC,
  );
  const [typeFilter, setTypeFilter] = useStickyState<Set<MeterType>>(
    FILTER_NS + 'type',
    restored?.filters.type ?? new Set(),
    rememberFilters,
    TYPE_CODEC,
  );
  const [mpFilter, setMpFilter] = useStickyState<Set<number>>(
    FILTER_NS + 'mp',
    restored?.filters.mp ?? new Set(),
    rememberFilters,
    MP_CODEC,
  );
  const [obisFilter, setObisFilter] = useStickyState<Set<string>>(
    FILTER_NS + 'obis',
    restored?.filters.obis ?? new Set(),
    rememberFilters,
    OBIS_CODEC,
  );

  // Deep-Link aus der MP-Detailansicht (`/erfassungen?mp=<id>&obis=<code>`):
  // setzt Messstellen-/OBIS-Filter EINMALIG (überschreibt evtl. gemerkte Filter
  // — gewollt: „zeig genau dieses Register") und räumt die Query danach ab,
  // damit Refresh/spätere Filteränderungen sie nicht erneut anwenden.
  const deepLinkConsumed = useRef(false);
  useEffect(() => {
    if (deepLinkConsumed.current) return;
    const mpParam = searchParams.get('mp');
    const obisParam = searchParams.get('obis');
    if (mpParam === null && obisParam === null) return;
    deepLinkConsumed.current = true;
    if (mpParam !== null) {
      const mpId = Number(mpParam);
      if (Number.isFinite(mpId)) setMpFilter(new Set([mpId]));
    }
    if (obisParam !== null && obisParam !== '') setObisFilter(new Set([obisParam]));
    const next = new URLSearchParams(searchParams);
    next.delete('mp');
    next.delete('obis');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, setMpFilter, setObisFilter]);

  const singleMpId = mpFilter.size === 1 ? (mpFilter.values().next().value ?? null) : null;

  // Datumsbereich kommt global aus dem FilterPrefsContext (Navigation);
  // `from`/`to` bleiben lokale Aliase, damit buildEntriesQuery und die
  // abhängigen Effekte unverändert weiterlaufen.
  const from = dateRange.from;
  const to = dateRange.to;
  const [search, setSearch] = useStickyState<string>(
    FILTER_NS + 'search',
    restored?.filters.search ?? '',
    rememberFilters,
    stringCodec,
  );
  // Verzögerter Filterwert — die Filterung läuft 250 ms nach dem letzten
  // Tastendruck statt nach jedem Zeichen. Das Eingabefeld selbst zeigt
  // weiterhin sofort den aktuellen `search`-Wert, nur die teure Filter-
  // Pipeline (über tausende Readings) wird debounced.
  // Nach „Zurück“ gilt der gemerkte Text sofort, sonst lüde die Liste doppelt.
  const [debouncedSearch, setDebouncedSearch] = useState(restored?.filters.search ?? '');
  const [kindFilter, setKindFilter] = useStickyState<Set<ItemKind>>(
    FILTER_NS + 'kind',
    restored?.filters.kind ?? new Set(),
    rememberFilters,
    KIND_CODEC,
  );

  // Mehrfach-Auswahl zum Sammel-Löschen. Keys decken sich mit den React-Keys
  // der Liste: "r-<id>" für Readings/Korrekturen, "d-<id>" für Lieferungen.
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    api
      .get<MeasuringPointRead[]>('/measuring-points')
      .then((loaded) => {
        setPoints(loaded);
        setPointsError(null);
      })
      .catch((err: unknown) => {
        setPointsError(errorMessage(err, 'Daten konnten nicht geladen werden.'));
      });
  }, [pointsTick]);

  // Baut die /entries-Query aus allen Filtern. Ändert sich die Referenz (= ein
  // Filter hat sich geändert), lädt der Effekt unten die erste Seite neu.
  const buildEntriesQuery = useCallback(
    (cursor: string | null, limit: number) => {
      const p = new URLSearchParams();
      mpFilter.forEach((id) => p.append('measuring_point_id', String(id)));
      locationFilter.forEach((id) => {
        if (id === null) p.set('location_none', 'true');
        else p.append('location_id', String(id));
      });
      typeFilter.forEach((t) => p.append('meter_type', t));
      obisFilter.forEach((code) => p.append('obis', code));
      kindFilter.forEach((k) => p.append('kind', k));
      // Tagesgrenzen in Ortszeit; der Server liest Zeiten ohne Zone als UTC.
      if (from) p.set('from_at', localInputToIso(`${from}T00:00:00`));
      if (to) p.set('to_at', localInputToIso(`${to}T23:59:59.999`));
      const needle = debouncedSearch.trim();
      if (needle) p.set('search', needle);
      p.set('limit', String(limit));
      if (cursor !== null) p.set('cursor', cursor);
      return p.toString();
    },
    [mpFilter, locationFilter, typeFilter, obisFilter, kindFilter, from, to, debouncedSearch],
  );

  // Gemerkte Einträge gelten nur, wenn die Abfrage noch dieselbe ist (der
  // Zeitraum kann sich auf einer anderen Seite geändert haben).
  const [restoredList] = useState(() =>
    restored?.query === buildEntriesQuery(null, PAGE_SIZE) ? restored : null,
  );
  // Serverseitig paginierte, gefilterte Einträge (Readings + Lieferungen gemischt).
  const [entries, setEntries] = useState<EntryRead[]>(restoredList?.entries ?? []);
  const [total, setTotal] = useState(restoredList?.total ?? 0);
  // Fortsetzungspunkt des Servers; `null` = alle Treffer geladen.
  const [nextCursor, setNextCursor] = useState<string | null>(restoredList?.nextCursor ?? null);
  // Zeitpunkt der (ggf. aus dem SW-Cache stammenden) Listen-Antwort —
  // offline als "Stand von <Datum>" angezeigt.
  const [servedAt, setServedAt] = useState<Date | null>(restoredList?.servedAt ?? null);
  const [fromCache, setFromCache] = useState(restoredList?.fromCache ?? false);
  const [loadedQuery, setLoadedQuery] = useState<string | null>(restoredList?.query ?? null);

  // Die erste Abfrage nach „Zurück“ holt so viel, wie schon zu sehen war.
  const [restoredQuery] = useState(() => (restoredList ? buildEntriesQuery : null));
  const restoredCount = restoredList?.entries.length ?? 0;

  // Andere Filter → andere Liste: eine Auswahl aus der alten würde sonst
  // unsichtbar mitgelöscht (beim Rendern, nicht im Effekt).
  const [selectionFor, setSelectionFor] = useState(() => buildEntriesQuery);
  if (selectionFor !== buildEntriesQuery) {
    setSelectionFor(() => buildEntriesQuery);
    setSelected(new Set());
  }

  // Erste Seite (neu) bei jeder Filter-/Such-/Datums-Änderung und nach Refresh.
  useEffect(() => {
    genRef.current += 1;
    const gen = genRef.current;
    const controller = new AbortController();
    const isRestored = restoredQuery === buildEntriesQuery && tick === 0;
    const limit = isRestored ? Math.min(Math.max(PAGE_SIZE, restoredCount), MAX_LIMIT) : PAGE_SIZE;
    api
      .getWithMeta<EntriesPage>(`/entries?${buildEntriesQuery(null, limit)}`, controller.signal)
      .then(({ data: page, servedAt: responseServedAt, fromCache: responseFromCache }) => {
        if (gen !== genRef.current) return;
        setEntries(page.items);
        setLoadedQuery(buildEntriesQuery(null, PAGE_SIZE));
        setTotal(page.total);
        setNextCursor(page.next_cursor);
        setServedAt(responseServedAt);
        setFromCache(responseFromCache);
        setEntriesError(null);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (gen !== genRef.current) return;
        setEntriesError(errorMessage(err, 'Daten konnten nicht geladen werden.'));
      });
    return () => controller.abort();
  }, [buildEntriesQuery, tick, restoredQuery, restoredCount]);

  useEffect(() => {
    saveReadingsListSnapshot(locationKey, {
      query: loadedQuery,
      entries,
      total,
      nextCursor,
      servedAt,
      fromCache,
      points,
      filters: {
        location: locationFilter,
        type: typeFilter,
        mp: mpFilter,
        obis: obisFilter,
        kind: kindFilter,
        search,
      },
    });
  }, [
    locationKey,
    loadedQuery,
    entries,
    total,
    nextCursor,
    servedAt,
    fromCache,
    points,
    locationFilter,
    typeFilter,
    mpFilter,
    obisFilter,
    kindFilter,
    search,
  ]);

  // Stabile Referenz für memoizierte Item-Komponenten.
  const refresh = useCallback(() => {
    setTick((t) => t + 1);
    void refreshOverview();
  }, []);

  function reloadAll() {
    setPointsTick((t) => t + 1);
    refresh();
  }

  const registerIndex = useMemo<Map<number, RegisterIndex>>(() => {
    const index = new Map<number, RegisterIndex>();
    if (!points) return index;
    for (const mp of points) {
      for (const meter of mp.physical_meters) {
        for (const r of meter.registers) {
          index.set(r.id, {
            registerId: r.id,
            obisCode: r.obis_code,
            unit: r.unit,
            label: r.label,
            meterId: meter.id,
            serialNumber: meter.serial_number,
            meterRemovedAt: meter.removed_at,
            mpId: mp.id,
            mpName: mp.name,
            mpType: mp.type,
            locationId: mp.location_id,
            locationName: mp.location_name,
            // Faktor des Geräts, an dem das Register hängt (nicht der aktive der Messstelle).
            transformerFactor: meter.transformer_factor ?? null,
          });
        }
      }
    }
    return index;
  }, [points]);

  // Geladene Einträge → gerenderte Items (Server liefert bereits gefiltert
  // und nach Datum sortiert; Vorwert/kind kommen mit).
  const items = useMemo<Item[]>(
    () => entriesToItems(entries, registerIndex),
    [entries, registerIndex],
  );

  // Keys aller geladenen, für den User löschbaren Einträge — Basis für
  // „Alle auswählen" (= alle geladenen) und die Checkbox-Sichtbarkeit pro Zeile.
  const selectableKeys = useMemo(
    () => items.filter((it) => itemEditable(it, me)).map(itemKey),
    [items, me],
  );
  const allSelected = selectableKeys.length > 0 && selectableKeys.every((k) => selected.has(k));

  // Stabiler Toggle-Callback → memoisierte Items rendern beim Markieren nur
  // dann neu, wenn sich ihr eigenes `selected`-Flag ändert.
  const onToggleSelect = useCallback((key: string) => {
    setSelected((s) => toggle(s, key));
  }, []);

  function exitSelectMode() {
    setSelectMode(false);
    setSelected(new Set());
  }

  async function deleteSelected() {
    const n = selected.size;
    if (n === 0) return;
    if (
      !window.confirm(
        `${n} ${n === 1 ? 'Eintrag' : 'Einträge'} wirklich löschen? ` +
          `Das kann nicht rückgängig gemacht werden.`,
      )
    )
      return;
    const rIds = [...selected].filter((k) => k.startsWith('r-')).map((k) => Number(k.slice(2)));
    const dIds = [...selected].filter((k) => k.startsWith('d-')).map((k) => Number(k.slice(2)));
    setDeleting(true);
    try {
      let skipped = 0;
      if (rIds.length > 0) {
        skipped += (await api.post<BulkDeleteResult>('/readings/bulk-delete', { ids: rIds }))
          .skipped.length;
      }
      if (dIds.length > 0) {
        skipped += (await api.post<BulkDeleteResult>('/deliveries/bulk-delete', { ids: dIds }))
          .skipped.length;
      }
      setSelected(new Set());
      setSelectMode(false);
      refresh();
      if (skipped > 0) {
        window.alert(
          `${skipped} Eintrag/Einträge nicht gelöscht ` +
            `(keine Berechtigung oder bereits entfernt).`,
        );
      }
    } catch (err) {
      window.alert(errorMessage(err, 'Löschen fehlgeschlagen.'));
    } finally {
      setDeleting(false);
    }
  }

  // Scheitert nur das Auffrischen (offline), bleibt die passende Liste stehen.
  const hideEntries = entriesError !== null && loadedQuery !== buildEntriesQuery(null, PAGE_SIZE);

  // Tag-Gruppen für die Anzeige (über die aktuell geladenen Einträge).
  const groupedByDay = useMemo(() => {
    const groups = new Map<string, Item[]>();
    for (const item of items) {
      const arr = groups.get(item.day) ?? [];
      arr.push(item);
      groups.set(item.day, arr);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [items]);

  /** Alle Treffer der aktuellen Filter, in Blöcken bis zur Obergrenze des Servers. */
  async function fetchAllEntries(): Promise<EntriesPage> {
    const all: EntryRead[] = [];
    let cursor: string | null = null;
    for (;;) {
      const page: EntriesPage = await api.get<EntriesPage>(
        `/entries?${buildEntriesQuery(cursor, MAX_LIMIT)}`,
      );
      all.push(...page.items);
      cursor = page.next_cursor;
      if (!cursor) return { items: all, total: page.total, next_cursor: null };
    }
  }

  // Nächste Seite serverseitig nachladen bzw. alle Treffer laden.
  async function loadMore(): Promise<void> {
    if (loadingMore || !nextCursor) return;
    setLoadingMore(true);
    const gen = genRef.current;
    try {
      const page = await api.get<EntriesPage>(
        `/entries?${buildEntriesQuery(nextCursor, PAGE_SIZE)}`,
      );
      if (gen !== genRef.current) return;
      setEntries((prev) => [...prev, ...page.items]);
      setTotal(page.total);
      setNextCursor(page.next_cursor);
    } catch (err) {
      window.alert(errorMessage(err, 'Weitere Einträge konnten nicht geladen werden.'));
    } finally {
      setLoadingMore(false);
    }
  }

  async function loadAll(): Promise<void> {
    if (loadingMore) return;
    if (
      total > ALL_CONFIRM_THRESHOLD &&
      !window.confirm(
        `„Alle anzeigen" lädt und zeigt ${total} Einträge auf einmal — das kann kurz haken. Fortfahren?`,
      )
    ) {
      return;
    }
    setLoadingMore(true);
    const gen = genRef.current;
    try {
      const page = await fetchAllEntries();
      if (gen !== genRef.current) return;
      setEntries(page.items);
      setTotal(page.total);
      setNextCursor(page.next_cursor);
    } catch (err) {
      window.alert(errorMessage(err, 'Weitere Einträge konnten nicht geladen werden.'));
    } finally {
      setLoadingMore(false);
    }
  }

  const locations = useMemo(() => {
    const map = new Map<number | null, string>();
    points?.forEach((mp) => {
      if (mp.location_id !== null && !map.has(mp.location_id)) {
        map.set(mp.location_id, mp.location_name ?? `#${mp.location_id}`);
      }
    });
    return Array.from(map.entries());
  }, [points]);

  const obisCodes = useMemo(() => {
    const set = new Set<string>();
    registerIndex.forEach((r) => set.add(r.obisCode));
    return Array.from(set).sort();
  }, [registerIndex]);

  async function downloadCsv() {
    // CSV soll die volle gefilterte Menge enthalten (nicht nur die geladene
    // Seite) → einmalig alle Treffer vom Server holen.
    let csvItems: Item[];
    try {
      const page = await fetchAllEntries();
      csvItems = entriesToItems(page.items, registerIndex);
    } catch (err) {
      window.alert(errorMessage(err, 'Daten konnten nicht geladen werden.'));
      return;
    }
    const header = [
      'Datum',
      'Art',
      'Messstelle',
      'Standort',
      'Typ',
      'Seriennummer',
      'OBIS',
      'Bezeichnung',
      'Wert',
      'Einheit',
      'Notiz',
      'Erfasser',
      'Erfasst_am',
    ];
    const lines = [header.join(';')];
    for (const item of csvItems) {
      const { info } = item;
      if (item.kind === 'delivery') {
        const d = item.delivery;
        lines.push(
          [
            formatDateTimeDe(d.delivery_at),
            'Lieferung',
            info.mpName,
            info.locationName ?? '',
            TYPE_LABELS[info.mpType],
            info.serialNumber,
            info.obisCode,
            info.label,
            d.amount.replace('.', ','),
            info.unit,
            d.note ?? '',
            d.created_by_username ?? '',
            formatDateTimeSecDe(d.created_at),
          ]
            .map(csvField)
            .join(';'),
        );
      } else {
        const r = item.reading;
        lines.push(
          [
            formatDateTimeDe(r.reading_at),
            item.kind === 'correction' ? 'Bestandskorrektur' : 'Erfassung',
            info.mpName,
            info.locationName ?? '',
            TYPE_LABELS[info.mpType],
            info.serialNumber,
            info.obisCode,
            info.label,
            r.value.replace('.', ','),
            info.unit,
            r.note ?? '',
            r.created_by_username ?? '',
            formatDateTimeSecDe(r.created_at),
          ]
            .map(csvField)
            .join(';'),
        );
      }
    }
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `erfassungen_${todayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!points && pointsError) {
    return (
      <PageContainer>
        <LargeTitle title="Erfassungen" />
        <LoadErrorBox message={pointsError} onRetry={reloadAll} />
      </PageContainer>
    );
  }
  if (!points) {
    return (
      <PageContainer>
        <LargeTitle title="Erfassungen" />
        <div className="text-tertiary">Lade…</div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <LargeTitle
        title="Erfassungen"
        trailing={
          <div className="flex items-center gap-2">
            {canRecord(me) ? (
              <Button
                variant={selectMode ? 'tinted' : 'plain'}
                size="sm"
                leftIcon={selectMode ? <X size={14} /> : <ListChecks size={14} />}
                onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
                disabled={!selectMode && items.length === 0}
              >
                {selectMode ? 'Abbrechen' : 'Auswählen'}
              </Button>
            ) : null}
            <Button
              variant="tinted"
              size="sm"
              leftIcon={<Download size={14} />}
              onClick={() => void downloadCsv()}
              disabled={total === 0}
            >
              CSV ({total})
            </Button>
          </div>
        }
      />

      <StaleDataHint servedAt={servedAt} fromCache={fromCache} />

      {/* Leser haben keine Erfassungs-/Detailseite: bei genau einer gefilterten
          Messstelle (Ziel der globalen Suche) die Notizen lesend einblenden. */}
      {singleMpId !== null && !canRecord(me) ? (
        <MeasuringPointNotes mpId={singleMpId} variant="compact" />
      ) : null}

      {/* Offline erfasste Einträge — leben bis zum Sync nur in IndexedDB
          und tauchen deshalb nicht in der Server-Liste darunter auf. */}
      <PendingEntriesSection />

      <Section header="Filter">
        <div className="space-y-3 p-5">
          <GlobalDateRange />
          <TextField
            type="text"
            placeholder="Suchen (Messstelle, Notiz, SN…)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            trailing={<Search size={16} className="text-tertiary" />}
          />
          <div className="flex flex-wrap items-center gap-2">
            <MultiSelectDropdown
              label="Standorte"
              options={[
                ...locations.map(([id, name]): DropdownOption<number | null> => ({
                  value: id,
                  label: name,
                })),
                { value: null, label: 'ohne Standort' },
              ]}
              selected={locationFilter}
              onChange={setLocationFilter}
            />
            <MultiSelectDropdown
              label="Zählerart"
              options={(Object.keys(TYPE_LABELS) as MeterType[]).map((t) => ({
                value: t,
                label: TYPE_LABELS[t],
              }))}
              selected={typeFilter}
              onChange={setTypeFilter}
            />
            <MultiSelectDropdown
              label="Messstellen"
              options={points.map((mp) => ({ value: mp.id, label: mp.name }))}
              selected={mpFilter}
              onChange={setMpFilter}
            />
            <MultiSelectDropdown
              label="OBIS"
              options={obisCodes.map((code) => ({ value: code, label: code }))}
              selected={obisFilter}
              onChange={setObisFilter}
            />
            <MultiSelectDropdown
              label="Art"
              options={
                [
                  { value: 'reading', label: 'Erfassungen' },
                  { value: 'correction', label: 'Bestandskorrekturen' },
                  { value: 'delivery', label: 'Lieferungen' },
                ] satisfies DropdownOption<ItemKind>[]
              }
              selected={kindFilter}
              onChange={setKindFilter}
            />
          </div>
          {locationFilter.size ||
          typeFilter.size ||
          mpFilter.size ||
          obisFilter.size ||
          search ||
          kindFilter.size ? (
            <button
              type="button"
              onClick={() => {
                setLocationFilter(new Set());
                setTypeFilter(new Set());
                setMpFilter(new Set());
                setObisFilter(new Set());
                setKindFilter(new Set());
                setSearch('');
              }}
              className="text-caption font-semibold text-primary-deep"
            >
              Filter zurücksetzen
            </button>
          ) : null}
        </div>
      </Section>

      {selectMode ? (
        <div className="sticky top-[calc(var(--app-header)+0.5rem)] z-20 flex flex-wrap items-center gap-2 rounded-card border-hairline border-border bg-surface-solid p-3 md:top-[4.5rem]">
          <span className="text-body-sm font-semibold text-label">{selected.size} ausgewählt</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              variant="bordered"
              size="sm"
              onClick={() => setSelected(new Set(selectableKeys))}
              disabled={selectableKeys.length === 0 || allSelected}
            >
              Alle auswählen
            </Button>
            <Button
              variant="bordered"
              size="sm"
              onClick={() => setSelected(new Set())}
              disabled={selected.size === 0}
            >
              Keine
            </Button>
            <Button
              variant="tinted"
              size="sm"
              leftIcon={<Trash2 size={14} />}
              onClick={() => void deleteSelected()}
              disabled={selected.size === 0 || deleting}
              className="text-danger hover:bg-danger/10"
            >
              Löschen ({selected.size})
            </Button>
          </div>
        </div>
      ) : null}

      {entriesError ? <LoadErrorBox message={entriesError} onRetry={reloadAll} /> : null}
      {hideEntries ? null : items.length === 0 ? (
        <EmptyState title="Keine Treffer." />
      ) : (
        <div className="space-y-5">
          {groupedByDay.map(([day, group]) => (
            <Section key={day} header={dayLabel(day)} footer={`${group.length} Einträge`}>
              <ul className="divide-y divide-separator">
                {group.map((item) =>
                  item.kind === 'delivery' ? (
                    <DeliveryItem
                      key={`d-${item.delivery.id}`}
                      delivery={item.delivery}
                      info={item.info}
                      me={me}
                      setEditTarget={setEditTarget}
                      onChanged={refresh}
                      selectMode={selectMode}
                      selected={selected.has(`d-${item.delivery.id}`)}
                      onToggleSelect={onToggleSelect}
                    />
                  ) : (
                    <ReadingItem
                      key={`r-${item.reading.id}`}
                      reading={item.reading}
                      info={item.info}
                      kind={item.kind}
                      previous={item.previous}
                      me={me}
                      setEditTarget={setEditTarget}
                      onChanged={refresh}
                      onOpenPhoto={setLightboxPhoto}
                      selectMode={selectMode}
                      selected={selected.has(`r-${item.reading.id}`)}
                      onToggleSelect={onToggleSelect}
                    />
                  ),
                )}
              </ul>
            </Section>
          ))}
        </div>
      )}

      {!hideEntries && nextCursor ? (
        <div className="flex flex-col items-center gap-2 pt-1">
          <div className="text-caption text-tertiary">
            {entries.length} von {total} angezeigt
          </div>
          <div className="flex gap-2">
            <Button
              variant="bordered"
              size="sm"
              onClick={() => void loadMore()}
              disabled={loadingMore}
            >
              Weitere {PAGE_SIZE} anzeigen
            </Button>
            <Button
              variant="tinted"
              size="sm"
              onClick={() => void loadAll()}
              disabled={loadingMore}
            >
              Alle anzeigen ({total})
            </Button>
          </div>
        </div>
      ) : null}

      <Sheet
        open={editTarget !== null}
        onClose={() => {
          if (!editBusy) setEditTarget(null);
        }}
        dismissible={!editBusy}
        title={editTarget?.kind === 'delivery' ? 'Lieferung bearbeiten' : 'Erfassung bearbeiten'}
      >
        {editTarget?.kind === 'reading' ? (
          <EditForm
            reading={editTarget.reading}
            info={editTarget.info}
            onSaved={() => {
              setEditTarget(null);
              refresh();
            }}
            onCancel={() => setEditTarget(null)}
            busy={editBusy}
            setBusy={setEditBusy}
          />
        ) : editTarget?.kind === 'delivery' ? (
          <DeliveryEditForm
            delivery={editTarget.delivery}
            info={editTarget.info}
            onSaved={() => {
              setEditTarget(null);
              refresh();
            }}
            onCancel={() => setEditTarget(null)}
            busy={editBusy}
            setBusy={setEditBusy}
          />
        ) : null}
      </Sheet>

      {lightboxPhoto !== null ? (
        <PhotoLightbox
          readingId={lightboxPhoto.id}
          photos={lightboxPhoto.photos}
          onClose={() => setLightboxPhoto(null)}
        />
      ) : null}
    </PageContainer>
  );
}

function LoadErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-danger"
    >
      <span>{message}</span>
      <Button variant="bordered" size="sm" onClick={onRetry}>
        Erneut laden
      </Button>
    </div>
  );
}

function PageContainer({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full bg-bg">
      <div className="space-y-5 p-4 pb-12 md:p-7">{children}</div>
    </div>
  );
}

// React.memo: rendert nur, wenn sich Props effektiv ändern. Mit stabilem
// `setEditTarget` (React garantiert stable setState) und stabilem `onChanged`
// (useCallback im Parent) re-rendert ein Item beim Sheet-Open / Filter-Wechsel
// nur dann, wenn seine eigenen Daten sich geändert haben.
const ReadingItem = memo(function ReadingItem({
  reading,
  info,
  kind,
  previous,
  me,
  setEditTarget,
  onChanged,
  onOpenPhoto,
  selectMode,
  selected,
  onToggleSelect,
}: {
  reading: ReadingRead;
  info: RegisterIndex;
  kind: 'reading' | 'correction';
  previous: number | null;
  me: Me | null;
  setEditTarget: (target: EditTarget) => void;
  onChanged: () => void;
  onOpenPhoto: (photo: { id: number; photos: ReadingPhotoRead[] }) => void;
  selectMode: boolean;
  selected: boolean;
  onToggleSelect: (key: string) => void;
}) {
  const editable = me ? canEdit(me, reading) : false;
  const correction = kind === 'correction';
  const [busy, setBusy] = useState(false);

  const onEdit = useCallback(
    () => setEditTarget({ kind: 'reading', reading, info }),
    [setEditTarget, reading, info],
  );

  const current = Number(reading.value);
  const rawDelta = !correction && previous !== null ? current - previous : null;
  const delta =
    rawDelta !== null && info.transformerFactor !== null
      ? rawDelta * info.transformerFactor
      : rawDelta;

  async function remove() {
    if (
      !window.confirm(
        `Erfassung vom ${formatDateTimeDe(reading.reading_at)} (${info.mpName}, ${info.obisCode}) wirklich löschen?`,
      )
    )
      return;
    setBusy(true);
    try {
      await api.delete(`/readings/${reading.id}`);
      onChanged();
    } catch (err) {
      window.alert(errorMessage(err, 'Löschen fehlgeschlagen.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="px-5 py-3.5">
      <div className="flex items-start gap-3">
        {selectMode ? (
          <input
            type="checkbox"
            checked={selected}
            disabled={!editable}
            onChange={() => onToggleSelect(`r-${reading.id}`)}
            className="mt-1 h-4 w-4 accent-primary disabled:opacity-30"
            aria-label={`Erfassung ${info.mpName} ${info.obisCode} vom ${formatDateTimeDe(reading.reading_at)} auswählen`}
          />
        ) : null}
        <TypeBadge type={info.mpType} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-body font-semibold text-label">{info.mpName}</span>
            <span className="num rounded-badge bg-fill px-1.5 py-0.5 text-caption text-secondary">
              {info.obisCode}
            </span>
            {correction ? (
              <span className="rounded-full bg-[color-mix(in_oklch,var(--gas),transparent_82%)] px-2 py-0.5 text-caption font-semibold text-gas">
                Korrektur
              </span>
            ) : null}
            {reading.photos.length > 0 ? (
              <button
                type="button"
                onClick={() => onOpenPhoto({ id: reading.id, photos: reading.photos })}
                aria-label="Fotos anzeigen"
                title="Fotos anzeigen"
                data-testid="reading-photo-indicator"
                className="inline-flex items-center gap-1 rounded-full bg-fill px-2 py-0.5 text-caption text-primary-deep hover:bg-fill-strong"
              >
                <ImageIcon size={12} />
                {reading.photos.length > 1 ? `Fotos (${reading.photos.length})` : 'Foto'}
              </button>
            ) : null}
          </div>
          <div className="num text-caption text-tertiary">
            {formatDateTimeDe(reading.reading_at)} · SN {info.serialNumber}
            {info.locationName ? ` · ${info.locationName}` : ''}
          </div>
          {reading.note ? (
            <div className="mt-1 text-caption text-secondary">{reading.note}</div>
          ) : null}
          <div className="mt-1 text-caption text-tertiary">
            {reading.created_by_username ?? '—'} ·{' '}
            <span className="num">{formatDateTimeDe(reading.created_at)}</span>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="num text-headline text-label">{formatDe(reading.value)}</div>
          <div className="text-caption text-tertiary">{info.unit}</div>
          {delta !== null ? (
            <div
              data-testid="reading-row-delta"
              className={cx(
                'num mt-1 text-caption font-semibold',
                delta < 0 ? 'text-danger' : 'text-success',
              )}
            >
              {delta < 0 ? '' : '+'}
              {formatDe(delta)}
            </div>
          ) : null}
        </div>
      </div>
      {canRecord(me) ? (
        <div className="mt-2 flex justify-end gap-1.5">
          <Button
            variant="plain"
            size="sm"
            leftIcon={<Pencil size={14} />}
            disabled={!editable}
            onClick={onEdit}
          >
            Bearbeiten
          </Button>
          <Button
            variant="plain"
            size="sm"
            leftIcon={<Trash2 size={14} />}
            disabled={!editable || busy}
            onClick={() => void remove()}
            className="text-danger hover:bg-danger/10"
          >
            Löschen
          </Button>
        </div>
      ) : null}
    </li>
  );
});

const DeliveryItem = memo(function DeliveryItem({
  delivery,
  info,
  me,
  setEditTarget,
  onChanged,
  selectMode,
  selected,
  onToggleSelect,
}: {
  delivery: DeliveryRead;
  info: RegisterIndex;
  me: Me | null;
  setEditTarget: (target: EditTarget) => void;
  onChanged: () => void;
  selectMode: boolean;
  selected: boolean;
  onToggleSelect: (key: string) => void;
}) {
  const editable = me?.role === 'admin';
  const [busy, setBusy] = useState(false);

  const onEdit = useCallback(
    () => setEditTarget({ kind: 'delivery', delivery, info }),
    [setEditTarget, delivery, info],
  );

  async function remove() {
    if (
      !window.confirm(
        `Lieferung vom ${formatDateTimeDe(delivery.delivery_at)} (${info.mpName}, ${formatDe(delivery.amount)} ${info.unit}) wirklich löschen?`,
      )
    )
      return;
    setBusy(true);
    try {
      await api.delete(`/deliveries/${delivery.id}`);
      onChanged();
    } catch (err) {
      window.alert(errorMessage(err, 'Löschen fehlgeschlagen.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="bg-[color-mix(in_oklch,var(--primary),transparent_94%)] px-5 py-3.5">
      <div className="flex items-start gap-3">
        {selectMode ? (
          <input
            type="checkbox"
            checked={selected}
            disabled={!editable}
            onChange={() => onToggleSelect(`d-${delivery.id}`)}
            className="mt-1 h-4 w-4 accent-primary disabled:opacity-30"
            aria-label={`Lieferung ${info.mpName} vom ${formatDateTimeDe(delivery.delivery_at)} auswählen`}
          />
        ) : null}
        <TypeBadge type={info.mpType} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-body font-semibold text-label">{info.mpName}</span>
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-caption font-semibold text-primary-deep">
              Lieferung
            </span>
          </div>
          <div className="text-caption text-tertiary">
            <span className="num">{formatDateTimeDe(delivery.delivery_at)}</span> · {info.label}
            {info.locationName ? ` · ${info.locationName}` : ''}
          </div>
          {delivery.note ? (
            <div className="mt-1 text-caption text-secondary">{delivery.note}</div>
          ) : null}
          <div className="mt-1 text-caption text-tertiary">
            {delivery.created_by_username ?? '—'} ·{' '}
            <span className="num">{formatDateTimeDe(delivery.created_at)}</span>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="num text-headline text-primary-deep">+ {formatDe(delivery.amount)}</div>
          <div className="text-caption text-tertiary">{info.unit}</div>
        </div>
      </div>
      {canRecord(me) ? (
        <div className="mt-2 flex justify-end gap-1.5">
          <Button
            variant="plain"
            size="sm"
            leftIcon={<Pencil size={14} />}
            disabled={!editable}
            onClick={onEdit}
            title={editable ? 'Bearbeiten' : 'Nur Admin'}
          >
            Bearbeiten
          </Button>
          <Button
            variant="plain"
            size="sm"
            leftIcon={<Trash2 size={14} />}
            disabled={!editable || busy}
            onClick={() => void remove()}
            className="text-danger hover:bg-danger/10"
          >
            Löschen
          </Button>
        </div>
      ) : null}
    </li>
  );
});

function EditForm({
  reading,
  info,
  onSaved,
  onCancel,
  busy,
  setBusy,
}: {
  reading: ReadingRead;
  info: RegisterIndex;
  onSaved: () => void;
  onCancel: () => void;
  /** Liegt außen: während des Speicherns bleibt der Dialog offen, damit ein Fehler sichtbar wird. */
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [value, setValue] = useState(reading.value.replace('.', ','));
  const [readingAt, setReadingAt] = useState(toInputDateTime(reading.reading_at));
  const [note, setNote] = useState(reading.note ?? '');
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
  const [removeIds, setRemoveIds] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function patchOnce(acknowledge: boolean) {
    const body: Record<string, unknown> = {
      note: note || null,
      acknowledge_warnings: acknowledge,
    };
    // Nur bei Änderung senden: das Eingabefeld kennt keine Sekunden und würde
    // z. B. ein Monatsende 23:59:59 auf 23:59:00 verschieben.
    if (readingAt !== toInputDateTime(reading.reading_at)) {
      body['reading_at'] = localInputToIso(readingAt);
    }
    if (value !== reading.value.replace('.', ',')) {
      body['value'] = parseDe(value);
    }
    await api.patch(`/readings/${reading.id}`, body);
  }

  // Erledigtes merken: bricht das Speichern mittendrin ab, darf der nächste
  // Versuch weder erneut löschen (404) noch dieselben Fotos doppelt hochladen.
  const removedPhotoIds = useRef(new Set<number>());

  async function applyPhotoChange(): Promise<void> {
    for (const pid of removeIds) {
      if (removedPhotoIds.current.has(pid)) continue;
      await api.delete(`/readings/${reading.id}/photos/${pid}`);
      removedPhotoIds.current.add(pid);
    }
    if (pendingPhotos.length > 0) {
      // Fallback fuer EXIF-Strip auf iOS: Browser-Position einmal holen.
      // Backend nutzt sie nur, wenn das EXIF kein GPS hat.
      const fallbackGps = await tryGetDeviceLocation();
      for (const file of pendingPhotos) {
        const fd = new FormData();
        fd.append('photo', file);
        if (fallbackGps) {
          fd.append('gps_lat', String(fallbackGps.lat));
          fd.append('gps_lon', String(fallbackGps.lon));
        }
        await api.upload<ReadingRead>(`/readings/${reading.id}/photos`, fd, 'POST');
        setPendingPhotos((prev) => prev.filter((p) => p !== file));
      }
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await patchOnce(false);
      await applyPhotoChange();
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && isPlausibilityWarning(err)) {
        const detail = err.problem.detail ?? err.problem.title;
        if (window.confirm(`${detail}\n\nTrotzdem speichern?`)) {
          try {
            await patchOnce(true);
            await applyPhotoChange();
            onSaved();
          } catch (retryErr) {
            if (retryErr instanceof ApiError) {
              setError(retryErr.problem.detail ?? retryErr.problem.title);
            } else {
              setError('Speichern fehlgeschlagen.');
            }
          }
        }
      } else if (err instanceof ApiError) {
        setError(err.problem.detail ?? err.problem.title);
      } else if (err instanceof RangeError) {
        setError(err.message);
      } else {
        setError('Speichern fehlgeschlagen.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="space-y-4">
      <div className="text-caption text-tertiary">
        {info.mpName} · <span className="num">{info.obisCode}</span> ({info.unit})
      </div>
      <TextField
        label="Stand"
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        numeric
      />
      <TextField
        label="Ablesezeitpunkt"
        type="datetime-local"
        value={readingAt}
        onChange={(e) => setReadingAt(e.target.value)}
      />
      <TextField
        label="Notiz"
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={error}
      />

      <PhotoEditField
        readingId={reading.id}
        existing={reading.photos}
        pending={pendingPhotos}
        removeIds={removeIds}
        onAdd={(files) => setPendingPhotos((prev) => [...prev, ...files])}
        onRemovePending={(idx) => setPendingPhotos((prev) => prev.filter((_, i) => i !== idx))}
        onToggleExisting={(pid) =>
          setRemoveIds((prev) =>
            prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid],
          )
        }
      />

      <div className="flex gap-2">
        <Button type="submit" variant="filled" disabled={busy} fullWidth>
          {busy ? 'Speichere…' : 'Speichern'}
        </Button>
        <Button type="button" variant="bordered" onClick={onCancel} disabled={busy}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
}

const MAX_PHOTOS_PER_READING = 6;

function PhotoEditField({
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

function DeliveryEditForm({
  delivery,
  info,
  onSaved,
  onCancel,
  busy,
  setBusy,
}: {
  delivery: DeliveryRead;
  info: RegisterIndex;
  onSaved: () => void;
  onCancel: () => void;
  /** Liegt außen: während des Speicherns bleibt der Dialog offen, damit ein Fehler sichtbar wird. */
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [amount, setAmount] = useState(delivery.amount.replace('.', ','));
  // ISO-Z muss in lokale datetime-local-Form konvertiert werden — sonst
  // zeigt das Input-Feld UTC (= 2h Versatz in MESZ).
  const [deliveryAt, setDeliveryAt] = useState(toInputDateTime(delivery.delivery_at));
  const [note, setNote] = useState(delivery.note ?? '');
  const [error, setError] = useState<string | null>(null);

  async function doSave(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { note: note || null };
      if (deliveryAt !== toInputDateTime(delivery.delivery_at)) {
        body['delivery_at'] = localInputToIso(deliveryAt);
      }
      if (amount !== delivery.amount.replace('.', ',')) {
        body['amount'] = parseDe(amount);
      }
      await api.patch(`/deliveries/${delivery.id}`, body);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) setError(err.problem.detail ?? err.problem.title);
      else if (err instanceof RangeError) setError(err.message);
      else setError('Speichern fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void doSave();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="text-caption text-tertiary">
        {info.mpName} · {info.label} ({info.unit})
      </div>
      <TextField
        label={`Menge (${info.unit})`}
        type="text"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        numeric
      />
      <TextField
        label="Lieferzeitpunkt"
        type="datetime-local"
        value={deliveryAt}
        onChange={(e) => setDeliveryAt(e.target.value)}
      />
      <TextField
        label="Notiz"
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={error}
      />
      <div className="flex gap-2">
        <Button type="submit" variant="filled" disabled={busy} fullWidth>
          {busy ? 'Speichere…' : 'Speichern'}
        </Button>
        <Button type="button" variant="bordered" onClick={onCancel} disabled={busy}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
}

function dayLabel(day: string): string {
  const today = new Date();
  const todayKey = toLocalDayKey(today);
  const yesterday = new Date(today.getTime() - 86_400_000);
  const yKey = toLocalDayKey(yesterday);
  if (day === todayKey) return 'Heute';
  if (day === yKey) return 'Gestern';
  return formatDateDe(day);
}

function toLocalDayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toggle<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

function canEdit(me: Me, reading: ReadingRead): boolean {
  if (!canRecord(me)) return false;
  if (me.role === 'admin') return true;
  if (reading.created_by_user_id !== me.id) return false;
  const created = new Date(reading.created_at);
  const ageHours = (Date.now() - created.getTime()) / 3600_000;
  return ageHours <= 24;
}

// Auswahl-Key pro Listen-Eintrag (deckt sich mit den React-Keys der Liste).
function itemKey(item: Item): string {
  return item.kind === 'delivery' ? `d-${item.delivery.id}` : `r-${item.reading.id}`;
}

// Darf der aktuelle User diesen Eintrag löschen? (gleiche Regel wie Einzel-
// Löschen: Admin überall, Recorder nur eigene Readings <24h; Lieferungen Admin.)
function itemEditable(item: Item, me: Me | null): boolean {
  if (!canRecord(me) || !me) return false;
  return item.kind === 'delivery' ? me.role === 'admin' : canEdit(me, item.reading);
}
