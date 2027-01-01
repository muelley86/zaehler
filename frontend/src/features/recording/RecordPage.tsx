/** Seite „Erfassen“: Auswahl, Formular einer Messstelle und Rundgang. */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { NavigateOptions } from 'react-router';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { RECORD_PATH } from '@/components/shell/navItems';
import { StaleDataHint } from '@/components/StaleDataHint';
import { useAuth } from '@/features/auth/auth-context';
import { monthWindow } from '@/features/overview/monthWindow';
import { pointsAsItems } from '@/features/overview/snapshotItems';
import { useOverview } from '@/features/overview/useOverview';
import type { ScannedQr } from '@/features/scanner/parseScannedUrl';
import { isMeasuringPointReadable } from '@/lib/readingDue';
import type { MeasuringPointRead } from '@/lib/types';
import { useLatestRef } from '@/lib/useLatestRef';

import {
  FROM_LIST,
  LIST_PARAMS,
  LIST_PATH,
  cameFromList,
  parseMonth,
  parseMpId,
  recordPath,
  viewOf,
} from './recordAddress';
import type { RecordView } from './recordAddress';
import { RecordPanelView } from './RecordPanel';
import type { SavedGroup } from './RecordPanel';
import { RecordPicker } from './RecordPicker';
import { RecordSheets } from './RecordSheets';
import {
  Arrival,
  Loading,
  NothingToRecord,
  OtherPoint,
  PageContainer,
  ParamWarning,
  ReadingCode,
  ResumeRow,
  ScanTitle,
} from './RecordPageParts';
import { RoundBar } from './RoundBar';
import { RoundSummary } from './RoundSummary';
import { UndoNotices } from './UndoNotice';
import { useArrival } from './useArrival';
import { useMoveOnAfterSave } from './useMoveOnAfterSave';
import { useQrToken } from './useQrToken';
import { useRecordData } from './useRecordData';
import { useRoundFlow } from './useRoundFlow';
import { useUndoNotices } from './useUndoNotices';

type RoundFlow = ReturnType<typeof useRoundFlow>;

const viewKeyOf = (view: RecordView): string =>
  view.kind === 'form' ? `form:${view.mp.id}` : view.kind;

/** Hält den Rundgang am Laufen, ohne dass der Benutzer etwas tut. */
function useRoundUpkeep(viewKey: string, flow: RoundFlow): void {
  const latest = useLatestRef(flow);
  const before = useRef(viewKey);
  useEffect(() => {
    const from = before.current;
    before.current = viewKey;
    if (viewKey === 'resume') latest.current.moveOn(null);
    if (viewKey === 'resume' || viewKey === 'summary' || viewKey === 'loading') return;
    // Der Abschluss steht noch aus: Nach „resume“ ist er schon unterwegs, nach einem
    // Scan während des letzten Speicherns kommt er hinter dem gescannten Zähler.
    const scanned = from.startsWith('form:') && viewKey.startsWith('form:');
    if (from !== 'resume' && !scanned) latest.current.dropFinished();
  }, [viewKey, latest]);
}

/** Daten und Ansicht zur Adresse. */
function useRecordView() {
  const userId = useAuth().me?.id ?? null;
  const [params] = useSearchParams();
  const data = useRecordData(parseMpId(params.get('mp')));
  const { points } = data;
  const { items, refreshing } = useOverview(monthWindow(new Date()));
  const flow = useRoundFlow({ userId, points, items });
  // Nur das erste Laden zählt: Ein späteres darf die Ansicht nicht wegnehmen.
  const [overviewSettled, setOverviewSettled] = useState(items !== null || !refreshing);
  if (!overviewSettled && (items !== null || !refreshing)) setOverviewSettled(true);
  const view: RecordView = points
    ? viewOf({ params, points, round: flow.round, overviewSettled })
    : { kind: 'loading' };
  useRoundUpkeep(viewKeyOf(view), flow);
  return { data, items, flow, view, month: parseMonth(params.get('monat')) };
}

/**
 * Wechsel der Messstelle durch Code, Zuordnung und die Knöpfe der Seite.
 * `onLanded`: Ein Code führt zu einer Messstelle, gelesen, direkt oder eben zugeordnet.
 */
function useRecordNavigation(view: RecordView, onLanded: (mpId: number) => void) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  const state: unknown = location.state;
  // Die Adresse mit dem Code wird erst später gerendert; bis dahin gilt er schon als anstehend.
  const [leftKey, setLeftKey] = useState<string | null>(null);
  if (leftKey !== null && leftKey !== location.key) setLeftKey(null);
  // Aus der Liste kommt ein Schritt dazu, sonst ersetzt der neue Zähler den alten.
  const inList = view.kind === 'list';
  const step = inList ? { state: FROM_LIST } : { replace: true, state };
  const land = (mpId: number, options: NavigateOptions) => {
    onLanded(mpId);
    void navigate(recordPath(mpId), options);
  };
  return {
    leaving: leftKey === location.key,
    /** Der Token ist schon ein eigener Schritt im Verlauf oder hat ihn ersetzt. */
    toResolved: (mpId: number) => land(mpId, { replace: true, state }),
    toScanned: (scanned: ScannedQr) => {
      if (scanned.kind === 'mp') {
        land(scanned.mp, step);
        return;
      }
      setLeftKey(location.key);
      // Der Rest der Adresse bleibt: Scheitert der Code, geht es dort weiter.
      const next = new URLSearchParams(inList ? LIST_PARAMS : params);
      next.set('token', scanned.token);
      void navigate(`${RECORD_PATH}?${next.toString()}`, step);
    },
    /** Der freie Code ist jetzt zugeordnet. */
    toAssigned: (mpId: number) => land(mpId, { replace: true, state }),
    toList: () => void navigate(LIST_PATH, { replace: true }),
    /** Zurück zur Liste, an die alte Stelle, wenn sie im Verlauf davor liegt. */
    toOther: () => {
      if (cameFromList(state)) void navigate(-1);
      else void navigate(RECORD_PATH, { replace: true });
    },
  };
}

/** Hinweis zum letzten Code, sonst zur Adresse. */
function warningOf(view: RecordView, qr: ReturnType<typeof useQrToken>, toList: () => void) {
  const urlWarning = view.kind === 'list' ? view.warning : null;
  const close = () => {
    qr.dismiss();
    if (urlWarning !== null) toList();
  };
  return { text: qr.warning ?? urlWarning, close };
}

/** Zustand der Seite und was die Knöpfe auslösen. */
function useRecordPage(box: RefObject<HTMLElement | null>) {
  const { data, items, flow, view, month } = useRecordView();
  const code = { ended: (target: number | null) => afterSave.onCodeEnded(target) };
  const go = useRecordNavigation(view, code.ended);
  const qr = useQrToken({ onResolved: go.toResolved, onFailed: () => code.ended(null) });
  const pending = qr.pending || go.leaving;
  const undoNotices = useUndoNotices(({ mpId }) => flow.reopen(mpId));
  const { expectFocus } = useArrival(pending ? 'code' : viewKeyOf(view), box);

  /** Handlung im Rundgang: Der Hinweis zum letzten Code gilt dem Nächsten nicht mehr. */
  function walk(step: () => void) {
    qr.dismiss();
    expectFocus();
    step();
  }
  // Nach `useArrival`: Der Fokus gilt der nächsten Ansicht, nicht dem freien Formular.
  const afterSave = useMoveOnAfterSave({
    view,
    round: flow.round,
    pending,
    moveOn: ({ mpId, keepNotice }) => {
      if (keepNotice) flow.moveOn(mpId);
      else walk(() => flow.moveOn(mpId));
    },
  });
  function handleSaved(group: SavedGroup, message: string) {
    undoNotices.onSaved(group, message);
    // Eine Lieferung ist keine Ablesung: Die Messstelle bleibt offen.
    const isReading = group.readingIds.length + group.itemIds.length > 0;
    if (isReading && flow.round) afterSave.onSaved(group.mpId);
  }
  function cancelScan() {
    expectFocus();
    qr.cancel();
  }
  function handleScanned(scanned: ScannedQr) {
    qr.dismiss();
    go.toScanned(scanned);
  }
  const shown = warningOf(view, qr, go.toList);
  // Erst mit der neuen Adresse, zusammen mit dem freien Formular.
  const warning = { ...shown, text: pending ? null : shown.text };
  const handlers = { walk, handleSaved, handleScanned, cancelScan };
  return { data, items, flow, view, month, go, qr, pending, undoNotices, warning, ...handlers };
}

type Page = ReturnType<typeof useRecordPage>;

export function RecordPage() {
  const box = useRef<HTMLDivElement>(null);
  const page = useRecordPage(box);
  const { data, view, go, qr, pending, warning } = page;
  const [scannerOpen, setScannerOpen] = useState(false);
  const openScanner = () => setScannerOpen(true);
  const closeScanner = useCallback(() => setScannerOpen(false), []);
  // Hier, damit die Suche nach „Zurück“ noch dasteht.
  const [query, setQuery] = useState('');
  const recordable = data.points?.filter(isMeasuringPointReadable) ?? [];
  const inList = view.kind === 'list';

  return (
    <PageContainer>
      <div ref={box} className="space-y-5">
        <ScanTitle onScan={inList ? null : openScanner} />
        <StaleDataHint servedAt={data.servedAt} fromCache={data.fromCache} />
        <ParamWarning
          text={warning.text}
          onClose={warning.close}
          onList={inList ? null : go.toList}
        />
        {inList ? (
          <ListView {...{ page, recordable, query }} onQuery={setQuery} onScan={openScanner} />
        ) : (
          <>
            {pending ? <ReadingCode onCancel={page.cancelScan} /> : null}
            {/* Versteckt statt ausgehängt, sonst gingen die Fotos verloren. */}
            <div hidden={pending && view.kind === 'form'} className="space-y-5">
              <RoundView page={page} />
            </div>
          </>
        )}
      </div>
      <Arrival view={view} round={page.flow.round} readingCode={pending} />
      {/* Immer an derselben Stelle: Die Meldung übersteht jeden Wechsel der Ansicht. */}
      <UndoNotices {...page.undoNotices} />
      <RecordSheets
        scannerOpen={scannerOpen}
        onScanned={page.handleScanned}
        onCloseScanner={closeScanner}
        assignToken={data.points ? qr.assignToken : null}
        recordable={recordable}
        onAssigned={go.toAssigned}
        onCloseAssign={qr.closeAssign}
      />
    </PageContainer>
  );
}

interface ListViewProps {
  page: Page;
  recordable: MeasuringPointRead[];
  query: string;
  onQuery: (query: string) => void;
  onScan: () => void;
}

function ListView({ page, recordable, query, onQuery, onScan }: ListViewProps) {
  const { flow, items, walk, qr } = page;
  if (recordable.length === 0) return <NothingToRecord />;
  return (
    <>
      <ResumeRow round={flow.round} onResume={() => walk(() => flow.moveOn(null))} />
      <RecordPicker
        points={recordable}
        items={items ?? pointsAsItems(recordable)}
        query={query}
        onQuery={onQuery}
        onScan={onScan}
        onPick={qr.dismiss}
      />
    </>
  );
}

/** Formular einer Messstelle, Abschluss oder Platzhalter. */
function RoundView({ page }: { page: Page }) {
  const { data, flow, view, month, go, walk, handleSaved } = page;
  if (view.kind === 'summary') {
    return (
      <RoundSummary
        round={view.round}
        onContinue={() => walk(() => flow.moveOn(null))}
        onRetry={() => walk(flow.retry)}
        onEnd={flow.end}
      />
    );
  }
  if (view.kind !== 'form') return <Loading error={data.error} />;
  const { id } = view.mp;
  return (
    <>
      {flow.round ? (
        <RoundBar
          round={flow.round}
          mpId={id}
          onSkip={() => walk(() => flow.skip(id))}
          onEnd={flow.end}
        />
      ) : (
        <OtherPoint onClick={go.toOther} />
      )}
      <RecordPanelView
        mpId={id}
        data={data}
        suggestedMonth={month}
        saveLabel={flow.round ? 'Speichern und weiter' : 'Speichern'}
        onSaved={handleSaved}
      />
    </>
  );
}
