/** Register einer neuen Heizung: Vorgaben je Energieträger und die Liste zum Anpassen. */

import { Plus, Trash2 } from 'lucide-react';

import { Button, Select, Switch, TextField } from '@/components/ui';
import { HEATING_UNITS, type HeatingUnit } from '@/lib/types';

import type { RegisterDraft } from './registerPresets';

export function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-pill border-hairline border-border bg-fill px-3.5 py-2.5">
      <span className="text-body text-label">{label}</span>
      <Switch checked={checked} onChange={onChange} ariaLabel={label} />
    </div>
  );
}

export function RegisterDraftList({
  registers,
  onChange,
  allowDeliveries = true,
}: {
  registers: RegisterDraft[];
  onChange: (rs: RegisterDraft[]) => void;
  allowDeliveries?: boolean;
}) {
  function update(idx: number, patch: Partial<RegisterDraft>) {
    onChange(registers.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }
  function remove(idx: number) {
    onChange(registers.filter((_, i) => i !== idx));
  }
  function add() {
    onChange([
      ...registers,
      {
        label: '',
        unit: 'kWh',
        accepts_deliveries: false,
        initial_value: '',
        max_value: '',
      },
    ]);
  }
  return (
    <div className="space-y-2">
      <div className="text-caption-bold text-tertiary">Register</div>
      {registers.map((r, idx) => (
        <div key={idx} className="space-y-2 rounded-card border-hairline border-border bg-fill p-3">
          <div className="flex items-start gap-2">
            <div className="flex-1 space-y-2">
              <TextField
                label="Label"
                value={r.label}
                onChange={(e) => update(idx, { label: e.target.value })}
                required
              />
              <Select
                label="Einheit"
                value={r.unit}
                onChange={(e) => update(idx, { unit: e.target.value as HeatingUnit })}
              >
                {HEATING_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Select>
              {allowDeliveries ? (
                <ToggleRow
                  label="Nachfüllbar (Lieferungen)"
                  checked={r.accepts_deliveries}
                  onChange={(v) => update(idx, { accepts_deliveries: v })}
                />
              ) : null}
              <TextField
                label="Anfangsstand (optional)"
                inputMode="decimal"
                value={r.initial_value}
                onChange={(e) => update(idx, { initial_value: e.target.value })}
                numeric
              />
            </div>
            <button
              type="button"
              onClick={() => remove(idx)}
              aria-label="Register entfernen"
              className="mt-1 flex h-10 w-10 items-center justify-center rounded-full text-danger transition-colors hover:bg-danger/10 md:h-7 md:w-7"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="bordered"
        size="sm"
        leftIcon={<Plus size={14} />}
        onClick={add}
      >
        Register hinzufügen
      </Button>
    </div>
  );
}
