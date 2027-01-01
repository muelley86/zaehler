import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { Gauge, QrCode } from 'lucide-react';

import { StaleDataHint } from '@/components/StaleDataHint';
import {
  EmptyState,
  LargeTitle,
  Pill,
  Section,
  SingleSelectDropdown,
  TypeBadge,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { MeasuringPointNotes } from '@/features/measuring-point-notes/MeasuringPointNotes';
import { refreshOverview } from '@/features/overview/overviewStore';
import { activeRegisters } from '@/features/overview/snapshotItems';
import { isValidToken } from '@/features/scanner/parseScannedUrl';
import { ApiError, api } from '@/lib/api';
import { describeMeterType } from '@/lib/meterLabels';
import { isMeasuringPointReadable } from '@/lib/readingDue';
import type { MeasuringPointRead, QrTokenResolveResponse } from '@/lib/types';

import { DeliveryForm } from './DeliveryForm';
import { ReadingsForm } from './ReadingsForm';
import { useRecordData } from './useRecordData';

// Lazy-Load: der QR-Scanner zieht ``html5-qrcode`` nach (~70 KB) und wird
// nur beim ersten Tap auf "Scannen" tatsächlich geladen.
const QrScanSheet = lazy(() =>
  import('@/features/scanner/QrScanSheet').then((m) => ({ default: m.QrScanSheet })),
);
const TokenAssignSheet = lazy(() =>
  import('@/features/scanner/TokenAssignSheet').then((m) => ({ default: m.TokenAssignSheet })),
);

/** ``?token=`` mit ungültigem Format — läuft wie ein Resolve-Fehler durch die
 * Promise-Kette des Token-Effekts, ohne dass ein Request abgeht. */
class InvalidQrTokenError extends Error {}

function rememberedMp(state: unknown): number | null {
  if (typeof state !== 'object' || state === null || !('mpId' in state)) return null;
  return typeof state.mpId === 'number' ? state.mpId : null;
}

/** Löst den Token auf. Das Format wird geprüft, BEVOR er in den API-Pfad kommt —
 * ein manipulierter Query-Param (z. B. `..%2f..`) darf ihn nicht verschieben. */
function resolveToken(token: string): Promise<QrTokenResolveResponse> {
  return isValidToken(token)
    ? api.get<QrTokenResolveResponse>(`/qr-tokens/${encodeURIComponent(token)}/resolve`)
    : Promise.reject(new InvalidQrTokenError());
}

function tokenErrorText(err: unknown): string {
  if (err instanceof InvalidQrTokenError) return 'Ungültiger QR-Code.';
  return err instanceof ApiError && err.status === 404
    ? 'Ungültiger QR-Code — keine Zuordnung gefunden.'
    : 'QR-Code konnte nicht aufgelöst werden.';
}

interface TokenHandlers {
  onResolved: (mpId: number) => void;
  onAssign: (token: string) => void;
  onWarning: (text: string) => void;
}

/** `?token=` auflösen und danach aus der Adresse nehmen. Handler müssen stabil sein. */
function useTokenParam({ onResolved, onAssign, onWarning }: TokenHandlers): void {
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const tokenParam = searchParams.get('token');
    if (tokenParam === null) return;
    const next = new URLSearchParams(searchParams);
    next.delete('token');
    const token = tokenParam.trim();
    resolveToken(token)
      .then((resolved) => {
        if (resolved.measuring_point_id !== null) onResolved(resolved.measuring_point_id);
        else if (resolved.can_assign) onAssign(token);
        else {
          onWarning(
            'Dieser QR-Code ist noch keiner Messstelle zugeordnet — bitte den Admin um die Zuordnung bitten.',
          );
        }
      })
      .catch((err: unknown) => onWarning(tokenErrorText(err)))
      .finally(() => setSearchParams(next, { replace: true }));
  }, [searchParams, setSearchParams, onResolved, onAssign, onWarning]);
}

interface MpSelection {
  points: MeasuringPointRead[] | null;
  mpId: number | null;
  setMpId: (mpId: number) => void;
  onWarning: (text: string) => void;
}

/**
 * Auswahl aus `?mp=`: hat IMMER Vorrang, auch wenn schon eine andere Messstelle
 * gewählt ist (typisch nach einem QR-Scan). Auswahl und Hinweis werden beim
 * Rendern abgeleitet; der Effekt räumt nur die Adresse auf, damit der nächste
 * Wechsel von Hand nicht zurückspringt.
 */
function useMpParam({ points, mpId, setMpId, onWarning }: MpSelection): void {
  const [searchParams, setSearchParams] = useSearchParams();
  const mpParam = searchParams.get('mp');
  const [appliedMpParam, setAppliedMpParam] = useState<string | null>(null);
  if (points && mpParam !== appliedMpParam) {
    setAppliedMpParam(mpParam);
    if (mpParam !== null) {
      const parsed = Number.parseInt(mpParam, 10);
      const target = points.find((mp) => mp.id === parsed);
      if (target && isMeasuringPointReadable(target)) setMpId(target.id);
      else {
        onWarning(
          target
            ? `Messstelle „${target.name}" hat keine aktiven Register.`
            : `Messstelle mit ID ${mpParam} wurde nicht gefunden.`,
        );
      }
    }
  }

  // Default: erste Messstelle mit aktiven Registern, falls keine (gültige)
  // gewählt ist. Solange ein ?mp= ansteht, hat der Vorrang.
  if (points && mpParam === null && !points.some((mp) => mp.id === mpId)) {
    const first = points.find(isMeasuringPointReadable);
    if (first) setMpId(first.id);
  }

  useEffect(() => {
    if (!points || mpParam === null) return;
    const next = new URLSearchParams(searchParams);
    next.delete('mp');
    setSearchParams(next, { replace: true });
  }, [points, mpParam, searchParams, setSearchParams]);
}

/** Merkt die Auswahl im Verlaufseintrag: Nach einem App-Update lädt der Service
 * Worker die Seite neu, sonst stünde dann still die erste Messstelle da. */
function useRememberMp(ready: boolean, mpId: number | null, rememberedMpId: number | null): void {
  const { search } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  // Erst merken, wenn die Parameter verarbeitet und aus der Adresse entfernt sind.
  const paramsPending = params.has('mp') || params.has('token');
  useEffect(() => {
    if (!ready || paramsPending || mpId === null || mpId === rememberedMpId) return;
    void navigate({ search }, { replace: true, state: { mpId } });
  }, [ready, paramsPending, mpId, rememberedMpId, search, navigate]);
}

export function RecordPage() {
  const { me } = useAuth();
  const rememberedMpId = rememberedMp(useLocation().state);
  const [mpId, setMpId] = useState<number | null>(rememberedMpId);
  // Einmaliger Hinweis zu ?mp= oder QR-Code, bis er geschlossen wird.
  const [paramWarning, setParamWarning] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  // Noch unzugeordneter Token (Admin und Erfasser mit can_assign_qr_tokens).
  const [assignToken, setAssignToken] = useState<string | null>(null);
  const data = useRecordData(mpId);
  const { points, reloadStates } = data;

  useTokenParam({ onResolved: setMpId, onAssign: setAssignToken, onWarning: setParamWarning });
  useMpParam({ points, mpId, setMpId, onWarning: setParamWarning });
  useRememberMp(points !== null, mpId, rememberedMpId);

  // Stabil, sonst startet der QrScanSheet-Effect bei jedem Render neu (neuer
  // getUserMedia-Aufruf und damit neuer Permission-Prompt).
  const closeScanner = useCallback(() => setScannerOpen(false), []);
  const openScanner = () => setScannerOpen(true);
  const handleSaved = useCallback(() => {
    reloadStates();
    void refreshOverview();
  }, [reloadStates]);

  const handleAssigned = (assignedMpId: number) => {
    setMpId(assignedMpId);
    setAssignToken(null);
  };

  if (!points) return <LoadingPage error={data.error} />;
  const recordable = points.filter(isMeasuringPointReadable);
  if (recordable.length === 0) return <EmptyPage isAdmin={me?.role === 'admin'} />;
  const selected = points.find((mp) => mp.id === mpId) ?? null;

  return (
    <PageContainer>
      <div className="space-y-5">
        <ScanTitle onScan={openScanner} />
        <StaleDataHint servedAt={data.servedAt} fromCache={data.fromCache} />
        {paramWarning ? (
          <ParamWarning text={paramWarning} onClose={() => setParamWarning(null)} />
        ) : null}
        <MpSection
          recordable={recordable}
          selected={selected}
          mpId={mpId}
          onSelect={setMpId}
          onScan={openScanner}
        />
        {selected ? <MpForms mp={selected} data={data} onSaved={handleSaved} /> : null}
        <Suspense fallback={null}>
          {scannerOpen ? <QrScanSheet open={scannerOpen} onClose={closeScanner} /> : null}
        </Suspense>
        <Suspense fallback={null}>
          {assignToken !== null ? (
            <TokenAssignSheet
              token={assignToken}
              measuringPoints={recordable}
              onAssigned={handleAssigned}
              onClose={() => setAssignToken(null)}
            />
          ) : null}
        </Suspense>
      </div>
    </PageContainer>
  );
}

function ScanTitle({ onScan }: { onScan: () => void }) {
  return (
    <LargeTitle
      title="Erfassen"
      headerAction={
        <button
          type="button"
          onClick={onScan}
          aria-label="QR-Code scannen"
          className="flex h-11 w-11 items-center justify-center rounded-full"
        >
          <QrCode size={22} />
        </button>
      }
    />
  );
}

interface MpFormsProps {
  mp: MeasuringPointRead;
  data: ReturnType<typeof useRecordData>;
  onSaved: () => void;
}

/** Stände oder, bei nachfüllbaren Registern, Lieferung. */
function MpForms({ mp, data, onSaved }: MpFormsProps) {
  const [mode, setMode] = useState<'reading' | 'delivery'>('reading');
  const registers = useMemo(() => activeRegisters(mp), [mp]);
  const deliveryRegisters = registers.filter((register) => register.accepts_deliveries);
  return (
    <>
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
      {mode === 'reading' ? (
        <ReadingsForm
          mp={mp}
          registers={registers}
          states={data.states}
          pendingRegisterIds={data.pendingRegisterIds}
          onSaved={onSaved}
        />
      ) : (
        <DeliveryForm registers={deliveryRegisters} onSaved={onSaved} />
      )}
    </>
  );
}

interface MpSectionProps {
  recordable: MeasuringPointRead[];
  selected: MeasuringPointRead | null;
  mpId: number | null;
  onSelect: (mpId: number) => void;
  onScan: () => void;
}

function MpSection({ recordable, selected, mpId, onSelect, onScan }: MpSectionProps) {
  return (
    <Section header="Messstelle">
      <div className="p-5">
        <div className="flex items-stretch gap-2">
          <div className="flex-1">
            <SingleSelectDropdown
              options={recordable.map((mp) => ({ value: mp.id, label: mp.name }))}
              value={mpId}
              onChange={onSelect}
              placeholder="Messstelle wählen"
            />
          </div>
          <button
            type="button"
            onClick={onScan}
            aria-label="QR-Code scannen"
            title="QR-Code scannen"
            className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-pill border-hairline border-border bg-fill text-secondary transition-colors hover:bg-fill-strong hover:text-label md:inline-flex"
          >
            <QrCode size={20} />
          </button>
        </div>
        {selected ? <MpDetails mp={selected} /> : null}
      </div>
    </Section>
  );
}

function MpDetails({ mp }: { mp: MeasuringPointRead }) {
  return (
    <>
      <div className="mt-3 flex items-center gap-2.5 text-caption text-tertiary">
        <TypeBadge type={mp.type} size="sm" />
        <span>{describeMeterType(mp.type, mp.heating_source)}</span>
        {mp.location_name ? <span>· {mp.location_name}</span> : null}
      </div>
      {mp.transformer_factor !== null ? (
        <div className="mt-3 rounded-card border-hairline border-primary/40 bg-primary-soft p-3 text-caption text-primary-deep">
          Wandlerfaktor ×{mp.transformer_factor} — gib hier den Sekundärwert vom Zähler ein.
          Verbräuche werden mit diesem Faktor multipliziert.
        </div>
      ) : null}
      <MeasuringPointNotes key={mp.id} mpId={mp.id} variant="compact" />
    </>
  );
}

function ParamWarning({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div
      data-testid="record-param-warning"
      className="flex items-start justify-between gap-3 rounded-card border-hairline border-warning/40 bg-warning/10 p-3 text-caption text-secondary"
    >
      <span>{text}</span>
      <button
        type="button"
        onClick={onClose}
        className="font-semibold text-primary-deep hover:underline"
        aria-label="Hinweis schließen"
      >
        OK
      </button>
    </div>
  );
}

function LoadingPage({ error }: { error: string | null }) {
  return (
    <PageContainer>
      <LargeTitle title="Erfassen" />
      <div className="text-tertiary">Lade…</div>
      {error ? (
        <div className="mt-3 rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-caption text-danger">
          {error}
        </div>
      ) : null}
    </PageContainer>
  );
}

function EmptyPage({ isAdmin }: { isAdmin: boolean }) {
  return (
    <PageContainer>
      <LargeTitle title="Erfassen" />
      <EmptyState
        icon={<Gauge size={32} />}
        title="Keine aktiven Register"
        description={
          isAdmin
            ? 'Lege zuerst eine Messstelle an.'
            : 'Für dich ist noch keine Messstelle freigegeben. Bitte wende dich an einen Admin.'
        }
      />
    </PageContainer>
  );
}

function PageContainer({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full bg-bg">
      <div className="p-4 md:p-7">{children}</div>
    </div>
  );
}
