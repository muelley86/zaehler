import { Clock } from 'lucide-react';

import { Button, Pill, TextField } from '@/components/ui';
import { nowForInput } from '@/lib/format';

import { DisclosureRow } from './DisclosureRow';
import {
  isCompletedMonth,
  lastCompletedMonth,
  readingInput,
  readingTimeLabel,
} from './readingTime';
import type { ReadingTime } from './recordDraft';

interface ReadingTimeFieldProps {
  time: ReadingTime;
  /** 'YYYY-MM' aus der angetippten Lücke; nie automatisch übernommen. */
  suggestedMonth: string | null;
  onChange: (time: ReadingTime) => void;
}

/** Zeitpunkt der Ablesung. Vorgabe ist „Jetzt“, also der Augenblick des Speicherns. */
export function ReadingTimeField({ time, suggestedMonth, onChange }: ReadingTimeFieldProps) {
  return (
    <div>
      <DisclosureRow
        icon={<Clock size={18} />}
        label="Zeitpunkt"
        value={readingTimeLabel(time)}
        highlighted={time.kind !== 'now'}
      >
        <TimeChoice time={time} onChange={onChange} />
      </DisclosureRow>
      <TimeShortcuts time={time} suggestedMonth={suggestedMonth} onChange={onChange} />
    </div>
  );
}

/** Ohne Aufklappen: Monatsende der Lücke und der Weg zurück zu „Jetzt“. */
function TimeShortcuts({ time, suggestedMonth, onChange }: ReadingTimeFieldProps) {
  const chosen = time.kind === 'monthEnd' ? time.month : null;
  const offered =
    suggestedMonth !== null && suggestedMonth !== chosen && isCompletedMonth(suggestedMonth)
      ? suggestedMonth
      : null;
  if (time.kind === 'now' && offered === null) return null;
  return (
    <div className="flex flex-wrap gap-2 px-2 py-2">
      {offered !== null ? (
        <Button size="sm" onClick={() => onChange({ kind: 'monthEnd', month: offered })}>
          Stand vom {shortMonthEnd(offered)}
        </Button>
      ) : null}
      {time.kind !== 'now' ? (
        <Button size="sm" onClick={() => onChange({ kind: 'now' })}>
          Jetzt verwenden
        </Button>
      ) : null}
    </div>
  );
}

/** '2026-12' → '31.12.' */
function shortMonthEnd(month: string): string {
  const input = readingInput({ kind: 'monthEnd', month });
  return `${input.slice(8, 10)}.${input.slice(5, 7)}.`;
}

function TimeChoice({ time, onChange }: Omit<ReadingTimeFieldProps, 'suggestedMonth'>) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        <Pill active={time.kind === 'now'} onClick={() => onChange({ kind: 'now' })}>
          Jetzt
        </Pill>
        <Pill
          active={time.kind === 'at'}
          onClick={() => onChange({ kind: 'at', input: nowForInput() })}
        >
          Datum und Uhrzeit
        </Pill>
        <Pill
          active={time.kind === 'monthEnd'}
          onClick={() => onChange({ kind: 'monthEnd', month: lastCompletedMonth() })}
        >
          Monatsende
        </Pill>
      </div>
      {time.kind === 'at' ? (
        <TextField
          label="Ablesedatum"
          type="datetime-local"
          value={time.input}
          onChange={(e) => onChange({ kind: 'at', input: e.target.value })}
          required
        />
      ) : null}
      {time.kind === 'monthEnd' ? (
        <TextField
          label="Abrechnungsmonat"
          type="month"
          value={time.month}
          max={lastCompletedMonth()}
          onChange={(e) => onChange({ kind: 'monthEnd', month: e.target.value })}
          hint="Im Zähler gespeicherter Monatsend-Stand — wird dem Monatsende zugeordnet."
          required
        />
      ) : null}
    </div>
  );
}
