/** Register, mit denen eine neue Heizung je Energieträger startet. */

import type { HeatingSource, HeatingUnit } from '@/lib/types';

export interface RegisterDraft {
  label: string;
  unit: HeatingUnit;
  accepts_deliveries: boolean;
  initial_value: string;
  max_value: string;
}

export const HEATING_PRESETS: Record<HeatingSource, RegisterDraft[]> = {
  oil: [
    {
      label: 'Betriebsstunden',
      unit: 'h',
      accepts_deliveries: false,
      initial_value: '0',
      max_value: '',
    },
    {
      label: 'Tankstand',
      unit: 'L',
      accepts_deliveries: true,
      initial_value: '',
      max_value: '',
    },
  ],
  gas: [
    {
      label: 'Verbrauch',
      unit: 'm³',
      accepts_deliveries: false,
      initial_value: '0',
      max_value: '',
    },
  ],
  wood_chips: [
    {
      label: 'Betriebsstunden',
      unit: 'h',
      accepts_deliveries: false,
      initial_value: '0',
      max_value: '',
    },
    {
      label: 'Vorrat',
      unit: 'SRM',
      accepts_deliveries: true,
      initial_value: '',
      max_value: '',
    },
  ],
  wood: [
    {
      label: 'Vorrat',
      unit: 'SRM',
      accepts_deliveries: true,
      initial_value: '',
      max_value: '',
    },
  ],
  district_heat: [
    {
      label: 'Wärmemengenzähler',
      unit: 'kWh',
      accepts_deliveries: false,
      initial_value: '0',
      max_value: '',
    },
  ],
};
