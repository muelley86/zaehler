/**
 * Gewählte Messstelle für die Spalte rechts. Sie steht als `?mp=` in der Adresse;
 * fehlt sie dort, gilt die erste fällige, sonst die erste sichtbare. Diese Vorwahl
 * bleibt dann stehen: Wechselte sie beim Aktualisieren, landete ein halb getippter
 * Stand beim falschen Zähler.
 */

import { useEffect, useRef, useState, type RefObject } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { useAuth } from '@/features/auth/auth-context';
import type { DashboardFilters } from '@/features/dashboard/dashboardSelectors';
import { hasUnsaved } from '@/features/recording/formStore';
import { columnPath, parseMonth, parseMpId } from '@/features/recording/recordAddress';
import { useLatestRef } from '@/lib/useLatestRef';

import { groupByLocation, type OverviewItem } from './monthTable';

interface SelectionSource {
  enabled: boolean;
  /** Alle Messstellen, ohne Filter. */
  all: OverviewItem[];
  /** Was die Tabelle zeigt. */
  visible: OverviewItem[];
  /** Davon die fälligen, in der Reihenfolge des Rundgangs. */
  due: OverviewItem[];
  filters: DashboardFilters;
  dueOnly: boolean;
  /** Die Spalte. */
  box: RefObject<HTMLElement | null>;
}

export interface ColumnSelection {
  item: OverviewItem | null;
  month: string | null;
  /** Die Filter blenden die gewählte Messstelle aus. */
  isHidden: boolean;
  /** `?mp=` nennt keine Messstelle der Übersicht. */
  unknownMp: string | null;
  select: (mpId: number) => void;
}

/** Oberste Zeile der Tabelle. */
const firstRow = (items: OverviewItem[]): OverviewItem | undefined =>
  groupByLocation(items)[0]?.items[0];

/** Auch Eingaben, die nicht im Formularspeicher stehen: Lieferung und Notiz zur Messstelle. */
const hasOpenInput = (box: HTMLElement | null): boolean =>
  [...(box?.querySelectorAll<HTMLInputElement>('input, textarea') ?? [])].some(
    ({ value }) => value !== '',
  );

export function useColumnSelection(source: SelectionSource): ColumnSelection {
  const { enabled, all, visible, due, filters, dueOnly, box } = source;
  const userId = useAuth().me?.id ?? null;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const raw = params.get('mp');
  const byId = (id: number | null) => all.find((item) => item.id === id) ?? null;

  const [preset, setPreset] = useState<number | null>(null);
  const addressed = byId(parseMpId(raw));
  const first = enabled ? (due[0] ?? firstRow(visible) ?? null) : null;
  const fallback = addressed ? null : (byId(preset) ?? first);
  if ((fallback?.id ?? null) !== preset) setPreset(fallback?.id ?? null);

  const item = addressed ?? fallback;
  const isHidden = item !== null && !visible.some(({ id }) => id === item.id);
  const select = (mpId: number) => void navigate(columnPath(mpId), { replace: true });

  const leaveHidden = useLatestRef(() => {
    const target = firstRow(visible);
    if (!enabled || !isHidden || !target || params.has('token')) return;
    if (hasUnsaved({ userId, mpId: item.id }) || hasOpenInput(box.current)) return;
    select(target.id);
  });
  // Nur wenn der Benutzer filtert: Ein Link oder ein Scan darf Ausgeblendetes öffnen.
  const before = useRef({ filters, dueOnly });
  useEffect(() => {
    if (before.current.filters === filters && before.current.dueOnly === dueOnly) return;
    before.current = { filters, dueOnly };
    leaveHidden.current();
  }, [filters, dueOnly, leaveHidden]);

  return {
    item,
    month: addressed ? parseMonth(params.get('monat')) : null,
    isHidden,
    unknownMp: raw !== null && !addressed ? raw : null,
    select,
  };
}
