/**
 * Erfassungen: am Handy eine Liste nach Tagen, ab 768 px eine Tabelle. Einzelheiten
 * stehen im Dialog, ab 1200 px in der Spalte rechts. Nur eine Darstellung ist eingehängt.
 */

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Download, ListChecks, X } from 'lucide-react';
import { NavigationType, useLocation, useNavigationType, useSearchParams } from 'react-router';

import { StaleDataHint } from '@/components/StaleDataHint';
import { Button, EmptyState, LargeTitle, ListSkeleton, askConfirm, cx } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { MeasuringPointNotes } from '@/features/measuring-point-notes/MeasuringPointNotes';
import { PendingEntriesSection } from '@/features/offline/PendingEntriesSection';
import { errorMessage } from '@/lib/api';
import { downloadCsvFile } from '@/lib/csv';
import { formatDe, todayIso } from '@/lib/format';
import { canRecord } from '@/lib/permissions';
import type { MeasuringPointRead } from '@/lib/types';
import { useIsDesktop, useIsWide } from '@/lib/useMediaQuery';

import { entriesToCsv } from './entriesCsv';
import { EntryColumn } from './EntryColumn';
import {
  buildRegisterIndex,
  entriesToItems,
  itemEditable,
  type EntryItem,
  type RegisterIndex,
} from './entryItems';
import { EntryList } from './EntryList';
import { EntrySheet } from './EntrySheet';
import { EntryTable } from './EntryTable';
import { ReadingsFilterBar } from './ReadingsFilterBar';
import { readReadingsListSnapshot, type ReadingsListSnapshot } from './readingsListCache';
import { SelectionBar } from './SelectionBar';
import { PAGE_SIZE, useEntries, usePoints, type Entries } from './useEntries';
import { useReadingsFilters, type ReadingsFilters } from './useReadingsFilters';

/** Ab so vielen Treffern fragt „Alle anzeigen“ nach: Laden und Zeichnen kann haken. */
const ALL_CONFIRM_THRESHOLD = 500;
const NO_ITEMS: EntryItem[] = [];
const NO_KEYS: ReadonlySet<string> = new Set();

/** Nach „Zurück“ weiter mit dem letzten Stand. Ein Link mit Filtern geht vor. */
function useRestoredSnapshot(): ReadingsListSnapshot | null {
  const navigationType = useNavigationType();
  const { key } = useLocation();
  const [searchParams] = useSearchParams();
  const [restored] = useState(() =>
    navigationType === NavigationType.Pop && !searchParams.has('mp') && !searchParams.has('obis')
      ? readReadingsListSnapshot(key)
      : null,
  );
  return restored;
}

export function ReadingsListPage() {
  const restored = useRestoredSnapshot();
  const filters = useReadingsFilters(restored);
  const { points, error, reload } = usePoints(restored);
  const entries = useEntries({
    restored,
    buildQuery: filters.buildQuery,
    filters: filters.values,
    points,
  });
  const retry = () => {
    reload();
    entries.refresh();
  };
  return (
    <div className="min-h-full bg-bg">
      <div className="space-y-4 p-4 pb-12 md:space-y-5 md:p-7">
        {points ? (
          <Loaded {...{ points, filters, entries }} onRetry={retry} />
        ) : (
          <>
            <LargeTitle title="Erfassungen" sticky={false} className="-mx-1" />
            {error ? <LoadError message={error} onRetry={retry} /> : <ListSkeleton />}
          </>
        )}
      </div>
    </div>
  );
}

interface LoadedProps {
  points: MeasuringPointRead[];
  filters: ReadingsFilters;
  entries: Entries;
  onRetry: () => void;
}

/** Mehrfachauswahl; andere Filter heben sie auf, sonst löschte man Unsichtbares mit. */
function useSelection(filters: ReadingsFilters, selectable: ReadonlySet<string>) {
  const [active, setActive] = useState(false);
  const [marked, setSelected] = useState<ReadonlySet<string>>(NO_KEYS);
  const [selectedFor, setSelectedFor] = useState(() => filters.buildQuery);
  if (selectedFor !== filters.buildQuery) {
    setSelectedFor(() => filters.buildQuery);
    setSelected(NO_KEYS);
  }
  const toggle = useCallback((key: string) => {
    setSelected((prev) =>
      prev.has(key) ? new Set([...prev].filter((other) => other !== key)) : new Set([...prev, key]),
    );
  }, []);
  // Was inzwischen nicht mehr in der Liste steht, zählt nicht und wird nicht gelöscht.
  const selected = useMemo(
    () => new Set([...marked].filter((key) => selectable.has(key))),
    [marked, selectable],
  );
  const stop = () => {
    setActive(false);
    setSelected(NO_KEYS);
  };
  return { active, selected, setSelected, toggle, start: () => setActive(true), stop };
}

/** Der geöffnete Eintrag. Verschwindet er aus der Liste, schließen sich seine Details. */
function useOpenEntry(items: readonly EntryItem[]) {
  const [key, setKey] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const item = items.find((other) => other.key === key) ?? null;
  const close = () => {
    setKey(null);
    setEditing(false);
  };
  if (key !== null && item === null) close();
  return { item, editing, open: setKey, setEditing, close };
}

function Loaded({ points, filters, entries, onRetry }: LoadedProps) {
  const { me } = useAuth();
  const isDesktop = useIsDesktop();
  const isWide = useIsWide();
  const isRecorder = canRecord(me);
  const registers = useMemo(() => buildRegisterIndex(points), [points]);
  const items = useMemo(
    () => (entries.hidden ? NO_ITEMS : entriesToItems(entries.entries, registers)),
    [entries.hidden, entries.entries, registers],
  );
  const selectable = useMemo(
    () => new Set(items.filter((item) => itemEditable(item, me)).map((item) => item.key)),
    [items, me],
  );
  const selection = useSelection(filters, selectable);
  const entry = useOpenEntry(items);
  const columnItem = isWide && !selection.active ? (entry.item ?? items[0] ?? null) : null;
  const singleMpId = filters.values.mp.size === 1 ? [...filters.values.mp][0] : undefined;
  const Rows = isDesktop ? EntryTable : EntryList;

  /** In der Spalte bleibt der Eintrag nach dem Formular stehen, am Handy schließt alles. */
  const closeForm = () => (isWide ? entry.setEditing(false) : entry.close());

  function handleSaved() {
    closeForm();
    entries.refresh();
  }

  function handleDeleted() {
    entry.close();
    entries.refresh();
  }

  const actions = (
    <ListActions {...{ entries, registers, selection, isRecorder }} isEmpty={items.length === 0} />
  );
  return (
    <>
      <LargeTitle
        title="Erfassungen"
        sticky={false}
        className="-mx-1"
        trailing={isDesktop ? actions : undefined}
      />
      <StaleDataHint servedAt={entries.servedAt} fromCache={entries.fromCache} />
      {/* Leser haben weder Erfassung noch Detailseite, hier sehen sie die Notizen. */}
      {singleMpId !== undefined && !isRecorder ? (
        <MeasuringPointNotes mpId={singleMpId} variant="compact" />
      ) : null}
      {/* Offline erfasst und noch nicht übertragen: fehlt in der Liste vom Server. */}
      <PendingEntriesSection />
      <ReadingsFilterBar filters={filters} points={points} registers={registers} />
      {isDesktop ? null : actions}
      {selection.active ? (
        <SelectionBar
          selected={selection.selected}
          selectable={selectable}
          onSelect={selection.setSelected}
          onDeleted={() => {
            selection.stop();
            entries.refresh();
          }}
        />
      ) : null}
      {entries.error ? <LoadError message={entries.error} onRetry={onRetry} /> : null}
      <ListState entries={entries} isEmpty={items.length === 0}>
        <div
          className={cx(columnItem && 'grid grid-cols-[minmax(0,1fr)_22.5rem] items-start gap-6')}
        >
          <div className="min-w-0 space-y-5">
            <Rows
              items={items}
              openKey={columnItem?.key ?? null}
              onOpen={entry.open}
              selection={
                selection.active
                  ? { selected: selection.selected, selectable, onToggle: selection.toggle }
                  : null
              }
            />
            <MoreEntries entries={entries} />
          </div>
          {columnItem ? (
            <EntryColumn
              item={columnItem}
              me={me}
              onEdit={() => {
                entry.open(columnItem.key);
                entry.setEditing(true);
              }}
              onDeleted={handleDeleted}
            />
          ) : null}
        </div>
      </ListState>
      <EntrySheet
        item={entry.editing || !isWide ? entry.item : null}
        editing={entry.editing}
        me={me}
        onEdit={() => entry.setEditing(true)}
        onCancelEdit={() => entry.setEditing(false)}
        onClose={closeForm}
        onSaved={handleSaved}
        onDeleted={handleDeleted}
        onPartlySaved={entries.refresh}
      />
    </>
  );
}

interface ListActionsProps {
  entries: Entries;
  registers: RegisterIndex;
  selection: ReturnType<typeof useSelection>;
  isRecorder: boolean;
  isEmpty: boolean;
}

function ListActions(props: ListActionsProps) {
  const { entries, registers, selection, isRecorder, isEmpty } = props;
  const [csvError, setCsvError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  /** Die ganze gefilterte Menge, nicht nur die geladene Seite. */
  async function exportCsv() {
    setExporting(true);
    setCsvError(null);
    try {
      const page = await entries.fetchAll();
      const csv = entriesToCsv(entriesToItems(page.items, registers));
      downloadCsvFile(`erfassungen_${todayIso()}.csv`, csv);
    } catch (err) {
      setCsvError(errorMessage(err, 'CSV konnte nicht erstellt werden.'));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-end gap-2">
        {isRecorder ? (
          <Button
            variant={selection.active ? 'tinted' : 'plain'}
            size="sm"
            leftIcon={
              selection.active ? <X size={14} aria-hidden /> : <ListChecks size={14} aria-hidden />
            }
            onClick={selection.active ? selection.stop : selection.start}
            disabled={!selection.active && isEmpty}
          >
            {selection.active ? 'Auswahl beenden' : 'Auswählen'}
          </Button>
        ) : null}
        <Button
          size="sm"
          leftIcon={<Download size={14} aria-hidden />}
          onClick={() => void exportCsv()}
          disabled={entries.total === 0 || exporting}
        >
          CSV ({entries.total})
        </Button>
      </div>
      {csvError ? (
        <p role="alert" className="text-right text-body-sm text-danger">
          {csvError}
        </p>
      ) : null}
    </div>
  );
}

/** Solange es keine Zeilen gibt, steht hier, warum. */
function ListState({
  entries,
  isEmpty,
  children,
}: {
  entries: Entries;
  isEmpty: boolean;
  children: ReactNode;
}) {
  if (entries.hidden) return null;
  if (entries.loading) return <ListSkeleton />;
  if (isEmpty) {
    return (
      <EmptyState
        title="Keine Treffer."
        description="Im gewählten Zeitraum gibt es dazu keine Erfassungen."
      />
    );
  }
  return children;
}

function MoreEntries({ entries }: { entries: Entries }) {
  const { total, nextCursor, moreBlocked, moreError, loadMore, loadAll } = entries;
  if (!nextCursor) return null;

  async function showAll() {
    const confirmed =
      total <= ALL_CONFIRM_THRESHOLD ||
      (await askConfirm({
        title: `Alle ${formatDe(total)} Einträge anzeigen?`,
        text: 'Das Laden kann einen Moment dauern.',
        confirmLabel: 'Alle anzeigen',
      }));
    if (confirmed) await loadAll();
  }

  return (
    <div className="flex flex-col items-center gap-2 pt-1">
      <p className="text-caption text-tertiary">
        {entries.entries.length} von {total} angezeigt
      </p>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => void loadMore()} disabled={moreBlocked}>
          Weitere {PAGE_SIZE} anzeigen
        </Button>
        <Button size="sm" onClick={() => void showAll()} disabled={moreBlocked}>
          Alle anzeigen ({total})
        </Button>
      </div>
      {moreError ? (
        <p role="alert" className="text-body-sm text-danger">
          {moreError}
        </p>
      ) : null}
    </div>
  );
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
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
