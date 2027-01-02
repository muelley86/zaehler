/**
 * Spalte rechts ab 1200 px: die gewählte Messstelle erfassen, darunter ihre letzten
 * Ablesungen und der Verbrauch je Monat. Leser sehen Notizen statt des Formulars.
 */

import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { ChevronRight, QrCode } from 'lucide-react';
import { Link, useNavigate } from 'react-router';

import { HOME_PATH } from '@/components/shell/navItems';
import { Button } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { warningFor } from '@/features/recording/recordAddress';
import { Arrival, ParamWarning, ReadingCode } from '@/features/recording/RecordPageParts';
import { ReadOnlyPanel, RecordPanelView } from '@/features/recording/RecordPanel';
import { RecordSheets } from '@/features/recording/RecordSheets';
import { UndoNotices } from '@/features/recording/UndoNotice';
import { canRecord } from '@/lib/permissions';
import { isMeasuringPointReadable } from '@/lib/readingDue';

import { MonthUsage } from './MonthUsage';
import type { OverviewItem } from './monthTable';
import { RecentReadings } from './RecentReadings';
import type { ColumnSelection } from './useColumnSelection';
import { useRecordColumn, type RecordColumnSource } from './useRecordColumn';

interface RecordColumnProps extends RecordColumnSource, Omit<ColumnSelection, 'item'> {
  box: RefObject<HTMLElement | null>;
  months: string[];
  now: Date;
  /** `false`: Die Messstellen stehen ohne ihre Verbräuche da. */
  loaded: boolean;
  /** Wie oft der Benutzer in der Tabelle gewählt hat: Der Hinweis zum Code gilt dann nicht mehr. */
  picks: number;
}

const NO_REGISTER = 'Diese Messstelle hat kein aktives Register, es gibt nichts abzulesen.';

/**
 * Klebt am Fenster. Ist die Spalte höher, läuft sie mit dem Dokument mit, bis ihr
 * Ende erreicht ist: Der obere Abstand wird dafür um den Überstand negativ.
 */
const STICKY =
  'sticky top-[min(1rem,calc(100dvh-var(--column-height,0px)))] self-start border-l-hairline border-separator pl-6';

function usePublishedHeight(box: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const column = box.current;
    if (!column) return;
    const observer = new ResizeObserver(() =>
      column.style.setProperty('--column-height', `${column.offsetHeight}px`),
    );
    observer.observe(column);
    return () => observer.disconnect();
  }, [box]);
}

type Column = ReturnType<typeof useRecordColumn>;

export function RecordColumn(props: RecordColumnProps) {
  const { box, item, months, now, loaded, picks } = props;
  const isRecorder = canRecord(useAuth().me);
  const column = useRecordColumn(props);
  const { view, pending, qr } = column;
  usePublishedHeight(box);
  const { dismiss } = qr;
  useEffect(() => dismiss(), [picks, dismiss]);

  return (
    <aside ref={box} aria-label="Gewählte Messstelle" className={STICKY}>
      <div className="space-y-4">
        {isRecorder ? <Scanner column={column} /> : null}
        <Warnings warning={pending ? null : qr.warning} unknownMp={props.unknownMp} qr={qr} />
        {pending ? <ReadingCode onCancel={column.cancelScan} /> : null}
        {/* Versteckt statt ausgehängt, sonst gingen die Fotos verloren. */}
        <div hidden={pending}>
          <StatusLines isAllDone={column.isAllDone} isHidden={props.isHidden} />
          <Panel item={item} month={props.month} isRecorder={isRecorder} column={column} />
        </div>
      </div>
      <Arrival view={view} round={null} readingCode={pending} />
      {/* Immer an derselben Stelle: Die Meldung übersteht jeden Wechsel der Messstelle. */}
      <UndoNotices {...column.undoNotices} />
      <div hidden={pending} className="space-y-6 pt-4">
        <RecentReadings
          key={item.id}
          mpId={item.id}
          mp={view.kind === 'form' ? view.mp : undefined}
        />
        <MonthUsage item={item} months={months} now={now} loaded={loaded} />
        <DetailLink item={item} />
      </div>
    </aside>
  );
}

function Scanner({ column }: { column: Column }) {
  const { data, qr, go, handleScanned } = column;
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => setIsOpen(false), []);
  return (
    <>
      <Button
        variant="bordered"
        size="sm"
        fullWidth
        leftIcon={<QrCode size={16} aria-hidden />}
        onClick={() => setIsOpen(true)}
      >
        QR-Code scannen
      </Button>
      <RecordSheets
        scannerOpen={isOpen}
        onScanned={handleScanned}
        onCloseScanner={close}
        assignToken={data.points ? qr.assignToken : null}
        recordable={data.points?.filter(isMeasuringPointReadable) ?? []}
        onAssigned={go.toAssigned}
        onCloseAssign={qr.closeAssign}
      />
    </>
  );
}

interface WarningsProps {
  /** Hinweis zum letzten Code. */
  warning: string | null;
  unknownMp: string | null;
  qr: Column['qr'];
}

function Warnings({ warning, unknownMp, qr }: WarningsProps) {
  const navigate = useNavigate();
  const close = () => {
    qr.dismiss();
    if (unknownMp !== null) void navigate(HOME_PATH, { replace: true });
  };
  const text = warning ?? (unknownMp === null ? null : warningFor(unknownMp));
  return <ParamWarning text={text} onClose={close} onList={null} />;
}

function StatusLines({ isAllDone, isHidden }: { isAllDone: boolean; isHidden: boolean }) {
  return (
    <>
      <div role="status" className="text-headline text-success">
        {isAllDone ? <p className="pb-4">Alles abgelesen</p> : null}
      </div>
      {isHidden && !isAllDone ? (
        <p role="note" className="pb-4 text-body-sm text-secondary">
          Diese Messstelle ist nicht in der gefilterten Auswahl.
        </p>
      ) : null}
    </>
  );
}

interface PanelProps {
  item: OverviewItem;
  month: string | null;
  isRecorder: boolean;
  column: Column;
}

function Panel({ item, month, isRecorder, column }: PanelProps) {
  const { data, saveLabel, handleSaved } = column;
  const hasRegisters = item.registers.length > 0;
  if (!isRecorder || !hasRegisters) {
    return <ReadOnlyPanel mpId={item.id} data={data} hint={hasRegisters ? null : NO_REGISTER} />;
  }
  return (
    <RecordPanelView
      mpId={item.id}
      data={data}
      suggestedMonth={month}
      saveLabel={saveLabel}
      onSaved={handleSaved}
    />
  );
}

function DetailLink({ item }: { item: OverviewItem }) {
  if (useAuth().me?.role !== 'admin') return null;
  return (
    <Link
      to={`/admin/messstellen/${item.id}`}
      className="inline-flex min-h-10 items-center gap-1 text-body font-semibold text-primary-deep hover:underline"
    >
      Zur Detailseite
      <ChevronRight size={18} aria-hidden />
    </Link>
  );
}
