import { lazy, Suspense } from 'react';

import type { ScannedQr } from '@/features/scanner/parseScannedUrl';
import type { MeasuringPointRead } from '@/lib/types';

// Lazy-Load: der QR-Scanner zieht ``html5-qrcode`` nach (~70 KB) und wird
// nur beim ersten Tap auf "Scannen" tatsächlich geladen.
const QrScanSheet = lazy(() =>
  import('@/features/scanner/QrScanSheet').then((m) => ({ default: m.QrScanSheet })),
);
const TokenAssignSheet = lazy(() =>
  import('@/features/scanner/TokenAssignSheet').then((m) => ({ default: m.TokenAssignSheet })),
);

interface RecordSheetsProps {
  scannerOpen: boolean;
  onScanned: (scanned: ScannedQr) => void;
  /** Stabil, sonst fragt der Scanner bei jedem Render neu nach der Kamera. */
  onCloseScanner: () => void;
  assignToken: string | null;
  recordable: MeasuringPointRead[];
  onAssigned: (mpId: number) => void;
  onCloseAssign: () => void;
}

export function RecordSheets(props: RecordSheetsProps) {
  const { scannerOpen, assignToken, onAssigned, onCloseAssign } = props;
  const handleAssigned = (mpId: number) => {
    onAssigned(mpId);
    onCloseAssign();
  };
  return (
    <>
      <Suspense fallback={null}>
        {scannerOpen ? (
          <QrScanSheet open onClose={props.onCloseScanner} onScanned={props.onScanned} />
        ) : null}
      </Suspense>
      <Suspense fallback={null}>
        {assignToken !== null ? (
          <TokenAssignSheet
            token={assignToken}
            measuringPoints={props.recordable}
            onAssigned={handleAssigned}
            onClose={onCloseAssign}
          />
        ) : null}
      </Suspense>
    </>
  );
}
