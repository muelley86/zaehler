import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { Camera, Check, Gauge, ImageIcon, ImageOff, QrCode, X } from 'lucide-react';

import {
  Button,
  EmptyState,
  LargeTitle,
  Pill,
  Section,
  Select,
  SingleSelectDropdown,
  TextField,
  TypeBadge,
} from '@/components/ui';
import { isValidToken } from '@/features/scanner/parseScannedUrl';
import { ApiError, NetworkError, api, errorMessage, isPlausibilityWarning } from '@/lib/api';
import { StaleDataHint } from '@/components/StaleDataHint';
import { useAuth } from '@/features/auth/auth-context';
import { MeasuringPointNotes } from '@/features/measuring-point-notes/MeasuringPointNotes';
import { formatDateTimeDe, formatDe, localInputToIso, nowForInput, parseDe } from '@/lib/format';
import { mapWithConcurrency } from '@/lib/concurrency';
import { tryGetDeviceLocation } from '@/lib/geo';
import { compressImage } from '@/lib/imageCompression';
import { loadMasterDataSnapshot } from '@/lib/offline/masterData';
import { enqueueGroup, latestPendingByRegister, subscribeOutbox } from '@/lib/offline/outbox';
import type { PendingRegisterValue } from '@/lib/offline/outbox';
import { SYNCED_EVENT } from '@/lib/offline/syncEngine';
import { describeMeterType, isObisCode } from '@/lib/meterLabels';
import { useObjectUrl } from '@/lib/useObjectUrl';
import type {
  DeliveryRead,
  MeasuringPointRead,
  QrTokenResolveResponse,
  ReadingRead,
  RegisterRead,
  RegisterStateRead,
} from '@/lib/types';
import { cx } from '@/components/ui/cx';

// Lazy-Load: der QR-Scanner zieht ``html5-qrcode`` nach (~70 KB) und wird
// nur beim ersten Tap auf "Scannen" tatsächlich geladen.
const QrScanSheet = lazy(() =>
  import('@/features/scanner/QrScanSheet').then((m) => ({ default: m.QrScanSheet })),
);
const TokenAssignSheet = lazy(() =>
  import('@/features/scanner/TokenAssignSheet').then((m) => ({ default: m.TokenAssignSheet })),
);

type Mode = 'reading' | 'delivery';

interface ParsedEntry {
  ar: ActiveRegister;
  numeric: string;
}

interface ActiveRegister {
  meterId: number;
  register: RegisterRead;
}

function activeRegistersOf(mp: MeasuringPointRead): ActiveRegister[] {
  const out: ActiveRegister[] = [];
  for (const meter of mp.physical_meters) {
    if (meter.removed_at !== null) continue;
    for (const r of meter.registers) {
      if (r.is_active) out.push({ meterId: meter.id, register: r });
    }
  }
  return out;
}

/** datetime-local-String für den letzten Tag des Monats "YYYY-MM" um 23:59:59 lokal
 * (Monatsende = Ende des Tages, konsistent mit der App-„Periodenende"-Konvention).
 * 23:59:59 ist nicht Mitternacht -> keine Mitternacht-Normalisierung; das lokale
 * Datum bleibt über _local_date in jeder Zeitzone stabil. */
function monthEndInput(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return '';
  const lastDay = new Date(y, m, 0).getDate(); // Tag 0 des Folgemonats = Monatsletzter
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${y}-${pad(m)}-${pad(lastDay)}T23:59:59`;
}

/** Letzter abgeschlossener Monat "YYYY-MM" — Vorbelegung und Obergrenze für
 * historische Monatswerte (ein laufender Monat endet in der Zukunft, das lehnt
 * der Server ab). */
function lastCompletedMonth(): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Gleiche Toleranz wie der Server (`_FUTURE_TOLERANCE` in schemas/reading.py). */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

/** Fehlertext beim Speichern; eigene Prüfungen werfen `Error` mit Klartext. */
function submitErrorText(err: unknown): string {
  if (err instanceof Error && !(err instanceof ApiError)) return err.message;
  return errorMessage(err, 'Konnte Eintrag nicht speichern.');
}

/** ``?token=`` mit ungültigem Format — läuft wie ein Resolve-Fehler durch die
 * Promise-Kette des Token-Effekts, ohne dass ein Request abgeht. */
class InvalidQrTokenError extends Error {}

function rememberedMp(state: unknown): number | null {
  if (typeof state !== 'object' || state === null || !('mpId' in state)) return null;
  return typeof state.mpId === 'number' ? state.mpId : null;
}

export function RecordReadingPage() {
  const { me } = useAuth();
  const [points, setPoints] = useState<MeasuringPointRead[] | null>(null);
  const [stateByRegister, setStateByRegister] = useState<Map<number, RegisterStateRead>>(
    () => new Map(),
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  // Zeitpunkt der (ggf. aus dem SW-Cache stammenden) Messstellen-Antwort —
  // offline als "Stand von <Datum>" angezeigt.
  const [servedAt, setServedAt] = useState<Date | null>(null);
  const [fromCache, setFromCache] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();
  // Auswahl aus dem Verlaufseintrag: Nach einem App-Update lädt der Service Worker
  // die Seite neu, sonst stünde dann still die erste Messstelle da.
  const rememberedMpId = rememberedMp(location.state);
  const [mpId, setMpId] = useState<number | null>(rememberedMpId);
  const [mode, setMode] = useState<Mode>('reading');
  // QR-/URL-Param-Hinweis ("?mp=42 nicht gefunden" oder Token-Probleme).
  // Einmaliger Toast, der nach Anzeige automatisch verworfen wird.
  const [paramWarning, setParamWarning] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  // Sheet zum Zuordnen eines noch unzugeordneten Tokens (für Admin und
  // Recorder mit can_assign_qr_tokens-Flag).
  const [assignToken, setAssignToken] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  const meId = me?.id ?? null;
  useEffect(() => {
    api
      .getWithMeta<MeasuringPointRead[]>('/measuring-points')
      .then(({ data, servedAt: responseServedAt, fromCache: responseFromCache }) => {
        setPoints(data);
        setServedAt(responseServedAt);
        setFromCache(responseFromCache);
      })
      .catch(async (err: unknown) => {
        if (err instanceof ApiError) {
          setLoadError(err.problem.detail ?? err.problem.title);
          return;
        }
        if (!(err instanceof NetworkError)) return;
        // Offline UND nichts im SW-Cache (sonst hätte NetworkFirst die
        // gecachte Antwort geliefert) — der aktive Stammdaten-Snapshot
        // garantiert die Erfassung trotzdem.
        const snapshot = meId !== null ? await loadMasterDataSnapshot(meId) : null;
        if (snapshot) {
          setPoints(snapshot.points);
          setServedAt(new Date(snapshot.fetchedAt));
          setFromCache(true);
          setStateByRegister((prev) => {
            const next = new Map(prev);
            for (const states of Object.values(snapshot.statesByMpId)) {
              for (const s of states) next.set(s.register_id, s);
            }
            return next;
          });
        } else {
          setLoadError(
            'Offline — noch keine gespeicherten Daten. Bitte die Seite einmal öffnen, während der Server erreichbar ist.',
          );
        }
      });
  }, [meId]);

  // Letzte Stände aller MPs nachladen — wir brauchen sie für die
  // Plausibilitäts-Deltas pro Register. Bei vielen MPs (>20) wuerde ein
  // ungebremstes Promise.all den Backend-Pool leersaugen und Token-Assign-
  // Klicks fuer Minuten blockieren — deshalb mit Concurrency-Limit.
  const refreshStates = (current: MeasuringPointRead[] | null) => {
    if (!current) return;
    void mapWithConcurrency(
      current,
      (mp) =>
        api
          .get<RegisterStateRead[]>(`/measuring-points/${mp.id}/state`)
          // null = Request gescheitert (z. B. offline) — dann den bereits
          // bekannten Stand (Cache/Snapshot) NICHT überschreiben.
          .catch(() => null),
      5,
    ).then((results) => {
      setStateByRegister((prev) => {
        const next = new Map(prev);
        for (const list of results) {
          if (!list) continue;
          for (const s of list) next.set(s.register_id, s);
        }
        return next;
      });
    });
  };

  useEffect(() => {
    refreshStates(points);
    // Nach jedem erfolgreichen Sync-Lauf die "letzter Stand"-Anzeigen
    // aktualisieren — hier schaden veraltete Werte am meisten.
    const handler = () => refreshStates(points);
    window.addEventListener(SYNCED_EVENT, handler);
    return () => window.removeEventListener(SYNCED_EVENT, handler);
  }, [points]);

  // Neueste offene Offline-Werte je Register — solange sie nicht gesynct
  // sind, kennt der Server sie nicht; Anzeige und Offline-Plausibilität
  // müssen trotzdem gegen sie vergleichen (zweite Offline-Erfassung).
  const [pendingByRegister, setPendingByRegister] = useState<Map<number, PendingRegisterValue>>(
    () => new Map(),
  );
  // User-Wechsel/Logout: fremde Offline-Werte sofort verwerfen (beim Rendern).
  const [pendingFor, setPendingFor] = useState(meId);
  if (meId !== pendingFor) {
    setPendingFor(meId);
    setPendingByRegister(new Map());
  }
  useEffect(() => {
    if (meId === null) return;
    let cancelled = false;
    const update = () => {
      void latestPendingByRegister(meId)
        .then((map) => {
          if (!cancelled) setPendingByRegister(map);
        })
        .catch(() => {
          /* IndexedDB nicht verfügbar — dann kein Overlay. */
        });
    };
    update();
    const unsubscribe = subscribeOutbox(update);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [meId]);

  // Server-Stand + Outbox mischen: ein offener Offline-Wert mit neuerem
  // readingAt überlagert last_reading_value/current_value seines Registers.
  const { effectiveStateByRegister, pendingStateRegisterIds } = useMemo(() => {
    if (pendingByRegister.size === 0) {
      return {
        effectiveStateByRegister: stateByRegister,
        pendingStateRegisterIds: new Set<number>(),
      };
    }
    const merged = new Map(stateByRegister);
    const ids = new Set<number>();
    for (const [registerId, pending] of pendingByRegister) {
      const state = merged.get(registerId);
      // Ohne Server-Stand fehlen die Pflichtfelder des Registers — kein Overlay.
      if (!state) continue;
      const pendingAt = Date.parse(pending.readingAt);
      if (!Number.isFinite(pendingAt)) continue;
      const lastAt = state.last_reading_at ? Date.parse(state.last_reading_at) : null;
      if (lastAt !== null && pendingAt <= lastAt) continue;
      merged.set(registerId, {
        ...state,
        current_value: pending.value,
        last_reading_value: pending.value,
        last_reading_at: pending.readingAt,
      });
      ids.add(registerId);
    }
    return { effectiveStateByRegister: merged, pendingStateRegisterIds: ids };
  }, [stateByRegister, pendingByRegister]);

  // Token-Pfad: wenn ?token=X gesetzt ist, beim Backend auflösen.
  // - assigned MP → setMpId, URL aufräumen
  // - unassigned + can_assign → Assign-Modal öffnen, URL aufräumen
  // - unassigned + !can_assign → Hinweis "Bitte Admin um Zuordnung bitten"
  // - 404 → Hinweis "ungültiger QR-Code"
  useEffect(() => {
    const tokenParam = searchParams.get('token');
    if (tokenParam === null) return;

    const next = new URLSearchParams(searchParams);
    next.delete('token');

    // Token-Format prüfen, BEVOR es in den API-Pfad eingebaut wird — ein
    // manipulierter Query-Param (z. B. `..%2f..`) darf den Fetch-Pfad nicht
    // verschieben. Gleiche Prüfung wie beim gescannten QR-Code.
    const token = tokenParam.trim();
    const resolve = isValidToken(token)
      ? api.get<QrTokenResolveResponse>(`/qr-tokens/${encodeURIComponent(token)}/resolve`)
      : Promise.reject(new InvalidQrTokenError());

    resolve
      .then((resolved) => {
        if (resolved.measuring_point_id !== null) {
          setMpId(resolved.measuring_point_id);
        } else if (resolved.can_assign) {
          setAssignToken(token);
        } else {
          setParamWarning(
            'Dieser QR-Code ist noch keiner Messstelle zugeordnet — bitte den Admin um die Zuordnung bitten.',
          );
        }
      })
      .catch((err: unknown) => {
        if (err instanceof InvalidQrTokenError) {
          setParamWarning('Ungültiger QR-Code.');
        } else if (err instanceof ApiError && err.status === 404) {
          setParamWarning('Ungültiger QR-Code — keine Zuordnung gefunden.');
        } else {
          setParamWarning('QR-Code konnte nicht aufgelöst werden.');
        }
      })
      .finally(() => setSearchParams(next, { replace: true }));
  }, [searchParams, setSearchParams]);

  // MP-Auswahl: URL-Param ?mp= hat IMMER Priorität (auch wenn der User schon
  // eine andere MP gewählt hat — typisch nach einem QR-Scan, der per
  // navigate() den Param setzt während wir bereits auf /erfassen sind).
  // Der Param wird nach Anwendung aus der URL entfernt, damit er beim
  // nächsten manuellen Wechsel nicht zurückspringt.
  // Auswahl und Hinweis werden beim Rendern aus URL + Liste abgeleitet (State
  // an geänderte Eingaben anpassen); der Effekt darunter räumt nur die URL auf.
  const mpParam = searchParams.get('mp');
  const [appliedMpParam, setAppliedMpParam] = useState<string | null>(null);
  if (points && mpParam !== appliedMpParam) {
    setAppliedMpParam(mpParam);
    if (mpParam !== null) {
      const parsed = Number.parseInt(mpParam, 10);
      const target = Number.isFinite(parsed)
        ? (points.find((mp) => mp.id === parsed) ?? null)
        : null;
      if (target && activeRegistersOf(target).length > 0) {
        setMpId(target.id);
      } else {
        setParamWarning(
          target
            ? `Messstelle „${target.name}" hat keine aktiven Register.`
            : `Messstelle mit ID ${mpParam} wurde nicht gefunden.`,
        );
      }
    }
  }

  // Default: erste MP mit aktiven Registern, falls noch keine (gültige) gewählt
  // ist. Solange ein ?mp= ansteht, hat der Vorrang.
  if (points && mpParam === null && !(mpId !== null && points.some((mp) => mp.id === mpId))) {
    const first = points.find((mp) => activeRegistersOf(mp).length > 0);
    if (first) setMpId(first.id);
  }

  useEffect(() => {
    if (!points || mpParam === null) return;
    const next = new URLSearchParams(searchParams);
    next.delete('mp');
    setSearchParams(next, { replace: true });
  }, [points, mpParam, searchParams, setSearchParams]);

  // Erst merken, wenn die Parameter verarbeitet und aus der Adresse entfernt sind.
  const paramsPending = mpParam !== null || searchParams.has('token');
  const { search } = location;
  useEffect(() => {
    if (!points || paramsPending || mpId === null || mpId === rememberedMpId) return;
    void navigate({ search }, { replace: true, state: { mpId } });
  }, [points, paramsPending, mpId, rememberedMpId, search, navigate]);

  // Stabiler Close-Callback — verhindert, dass der QrScanSheet-Effect bei
  // jedem Parent-Re-Render neu startet (sonst neuer getUserMedia-Aufruf
  // und damit neuer Permission-Prompt).
  const handleScannerClose = useCallback(() => setScannerOpen(false), []);

  const selectedMP = useMemo(
    () => (points && mpId !== null ? (points.find((mp) => mp.id === mpId) ?? null) : null),
    [points, mpId],
  );
  const selectedRegisters = useMemo(
    () => (selectedMP ? activeRegistersOf(selectedMP) : []),
    [selectedMP],
  );
  const deliveryRegisters = useMemo(
    () => selectedRegisters.filter((ar) => ar.register.accepts_deliveries),
    [selectedRegisters],
  );

  if (!points) {
    return (
      <PageContainer>
        <LargeTitle title="Erfassen" />
        <div className="text-tertiary">Lade…</div>
        {loadError ? (
          <div className="mt-3 rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-caption text-danger">
            {loadError}
          </div>
        ) : null}
      </PageContainer>
    );
  }

  const recordableMPs = points.filter((mp) => activeRegistersOf(mp).length > 0);
  if (recordableMPs.length === 0) {
    return (
      <PageContainer>
        <LargeTitle title="Erfassen" />
        <EmptyState
          icon={<Gauge size={32} />}
          title="Keine aktiven Register"
          description={
            me?.role === 'admin'
              ? 'Lege zuerst eine Messstelle an.'
              : 'Für dich ist noch keine Messstelle freigegeben. Bitte wende dich an einen Admin.'
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div className="space-y-5">
        <LargeTitle
          title="Erfassen"
          headerAction={
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="QR-Code scannen"
              className="flex h-11 w-11 items-center justify-center rounded-full"
            >
              <QrCode size={22} />
            </button>
          }
        />

        <StaleDataHint servedAt={servedAt} fromCache={fromCache} />

        {paramWarning ? (
          <div
            data-testid="record-param-warning"
            className="flex items-start justify-between gap-3 rounded-card border-hairline border-warning/40 bg-warning/10 p-3 text-caption text-secondary"
          >
            <span>{paramWarning}</span>
            <button
              type="button"
              onClick={() => setParamWarning(null)}
              className="font-semibold text-primary-deep hover:underline"
              aria-label="Hinweis schließen"
            >
              OK
            </button>
          </div>
        ) : null}

        <Section header="Messstelle">
          <div className="p-5">
            <div className="flex items-stretch gap-2">
              <div className="flex-1">
                <SingleSelectDropdown
                  options={recordableMPs.map((mp) => ({ value: mp.id, label: mp.name }))}
                  value={mpId}
                  onChange={setMpId}
                  placeholder="Messstelle wählen"
                />
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                aria-label="QR-Code scannen"
                title="QR-Code scannen"
                className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-pill border-hairline border-border bg-fill text-secondary transition-colors hover:bg-fill-strong hover:text-label md:inline-flex"
              >
                <QrCode size={20} />
              </button>
            </div>
            {selectedMP ? (
              <div className="mt-3 flex items-center gap-2.5 text-caption text-tertiary">
                <TypeBadge type={selectedMP.type} size="sm" />
                <span>{describeMeterType(selectedMP.type, selectedMP.heating_source)}</span>
                {selectedMP.location_name ? <span>· {selectedMP.location_name}</span> : null}
              </div>
            ) : null}
            {selectedMP && selectedMP.transformer_factor !== null ? (
              <div className="mt-3 rounded-card border-hairline border-primary/40 bg-primary-soft p-3 text-caption text-primary-deep">
                Wandlerfaktor ×{selectedMP.transformer_factor} — gib hier den Sekundärwert vom
                Zähler ein. Verbräuche werden mit diesem Faktor multipliziert.
              </div>
            ) : null}
            {selectedMP ? (
              <MeasuringPointNotes key={selectedMP.id} mpId={selectedMP.id} variant="compact" />
            ) : null}
          </div>
        </Section>

        {deliveryRegisters.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Pill active={mode === 'reading'} onClick={() => setMode('reading')}>
              Stände
            </Pill>
            <Pill active={mode === 'delivery'} onClick={() => setMode('delivery')}>
              Lieferung
            </Pill>
          </div>
        ) : null}

        {selectedMP ? (
          mode === 'reading' ? (
            <ReadingsForm
              mp={selectedMP}
              registers={selectedRegisters}
              stateByRegister={effectiveStateByRegister}
              pendingStateRegisterIds={pendingStateRegisterIds}
              onSaved={() => refreshStates(points)}
            />
          ) : (
            <DeliveryForm registers={deliveryRegisters} onSaved={() => refreshStates(points)} />
          )
        ) : null}

        <Suspense fallback={null}>
          {scannerOpen ? <QrScanSheet open={scannerOpen} onClose={handleScannerClose} /> : null}
        </Suspense>
        <Suspense fallback={null}>
          {assignToken !== null ? (
            <TokenAssignSheet
              token={assignToken}
              measuringPoints={recordableMPs}
              onAssigned={(mpAssignedId) => {
                setMpId(mpAssignedId);
                setAssignToken(null);
              }}
              onClose={() => setAssignToken(null)}
            />
          ) : null}
        </Suspense>
      </div>
    </PageContainer>
  );
}

// ---------------------------------------------------------------------------
// Stände-Formular: alle aktiven Register einer MP gleichzeitig erfassen.
// ---------------------------------------------------------------------------

function ReadingsForm({
  mp,
  registers,
  stateByRegister,
  pendingStateRegisterIds,
  onSaved,
}: {
  mp: MeasuringPointRead;
  registers: ActiveRegister[];
  stateByRegister: Map<number, RegisterStateRead>;
  /** Register, deren „letzter Stand" aus der Offline-Queue stammt. */
  pendingStateRegisterIds: Set<number>;
  onSaved: () => void;
}) {
  const { me } = useAuth();
  // Pro MP eigene Form-State, damit Wechsel der MP die Eingaben löscht.
  const [values, setValues] = useState<Record<number, string>>({});
  const [readingAt, setReadingAt] = useState(nowForInput());
  // Ablese-Modus: "current" = aktueller Stand (Datum/Zeit frei), "historical" =
  // historischer Monatswert (z. B. im Digitalzähler gespeicherter Monatsend-
  // Stand) -> reading_at wird ans Monatsende gelegt.
  const [readingMode, setReadingMode] = useState<'current' | 'historical'>('current');
  const [historicalMonth, setHistoricalMonth] = useState(lastCompletedMonth);
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [photoWarning, setPhotoWarning] = useState<string | null>(null);

  // Reset, wenn die MP wechselt — beim Rendern, damit keine Eingabe der alten
  // MP einen Frame lang an der neuen hängt.
  const [formMpId, setFormMpId] = useState(mp.id);
  if (mp.id !== formMpId) {
    setFormMpId(mp.id);
    setValues({});
    setReadingAt(nowForInput());
    setReadingMode('current');
    setHistoricalMonth(lastCompletedMonth());
    setNote('');
    setPhotos([]);
    setSuccess(null);
    setError(null);
    setPhotoWarning(null);
  }

  // Stabile Referenz, damit React.memo in RegisterRow greift und nur die
  // tatsächlich getippte Zeile re-rendert (wichtig bei mehreren Registern).
  const setValue = useCallback((registerId: number, v: string) => {
    setValues((prev) => ({ ...prev, [registerId]: v }));
  }, []);

  // Effektiver Ablese-Zeitpunkt als datetime-local-String: im Historisch-Modus
  // der letzte Tag des gewählten Monats (12:00 lokal), sonst die freie Eingabe.
  const effectiveReadingInput =
    readingMode === 'historical' ? monthEndInput(historicalMonth) : readingAt;

  /** Prüft den Zeitpunkt vor dem Absenden — offline würde ein Eintrag in der
   * Zukunft sonst erst beim Synchronisieren abgelehnt. */
  function readingTimeError(): string | null {
    if (readingMode === 'historical') {
      const valid = /^\d{4}-\d{2}$/.test(historicalMonth);
      return valid && historicalMonth <= lastCompletedMonth()
        ? null
        : 'Bitte einen abgeschlossenen Monat wählen (JJJJ-MM).';
    }
    return new Date(readingAt).getTime() > Date.now() + FUTURE_TOLERANCE_MS
      ? 'Das Ablesedatum darf nicht in der Zukunft liegen.'
      : null;
  }

  /** Gespeicherte Werte aus dem Formular nehmen — ein zweiter Versuch darf sie
   * nicht noch einmal senden (Duplikat). */
  function forgetValues(registerIds: number[]): void {
    setValues((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([id]) => !registerIds.includes(Number(id)))),
    );
  }

  async function postOne(
    registerId: number,
    numeric: string,
    acknowledge: boolean,
  ): Promise<ReadingRead> {
    return api.post<ReadingRead>('/readings', {
      register_id: registerId,
      value: numeric,
      reading_at: localInputToIso(effectiveReadingInput),
      note: note || null,
      acknowledge_warnings: acknowledge,
    });
  }

  /**
   * Server nicht erreichbar: die noch nicht gespeicherten Register dieses
   * Submits (inkl. Fotos) in die Offline-Queue legen. Der Sync spielt sie
   * ab, sobald der Server wieder antwortet; Konflikte landen auf /sync.
   */
  async function enqueueRemaining(rest: ParsedEntry[], alreadySavedOnline: number): Promise<void> {
    if (!me) {
      setError('Keine Anmeldung — Eintrag kann nicht offline gespeichert werden.');
      return;
    }
    // Soft-Plausibilitätscheck gegen den letzten bekannten Stand — offline
    // kann der Server nicht warnen. acknowledge_warnings bleibt trotzdem
    // false: beim Sync ist das Server-Urteil maßgeblich (Konflikt-UI).
    const toQueue: ParsedEntry[] = [];
    for (const entry of rest) {
      const state = stateByRegister.get(entry.ar.register.id);
      const last = state?.current_value != null ? Number(state.current_value) : Number.NaN;
      if (state && Number.isFinite(last) && Number(entry.numeric) < last) {
        const ok = window.confirm(
          `${entry.ar.register.label} (${entry.ar.register.obis_code}): Wert liegt unter dem letzten bekannten Stand (${formatDe(state.current_value ?? '')} ${entry.ar.register.unit}).\n\nTrotzdem offline speichern?`,
        );
        if (!ok) continue;
      }
      toQueue.push(entry);
    }
    if (toQueue.length === 0) {
      setError('Nichts gespeichert.');
      return;
    }

    const readingAtIso = localInputToIso(effectiveReadingInput);
    const compressed =
      photos.length > 0 ? await Promise.all(photos.map((p) => compressImage(p))) : [];
    const gps = photos.length > 0 ? await tryGetDeviceLocation() : null;
    const { photosDropped } = await enqueueGroup({
      userId: me.id,
      readings: toQueue.map(({ ar, numeric }) => ({
        registerId: ar.register.id,
        mpName: mp.name,
        registerLabel: ar.register.label,
        registerUnit: ar.register.unit,
        obisCode: ar.register.obis_code,
        value: numeric,
        readingAt: readingAtIso,
        note: note || null,
      })),
      photos: compressed.map((file) => ({
        blob: file,
        gpsLat: gps?.lat ?? null,
        gpsLon: gps?.lon ?? null,
      })),
    });

    const queuedMsg =
      toQueue.length === 1
        ? '1 Stand offline gespeichert — wird synchronisiert, sobald der Server erreichbar ist.'
        : `${toQueue.length} Stände offline gespeichert — werden synchronisiert, sobald der Server erreichbar ist.`;
    setSuccess(
      alreadySavedOnline > 0 ? `${alreadySavedOnline} direkt gespeichert; ${queuedMsg}` : queuedMsg,
    );
    if (photosDropped) {
      setPhotoWarning('Speicher voll — Fotos konnten nicht offline gesichert werden.');
    } else if (alreadySavedOnline > 0 && photos.length > 0) {
      setPhotoWarning(
        'Fotos werden an die offline gespeicherten Einträge angehängt — bei den bereits online gespeicherten ggf. im Bearbeiten-Dialog nachreichen.',
      );
    }
    forgetValues(toQueue.map(({ ar }) => ar.register.id));
    setNote('');
    setPhotos([]);
  }

  /** Hängt die Fotos an alle gespeicherten Readings; Rückgabe: Anzahl. Läuft
   * NACH den Reading-POSTs: scheitert ein Foto, bleibt der Stand erhalten. */
  async function uploadPhotos(readingIds: number[]): Promise<number> {
    if (photos.length === 0 || readingIds.length === 0) return 0;
    // Browser-Position einmalig als Fallback holen — Backend bevorzugt
    // EXIF-GPS und nutzt diese Werte nur, wenn das Foto keine GPS-Tags hat
    // (typisch fuer iOS-capture-Aufnahmen).
    const fallbackGps = await tryGetDeviceLocation();
    // Client-side komprimieren — iPhone-Original ist oft 4–6 MB, im Keller mit
    // schwachem LTE ein Upload-Killer. Schlaegt Decode fehl (Desktop-HEIC),
    // bleibt das Original und Pillow uebernimmt.
    const uploadFiles = await Promise.all(photos.map((p) => compressImage(p)));
    let uploaded = 0;
    for (const id of readingIds) {
      for (const file of uploadFiles) {
        const fd = new FormData();
        fd.append('photo', file);
        if (fallbackGps) {
          fd.append('gps_lat', String(fallbackGps.lat));
          fd.append('gps_lon', String(fallbackGps.lon));
        }
        try {
          await api.upload<ReadingRead>(`/readings/${id}/photos`, fd, 'POST');
          uploaded += 1;
        } catch (err) {
          const reason = errorMessage(err, 'Übertragung fehlgeschlagen.');
          setPhotoWarning(
            `Foto konnte nicht hochgeladen werden (${reason}). Du kannst es später im Bearbeiten-Dialog nachreichen.`,
          );
          return uploaded;
        }
      }
    }
    // Hinweis, wenn der Standort weder per EXIF noch ueber das Geraet bestimmt
    // werden konnte — z.B. weil der User Standort-Zugriff verweigert hat.
    if (!fallbackGps) {
      setPhotoWarning(
        'Foto hochgeladen, aber kein Standort verfügbar (Browser-Standort verweigert oder kein GPS im Foto).',
      );
    }
    return uploaded;
  }

  /** Speichert einen Stand; `null`, wenn der Nutzer die Warnung nicht bestätigt. */
  async function saveOne({ ar, numeric }: ParsedEntry): Promise<ReadingRead | null> {
    try {
      return await postOne(ar.register.id, numeric, false);
    } catch (err) {
      if (!(err instanceof ApiError && isPlausibilityWarning(err))) throw err;
      const detail = err.problem.detail ?? err.problem.title;
      const ok = window.confirm(
        `${ar.register.label} (${ar.register.obis_code}): ${detail}\n\nTrotzdem speichern?`,
      );
      return ok ? postOne(ar.register.id, numeric, true) : null;
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setPhotoWarning(null);
    const filled = registers
      .map((ar) => ({
        ar,
        raw: (values[ar.register.id] ?? '').trim(),
      }))
      .filter((x) => x.raw !== '');
    if (filled.length === 0) {
      setError('Bitte mindestens einen Wert eingeben.');
      return;
    }
    const timeError = readingTimeError();
    if (timeError) {
      setError(timeError);
      return;
    }
    setBusy(true);
    try {
      // Erst ALLE Werte parsen — geht der Server mitten im Submit verloren,
      // muss der Rest der Gruppe fertig geparst in die Offline-Queue können.
      const parsed: ParsedEntry[] = [];
      for (const { ar, raw } of filled) {
        try {
          parsed.push({ ar, numeric: parseDe(raw) });
        } catch (err) {
          if (err instanceof RangeError) {
            throw new Error(`${ar.register.label}: ${err.message}`, { cause: err });
          }
          throw err;
        }
      }

      const saved: { ar: ActiveRegister; id: number }[] = [];
      let failure: { err: unknown } | null = null;
      for (const [index, entry] of parsed.entries()) {
        try {
          const reading = await saveOne(entry);
          if (reading !== null) saved.push({ ar: entry.ar, id: reading.id });
        } catch (err) {
          forgetValues(saved.map(({ ar }) => ar.register.id));
          if (err instanceof NetworkError) {
            await enqueueRemaining(parsed.slice(index), saved.length);
            return;
          }
          failure = { err };
          break;
        }
      }

      const photoCount = await uploadPhotos(saved.map(({ id }) => id));
      if (saved.length > 0) onSaved();
      if (failure !== null) {
        const reason = submitErrorText(failure.err);
        setError(
          saved.length > 0
            ? `${reason} — Bereits gespeichert: ${saved.map(({ ar }) => ar.register.label).join(', ')}.`
            : reason,
        );
        return;
      }
      if (saved.length > 0) {
        const baseMsg =
          saved.length === 1
            ? '1 Stand gespeichert.'
            : `${saved.length} Stände gespeichert (${formatDateTimeDe(effectiveReadingInput)}).`;
        setSuccess(
          photoCount > 0
            ? `${baseMsg} ${photos.length === 1 ? 'Foto' : `${photos.length} Fotos`} angehängt.`
            : baseMsg,
        );
        forgetValues(saved.map(({ ar }) => ar.register.id));
        setNote('');
        setPhotos([]);
      }
    } catch (err) {
      setError(submitErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 pb-44 md:pb-8">
      <Section header="Stände">
        <div className="space-y-4 p-5">
          {registers.map((ar) => {
            const state = stateByRegister.get(ar.register.id) ?? null;
            return (
              <RegisterRow
                key={ar.register.id}
                register={ar.register}
                state={state}
                statePending={pendingStateRegisterIds.has(ar.register.id)}
                value={values[ar.register.id] ?? ''}
                setValue={setValue}
                transformerFactor={mp.transformer_factor}
              />
            );
          })}
        </div>
      </Section>

      <Section header="Zeitpunkt & Notiz">
        <div className="space-y-3 p-5">
          <div>
            <span className="mb-1.5 block text-caption-bold text-tertiary">Ablesung</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setReadingMode('current')}
                className={cx(
                  'flex-1 rounded-pill border-hairline px-3 py-2 text-body-sm font-semibold',
                  readingMode === 'current'
                    ? 'border-primary bg-primary-fill text-white'
                    : 'border-border bg-fill text-secondary',
                )}
              >
                Aktueller Stand
              </button>
              <button
                type="button"
                onClick={() => setReadingMode('historical')}
                className={cx(
                  'flex-1 rounded-pill border-hairline px-3 py-2 text-body-sm font-semibold',
                  readingMode === 'historical'
                    ? 'border-primary bg-primary-fill text-white'
                    : 'border-border bg-fill text-secondary',
                )}
              >
                Historischer Monatswert
              </button>
            </div>
          </div>
          {readingMode === 'current' ? (
            <TextField
              label="Ablesedatum"
              type="datetime-local"
              value={readingAt}
              onChange={(e) => setReadingAt(e.target.value)}
              required
            />
          ) : (
            <TextField
              label="Abrechnungsmonat"
              type="month"
              value={historicalMonth}
              max={lastCompletedMonth()}
              onChange={(e) => setHistoricalMonth(e.target.value)}
              hint="Im Zähler gespeicherter Monatsend-Stand — wird dem Monatsende zugeordnet."
              required
            />
          )}
          <TextField
            label="Notiz (optional)"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            hint="Wird auf alle Register dieser Erfassung übernommen."
          />
        </div>
      </Section>

      <Section header="Fotos (optional, bis zu 6)">
        <div className="p-5">
          <PhotoPicker photos={photos} onChange={setPhotos} />
        </div>
      </Section>

      <StickySave
        busy={busy}
        disabled={registers.length === 0}
        error={error}
        warning={photoWarning}
        success={success}
      />
    </form>
  );
}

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

function PhotoPicker({ photos, onChange }: { photos: File[]; onChange: (files: File[]) => void }) {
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

// React.memo: rendert nur, wenn sich Props effektiv ändern. Zusammen mit
// useCallback(setValue, []) und useMemo für die Delta-Berechnung sorgt das
// dafür, dass beim Tippen in Feld 1 nur dessen RegisterRow re-rendert.
const RegisterRow = memo(function RegisterRow({
  register,
  state,
  statePending,
  value,
  setValue,
  transformerFactor,
}: {
  register: RegisterRead;
  state: RegisterStateRead | null;
  /** true, wenn der angezeigte letzte Stand ein noch nicht gesyncter Offline-Wert ist. */
  statePending: boolean;
  value: string;
  setValue: (registerId: number, v: string) => void;
  transformerFactor: number | null;
}) {
  const onChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setValue(register.id, e.target.value),
    [setValue, register.id],
  );

  const { delta, negative } = useMemo(() => {
    let parsed: number | null;
    try {
      parsed = value.trim() === '' ? null : Number(parseDe(value));
    } catch {
      parsed = null;
    }
    const lastValue = state?.last_reading_value ? Number(state.last_reading_value) : null;
    const rawDelta = parsed !== null && lastValue !== null ? parsed - lastValue : null;
    const d =
      rawDelta !== null && transformerFactor !== null ? rawDelta * transformerFactor : rawDelta;
    const neg = d !== null && d < 0 && !register.accepts_deliveries;
    return { delta: d, negative: neg };
  }, [value, state, transformerFactor, register.accepts_deliveries]);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-body font-semibold text-label">{register.label}</span>
        {isObisCode(register.obis_code) ? (
          <code className="num rounded-badge bg-fill px-1.5 py-0.5 text-caption text-tertiary">
            {register.obis_code}
          </code>
        ) : null}
        <span className="text-caption text-tertiary">
          letzter Stand:{' '}
          {state?.last_reading_value
            ? `${formatDe(state.last_reading_value)} ${register.unit}`
            : '—'}
          {statePending ? ' (ausstehend)' : ''}
          {state?.last_reading_at ? ` · ${formatDateTimeDe(state.last_reading_at)}` : ''}
        </span>
      </div>
      <div className="flex items-stretch gap-2">
        <TextField
          label={<span className="normal-case">{register.unit}</span>}
          type="text"
          inputMode="decimal"
          pattern="[0-9.,]+"
          value={value}
          onChange={onChange}
          placeholder="leer = nicht erfassen"
          numeric
          inputClassName="text-headline"
        />
      </div>
      {delta !== null ? (
        <div
          className={cx(
            'mx-auto w-fit rounded-full px-3 py-1 text-caption font-semibold',
            negative ? 'bg-danger/15 text-danger' : 'bg-success/15 text-success',
          )}
        >
          {negative ? '⚠ ' : '+'}
          {formatDe(delta)} {register.unit}
        </div>
      ) : null}
    </div>
  );
});

// ---------------------------------------------------------------------------
// Lieferungs-Formular: ein Register + Menge + Zeitpunkt.
// ---------------------------------------------------------------------------

function DeliveryForm({
  registers,
  onSaved,
}: {
  registers: ActiveRegister[];
  onSaved: () => void;
}) {
  const [chosenRegisterId, setRegisterId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [deliveryAt, setDeliveryAt] = useState(nowForInput());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Gewähltes Register gilt nur, solange es zur Liste gehört — sonst das
  // erste (abgeleitet statt per Effekt nachgezogen).
  const registerId = registers.some((ar) => ar.register.id === chosenRegisterId)
    ? chosenRegisterId
    : (registers[0]?.register.id ?? null);

  const selected = registers.find((ar) => ar.register.id === registerId) ?? null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (registerId === null) return;
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const numeric = parseDe(amount);
      const created = await api.post<DeliveryRead>(`/registers/${registerId}/deliveries`, {
        amount: numeric,
        delivery_at: localInputToIso(deliveryAt),
        note: note || null,
      });
      setSuccess(
        `Lieferung erfasst: ${formatDe(created.amount)} (${formatDateTimeDe(created.delivery_at)}).`,
      );
      setAmount('');
      setNote('');
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) setError(err.problem.detail ?? err.problem.title);
      else if (err instanceof RangeError) setError(err.message);
      else setError('Konnte Lieferung nicht erfassen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 pb-44 md:pb-8">
      <Section header="Lieferung">
        <div className="space-y-3 p-5">
          {registers.length > 1 ? (
            <Select
              label="Register"
              value={registerId ?? ''}
              onChange={(e) => setRegisterId(Number(e.target.value))}
            >
              {registers.map((ar) => (
                <option key={ar.register.id} value={ar.register.id}>
                  {ar.register.label} ({ar.register.unit})
                </option>
              ))}
            </Select>
          ) : null}
          <TextField
            label={`Menge (${selected?.register.unit ?? ''})`}
            type="text"
            inputMode="decimal"
            pattern="[0-9.,]+"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            numeric
            inputClassName="text-headline"
          />
          <TextField
            label="Lieferdatum"
            type="datetime-local"
            value={deliveryAt}
            onChange={(e) => setDeliveryAt(e.target.value)}
            required
          />
          <TextField
            label="Notiz (optional)"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </Section>

      <StickySave busy={busy} disabled={registerId === null} error={error} success={success} />
    </form>
  );
}

/**
 * Speichern-Leiste samt Rückmeldung. Die Meldungen stehen bewusst hier und
 * nicht am Formularende: auf dem Smartphone klebt die Leiste im Sichtbereich,
 * das Formularende liegt weit darunter.
 */
function StickySave({
  busy,
  disabled,
  error,
  warning = null,
  success,
}: {
  busy: boolean;
  disabled: boolean;
  error: string | null;
  warning?: string | null;
  success: string | null;
}) {
  return (
    <div
      data-testid="save-bar"
      className="fixed right-0 bottom-(--app-bottom) left-0 z-20 space-y-2 border-t-hairline border-border bg-surface-high px-4 py-3 md:static md:bottom-auto md:border-0 md:bg-transparent md:p-0 md:pt-2"
    >
      {error ? (
        <div
          role="alert"
          data-testid="record-error"
          className="rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-caption text-danger"
        >
          {error}
        </div>
      ) : null}
      {warning ? (
        <div
          role="status"
          data-testid="record-photo-warning"
          className="rounded-card border-hairline border-warning/40 bg-warning/10 p-3 text-caption text-secondary"
        >
          {warning}
        </div>
      ) : null}
      {success ? (
        <div
          role="status"
          data-testid="record-success"
          className="rounded-card border-hairline border-success/40 bg-success/10 p-3 text-caption text-success"
        >
          {success}
        </div>
      ) : null}
      <Button
        type="submit"
        variant="filled"
        size="lg"
        fullWidth
        leftIcon={<Check size={18} />}
        disabled={busy || disabled}
      >
        {busy ? 'Speichere…' : 'Speichern'}
      </Button>
    </div>
  );
}

function PageContainer({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full bg-bg">
      <div className="p-4 md:p-7">{children}</div>
    </div>
  );
}
