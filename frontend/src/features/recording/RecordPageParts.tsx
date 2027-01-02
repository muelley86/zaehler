/** Kleine Bausteine der Seite „Erfassen“. */

import type { ReactNode } from 'react';
import { ChevronLeft, Gauge, QrCode } from 'lucide-react';

import { Button, EmptyState, LargeTitle, Skeleton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useIsDesktop } from '@/lib/useMediaQuery';

import type { RecordView } from './recordAddress';
import { countRound, nextOpen, roundPosition } from './round';
import type { Round } from './round';

export function PageContainer({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full bg-bg">
      <div className="p-4 md:p-7">{children}</div>
    </div>
  );
}

/** Titel mit Scanner. In der Liste steht der als eigener Knopf, hier dann `null`. */
export function ScanTitle({ onScan }: { onScan: (() => void) | null }) {
  const isDesktop = useIsDesktop();
  if (onScan === null) return <LargeTitle title="Erfassen" />;
  if (isDesktop) {
    const scan = (
      <Button variant="bordered" leftIcon={<QrCode size={20} aria-hidden />} onClick={onScan}>
        QR-Code scannen
      </Button>
    );
    return <LargeTitle title="Erfassen" trailing={scan} />;
  }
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
          <QrCode size={22} aria-hidden />
        </button>
      }
    />
  );
}

interface ParamWarningProps {
  text: string | null;
  onClose: () => void;
  /** `null`, wenn die Liste schon darunter steht. */
  onList: (() => void) | null;
}

export function ParamWarning({ text, onClose, onList }: ParamWarningProps) {
  if (text === null) return null;
  return (
    <div
      role="alert"
      data-testid="record-param-warning"
      className="space-y-2.5 rounded-card border-hairline border-warning/40 bg-warning/10 p-3 text-caption text-secondary"
    >
      <p>{text}</p>
      <div className="flex flex-wrap gap-2">
        {onList ? (
          <Button size="sm" variant="bordered" onClick={onList}>
            Zur Liste
          </Button>
        ) : null}
        <Button size="sm" variant="plain" onClick={onClose} aria-label="OK, Hinweis schließen">
          OK
        </Button>
      </div>
    </div>
  );
}

export function OtherPoint({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="plain"
      size="sm"
      className="-ml-2.5"
      leftIcon={<ChevronLeft size={18} aria-hidden />}
      onClick={onClick}
    >
      Andere Messstelle
    </Button>
  );
}

/** Über der Liste, solange nebenher ein Rundgang läuft. */
export function ResumeRow({ round, onResume }: { round: Round | null; onResume: () => void }) {
  if (round === null || nextOpen(round, null) === null) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <p className="text-body text-secondary">
        Der Rundgang läuft noch, {countRound(round).open} offen.
      </p>
      <Button onClick={onResume}>Rundgang fortsetzen</Button>
    </div>
  );
}

const READING_CODE = 'QR-Code wird gelesen …';

/** Steht anstelle des Formulars, bis der Code aufgelöst ist. */
export function ReadingCode({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <p className="text-body text-secondary">{READING_CODE}</p>
      <Button variant="bordered" onClick={onCancel}>
        Abbrechen
      </Button>
    </div>
  );
}

interface ArrivalProps {
  view: RecordView;
  round: Round | null;
  readingCode: boolean;
}

/** Sagt Vorleseprogrammen nach jedem Wechsel, wessen Stand jetzt gefragt ist. */
export function Arrival({ view, round, readingCode }: ArrivalProps) {
  let text = readingCode ? READING_CODE : '';
  if (!readingCode && view.kind === 'form') {
    const { id, name } = view.mp;
    text = round ? `${name}, ${roundPosition(round, id)}` : name;
  }
  return (
    <div role="status" aria-atomic="true" data-testid="record-arrival" className="sr-only">
      {text}
    </div>
  );
}

export function Loading({ error }: { error: string | null }) {
  if (error !== null) {
    return (
      <div
        role="alert"
        className="rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-caption text-danger"
      >
        {error}
      </div>
    );
  }
  return (
    <div role="status" aria-label="Wird geladen" className="space-y-4">
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  );
}

export function NothingToRecord() {
  const isAdmin = useAuth().me?.role === 'admin';
  return (
    <EmptyState
      icon={<Gauge size={32} />}
      title="Keine aktiven Register"
      description={
        isAdmin
          ? 'Lege zuerst eine Messstelle an.'
          : 'Für dich ist noch keine Messstelle freigegeben. Bitte wende dich an einen Admin.'
      }
    />
  );
}
