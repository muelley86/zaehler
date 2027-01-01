import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { Pill, Skeleton, TypeBadge } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { MeasuringPointNotes } from '@/features/measuring-point-notes/MeasuringPointNotes';
import { refreshOverview } from '@/features/overview/overviewStore';
import { activeRegisters } from '@/features/overview/snapshotItems';
import { formatDateDe } from '@/lib/format';
import { describeMeterType } from '@/lib/meterLabels';
import type { MeasuringPointRead, RegisterRead } from '@/lib/types';

import { DeliveryForm } from './DeliveryForm';
import { ReadingsForm } from './ReadingsForm';
import type { StoredReading } from './saveMessages';
import { useRecordData } from './useRecordData';
import type { RecordData } from './useRecordData';
import { useRecordForm } from './useRecordForm';

/** Alles, was ein Erfassen gesichert hat; leer bei einer Lieferung. */
export interface SavedGroup {
  mpId: number;
  mpName: string;
  readingIds: number[];
  itemIds: string[];
}

interface RecordPanelProps {
  mpId: number;
  /** 'YYYY-MM' aus der angetippten Lücke. */
  suggestedMonth: string | null;
  saveLabel?: string;
  /**
   * Genau einmal je Erfassen, sobald keine Warnung und kein Fehlschlag mehr offen
   * ist. Wird es ohne Ansicht oder erst am nächsten Tag fertig, kommt nichts.
   */
  onSaved: (group: SavedGroup, message: string) => void;
}

/**
 * Erfassen einer Messstelle, lädt ihre Daten selbst. Ein `key` von außen ist
 * unnötig: Die Messstellen bleiben beim Wechsel geladen, das Formular beginnt
 * mit jeder Messstelle neu.
 */
export function RecordPanel(props: RecordPanelProps) {
  return <RecordPanelView {...props} data={useRecordData(props.mpId)} />;
}

/** Wie `RecordPanel`, mit den Daten der Seite: Sonst lüden beide die Messstellen. */
export function RecordPanelView(props: RecordPanelProps & { data: RecordData }) {
  const { mpId, data, saveLabel = 'Speichern', ...rest } = props;
  if (!data.points) return <PanelPlaceholder error={data.error} />;
  const mp = data.points.find(({ id }) => id === mpId);
  if (!mp) return <PanelError text={NOT_AVAILABLE} />;
  return <PanelContent key={mpId} mp={mp} data={data} saveLabel={saveLabel} {...rest} />;
}

const NOT_AVAILABLE = 'Diese Messstelle ist nicht verfügbar.';

interface ReadOnlyPanelProps {
  mpId: number;
  data: RecordData;
  /** Warum hier nichts erfasst wird. */
  hint: string | null;
}

/** Messstelle mit ihren Notizen ohne Formular: für Leser und ohne aktives Register. */
export function ReadOnlyPanel({ mpId, data, hint }: ReadOnlyPanelProps) {
  if (!data.points) return <PanelPlaceholder error={data.error} />;
  const mp = data.points.find(({ id }) => id === mpId);
  if (!mp) return <PanelError text={NOT_AVAILABLE} />;
  return (
    <div className="space-y-4">
      <PanelHeader mp={mp} registers={activeRegisters(mp)} states={data.states} />
      {hint ? <p className="text-body text-secondary">{hint}</p> : null}
      <MeasuringPointNotes key={mpId} mpId={mpId} variant="card" />
    </div>
  );
}

interface PanelContentProps extends Omit<RecordPanelProps, 'mpId' | 'saveLabel'> {
  mp: MeasuringPointRead;
  data: RecordData;
  saveLabel: string;
}

function PanelContent({ mp, data, suggestedMonth, saveLabel, onSaved }: PanelContentProps) {
  const userId = useAuth().me?.id ?? null;
  const { reloadStates, states, pendingRegisterIds } = data;
  const { id: mpId, name: mpName } = mp;
  const key = useMemo(() => ({ userId, mpId }), [userId, mpId]);
  const onFinished = useCallback(
    (stored: StoredReading[], message: string) => {
      const readingIds = stored.flatMap(({ readingId }) => (readingId === null ? [] : [readingId]));
      const itemIds = stored.flatMap(({ itemId }) => (itemId === null ? [] : [itemId]));
      onSaved({ mpId, mpName, readingIds, itemIds }, message);
    },
    [mpId, mpName, onSaved],
  );
  // Hier statt im Formular: Der Wechsel zu „Lieferung“ verwirft sonst die Fotos.
  const { form, actions } = useRecordForm(key, { onSettled: reloadStates, onFinished });
  const [mode, setMode] = useState<Mode>('reading');
  const registers = useMemo(() => activeRegisters(mp), [mp]);
  const refillable = registers.filter((register) => register.accepts_deliveries);

  function handleDelivered() {
    reloadStates();
    void refreshOverview();
    onFinished([], ''); // Die Lieferung meldet ihr Formular selbst.
  }

  return (
    <div className="space-y-4">
      <PanelHeader mp={mp} registers={registers} states={states}>
        {mp.transformer_factor !== null ? <FactorHint factor={mp.transformer_factor} /> : null}
        <MeasuringPointNotes mpId={mpId} variant="compact" />
      </PanelHeader>
      {refillable.length > 0 ? <ModeSwitch mode={mode} onChange={setMode} /> : null}
      {refillable.length > 0 && mode === 'delivery' ? (
        <DeliveryForm registers={refillable} onSaved={handleDelivered} />
      ) : (
        <ReadingsForm
          {...{ userId, mp, registers, states, pendingRegisterIds, form, actions }}
          {...{ suggestedMonth, saveLabel }}
        />
      )}
    </div>
  );
}

type Mode = 'reading' | 'delivery';

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Pill active={mode === 'reading'} onClick={() => onChange('reading')}>
        Stand
      </Pill>
      <Pill active={mode === 'delivery'} onClick={() => onChange('delivery')}>
        Lieferung
      </Pill>
    </div>
  );
}

interface PanelHeaderProps {
  mp: MeasuringPointRead;
  registers: RegisterRead[];
  states: RecordData['states'];
}

/** Jüngste Ablesung; `undefined`, solange sie unbekannt ist. */
function lastReadingAt({ mp, registers, states }: PanelHeaderProps): string | null | undefined {
  const known = registers.flatMap(({ id }) => states.get(id)?.last_reading_at ?? []);
  const [newest] = [...known, ...(mp.last_reading_at ? [mp.last_reading_at] : [])].sort(
    (a, b) => Date.parse(b) - Date.parse(a),
  );
  return newest ?? mp.last_reading_at;
}

function FactorHint({ factor }: { factor: number }) {
  return (
    <p className="mt-3 rounded-card border-hairline border-primary/40 bg-primary-soft p-3 text-caption text-primary-deep">
      Wandlerfaktor ×{factor} — gib hier den Sekundärwert vom Zähler ein. Verbräuche werden mit
      diesem Faktor multipliziert.
    </p>
  );
}

function PanelHeader({ children, ...props }: PanelHeaderProps & { children?: ReactNode }) {
  const { mp } = props;
  const last = lastReadingAt(props);
  const details = [
    describeMeterType(mp.type, mp.heating_source),
    mp.location_name,
    mp.installation_location,
  ];
  return (
    <div>
      <div className="flex items-start gap-3">
        <TypeBadge type={mp.type} />
        <div className="min-w-0 flex-1 text-caption text-tertiary">
          {/* Ohne Formular nimmt die Überschrift den Fokus. */}
          <h2
            {...(children === undefined ? { tabIndex: -1 } : {})}
            className="text-title-3 break-words text-label outline-none"
          >
            {mp.name}
          </h2>
          <p>{details.filter(Boolean).join(' · ')}</p>
          {last === undefined ? null : (
            <p>
              {last === null ? 'Noch nicht abgelesen' : `Letzte Ablesung ${formatDateDe(last)}`}
            </p>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

function PanelPlaceholder({ error }: { error: string | null }) {
  if (error) return <PanelError text={error} />;
  return (
    <div role="status" aria-label="Wird geladen" className="space-y-4">
      <Skeleton className="h-12 w-3/4" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-13 w-full" />
    </div>
  );
}

function PanelError({ text }: { text: string }) {
  return (
    <div
      role="alert"
      className="rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-caption text-danger"
    >
      {text}
    </div>
  );
}
