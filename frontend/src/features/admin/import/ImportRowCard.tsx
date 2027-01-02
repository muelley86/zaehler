import { memo, useState } from 'react';

import { Card, Select, cx } from '@/components/ui';
import { formatDateTickDe, formatDe } from '@/lib/format';
import type { ImportPreviewResponse, MeasuringPointRead } from '@/lib/types';

import { activeRegisters } from './activeRegisters';

type PreviewRow = ImportPreviewResponse['rows'][number];
type PreviewCell = PreviewRow['cells'][number];

/** Darüber klappt die Werteliste ein: fünf Jahre Monatswerte füllen sonst je Zeile den Bildschirm. */
const MAX_OPEN_VALUES = 12;

interface ImportRowCardProps {
  row: PreviewRow;
  mps: MeasuringPointRead[];
  mpId: number | null;
  registerId: number | null;
  onMpChange: (rowIndex: number, mpId: number | null) => void;
  onRegisterChange: (rowIndex: number, registerId: number | null) => void;
}

/** Eine Zeile der Import-Vorschau. `memo`: eine Auswahl zeichnet nur ihre eigene Zeile neu. */
export const ImportRowCard = memo(function ImportRowCard({
  row,
  mps,
  mpId,
  registerId,
  onMpChange,
  onRegisterChange,
}: ImportRowCardProps) {
  const mp = mpId != null ? mps.find((m) => m.id === mpId) : undefined;
  const regs = mp ? activeRegisters(mp) : [];
  const valueCount = row.cells.filter((c) => c.value != null).length;
  const errorCount = row.cells.filter((c) => c.error != null).length;
  const mapped = registerId != null && valueCount > 0;

  return (
    <Card className={cx('p-3', !mapped && 'opacity-60')}>
      <div className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end">
        <div className="min-w-0">
          <div className="text-caption-bold text-tertiary">Aus Datei</div>
          <div className="truncate text-body text-label">{row.raw_name}</div>
        </div>
        <Select
          label="Messstelle"
          value={mpId ?? ''}
          onChange={(e) => onMpChange(row.index, e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">— nicht importieren —</option>
          {mps.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
        <Select
          label="Register"
          value={registerId ?? ''}
          disabled={regs.length === 0}
          onChange={(e) =>
            onRegisterChange(row.index, e.target.value ? Number(e.target.value) : null)
          }
        >
          <option value="">{regs.length ? '— wählen —' : '—'}</option>
          {regs.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label} ({r.obis_code}, {r.unit})
            </option>
          ))}
        </Select>
        <div className="text-caption text-tertiary md:pb-3">
          {valueCount} Werte
          {errorCount > 0 ? <span className="text-danger"> · {errorCount} ungültig</span> : null}
        </div>
      </div>
      <CellList cells={row.cells} />
    </Card>
  );
});

function CellList({ cells }: { cells: PreviewCell[] }) {
  const [open, setOpen] = useState(cells.length <= MAX_OPEN_VALUES);
  const shown = open ? cells : cells.filter((c) => c.error != null);
  return (
    <>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption text-secondary tabular-nums">
        {shown.map((c, i) => (
          <li key={i} className={cx(c.error != null && 'text-danger')}>
            {`${formatDateTickDe(c.reading_date)}: ${c.value != null ? formatDe(c.value, { maximumFractionDigits: 10 }) : (c.error ?? c.raw)}`}
          </li>
        ))}
      </ul>
      {open ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-11 text-caption font-semibold text-primary-deep md:min-h-0"
        >
          Alle {cells.length} Werte anzeigen
        </button>
      )}
    </>
  );
}
