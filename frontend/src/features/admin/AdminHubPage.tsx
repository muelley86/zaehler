/**
 * `/admin`: alle Bereiche der Verwaltung in Gruppen, wo sinnvoll mit Anzahl. Fällt ein
 * Endpunkt aus, fehlt nur dessen Anzahl.
 */

import { useEffect, useState } from 'react';

import { LargeTitle, Row, RowGroup, Section } from '@/components/ui';
import { api } from '@/lib/api';
import type {
  LocationRead,
  MainLocationRead,
  MeasuringPointRead,
  MieterRead,
  OwnerRead,
  QrTokenRead,
  SupplierRead,
  UserRead,
} from '@/lib/types';

import { useAuth } from '@/features/auth/auth-context';

import { groupsFor } from './adminNav';

interface Counts {
  '/admin/messstellen'?: number;
  '/admin/standorte'?: number;
  '/admin/hauptstandorte'?: number;
  '/admin/eigentuemer'?: number;
  '/admin/lieferanten'?: number;
  '/admin/mieter'?: number;
  '/admin/benutzer'?: number;
  '/admin/qr-codes'?: number;
}

export function AdminHubPage() {
  const { me } = useAuth();
  const [counts, setCounts] = useState<Counts>({});

  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([
      api.get<UserRead[]>('/users'),
      api.get<MeasuringPointRead[]>('/measuring-points'),
      api.get<LocationRead[]>('/locations'),
      api.get<MainLocationRead[]>('/main-locations'),
      api.get<OwnerRead[]>('/owners'),
      api.get<SupplierRead[]>('/suppliers'),
      api.get<MieterRead[]>('/mieters'),
      api.get<QrTokenRead[]>('/qr-tokens'),
    ]).then(([users, mps, locs, mains, owners, suppliers, mieters, tokens]) => {
      if (cancelled) return;
      const next: Counts = {};
      if (users.status === 'fulfilled') next['/admin/benutzer'] = users.value.length;
      if (mps.status === 'fulfilled') next['/admin/messstellen'] = mps.value.length;
      if (locs.status === 'fulfilled') next['/admin/standorte'] = locs.value.length;
      if (mains.status === 'fulfilled') next['/admin/hauptstandorte'] = mains.value.length;
      if (owners.status === 'fulfilled') next['/admin/eigentuemer'] = owners.value.length;
      if (suppliers.status === 'fulfilled') next['/admin/lieferanten'] = suppliers.value.length;
      if (mieters.status === 'fulfilled') next['/admin/mieter'] = mieters.value.length;
      if (tokens.status === 'fulfilled') next['/admin/qr-codes'] = tokens.value.length;
      setCounts(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <LargeTitle title="Verwaltung" />
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        {groupsFor(me).map(({ label, items }) => (
          <Section key={label} header={<h2>{label}</h2>}>
            <RowGroup>
              {items.map((section) => (
                <Row
                  key={section.to}
                  to={section.to}
                  icon={section.icon}
                  label={section.label}
                  sublabel={section.description}
                  value={counts[section.to as keyof Counts]}
                />
              ))}
            </RowGroup>
          </Section>
        ))}
      </div>
    </>
  );
}
