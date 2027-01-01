/** Test-Fixtures für das Stammdaten-Abbild. */

import type { MasterDataSnapshot } from '@/lib/offline/db';
import type { MeasuringPointRead } from '@/lib/types';

export function snapshotPoint(id: number, registerIds: number[]): MeasuringPointRead {
  return {
    id,
    name: `Messstelle ${id}`,
    type: 'electricity',
    location_id: 2,
    location_name: 'Keller',
    main_location_id: 1,
    main_location_name: 'Haus',
    is_bidirectional: false,
    has_dual_tariff: false,
    tank_capacity: null,
    transformer_factor: null,
    heating_source: null,
    contract_number: null,
    market_location: null,
    installation_location: null,
    current_owner_id: null,
    current_owner_name: null,
    current_supplier_id: null,
    current_supplier_name: null,
    current_mieter_id: null,
    current_mieter_name: null,
    kostenstelle: null,
    last_reading_at: '2026-10-01T10:00:00Z',
    physical_meters: [
      {
        id: id * 100,
        serial_number: `SN-${id}`,
        installed_at: '2020-01-01',
        removed_at: null,
        transformer_factor: null,
        registers: registerIds.map((registerId) => ({
          id: registerId,
          obis_code: `1.8.${registerId}`,
          label: 'Bezug',
          unit: 'kWh',
          is_active: true,
          max_value: '999999',
          accepts_deliveries: false,
        })),
      },
    ],
  };
}

export function snapshot(points: MeasuringPointRead[], userId = 1): MasterDataSnapshot {
  return { userId, fetchedAt: '2026-12-30T08:00:00Z', points, statesByMpId: {} };
}
