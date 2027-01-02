/**
 * Einträge der Hauptnavigation je Rolle und die übergeordnete Seite für
 * „Zurück“. Quelle für Tab-Leiste (Handy) und Leiste links (ab 768 px).
 */

import {
  BarChart3,
  ClipboardList,
  Ellipsis,
  LayoutDashboard,
  Plus,
  Receipt,
  Settings,
  type LucideIcon,
} from 'lucide-react';

import { canRecord } from '@/lib/permissions';
import type { Me } from '@/lib/types';

export interface ShellNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Nur bei exakt dieser Adresse aktiv. */
  end?: true;
}

export const HOME_PATH = '/';
export const RECORD_PATH = '/erfassen';
export const MORE_PATH = '/mehr';
const BILLING_PATH = '/admin/abrechnungskreise';

const HOME: ShellNavItem = { to: HOME_PATH, label: 'Übersicht', icon: LayoutDashboard, end: true };
const READINGS: ShellNavItem = { to: '/erfassungen', label: 'Erfassungen', icon: ClipboardList };
const RECORD: ShellNavItem = { to: RECORD_PATH, label: 'Erfassen', icon: Plus };
const REPORTS: ShellNavItem = { to: '/auswertungen', label: 'Auswertungen', icon: BarChart3 };
const MORE: ShellNavItem = { to: MORE_PATH, label: 'Mehr', icon: Ellipsis };
const ADMIN: ShellNavItem = { to: '/admin', label: 'Verwaltung', icon: Settings };
const BILLING: ShellNavItem = { to: BILLING_PATH, label: 'Abrechnung', icon: Receipt };

const MAIN_PATHS = new Set([HOME, READINGS, RECORD, REPORTS, MORE].map((item) => item.to));

/** Reiter am Handy. */
export function tabItems(me: Me | null): ShellNavItem[] {
  return [HOME, READINGS, ...(canRecord(me) ? [RECORD] : []), REPORTS, MORE];
}

/**
 * Einträge der Leiste links. Admins erreichen die Abrechnung über die Verwaltung.
 * `wide`: Erfassen ist dann die Spalte der Übersicht.
 */
export function railItems(me: Me | null, wide: boolean): ShellNavItem[] {
  const extra = me?.role === 'admin' ? [ADMIN] : me?.can_billing ? [BILLING] : [];
  return [HOME, ...(canRecord(me) && !wide ? [RECORD] : []), READINGS, REPORTS, ...extra];
}

/**
 * Vom offenen Formular (`/erfassen?mp=…`) führt „Erfassen“ zu Rundgang oder Auswahl,
 * von der gewählten Messstelle (`/?mp=…`) „Übersicht“ zum Anfang. Das ersetzt den
 * Eintrag im Verlauf, damit „Zurück“ nicht durch alle Zähler geht.
 */
export const replaceForm = (to: string, pathname: string): { replace?: true } =>
  to === pathname && (to === RECORD_PATH || to === HOME_PATH) ? { replace: true } : {};

/** Seiten, deren Inhalt am Handy dem gemeinsamen Zeitraum folgt. Die Übersicht hat dort keine Monate. */
const RANGE_PATH = /^\/(erfassungen|auswertungen|admin\/messstellen\/[^/]+)$/;

export const usesDateRange = (pathname: string): boolean =>
  RANGE_PATH.test(withoutTrailingSlash(pathname));

/** Der Router behandelt `/admin/` wie `/admin`, hier muss es auch so sein. */
function withoutTrailingSlash(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

/** Übergeordnete Seite; `null` auf Hauptseiten, die kein „Zurück“ haben. */
export function parentPath(path: string, me: Me | null): string | null {
  const pathname = withoutTrailingSlash(path);
  if (MAIN_PATHS.has(pathname)) return null;
  const isAdmin = me?.role === 'admin';
  // Dieselben Ziele wie der Zurück-Link der Detailseite.
  if (pathname.startsWith('/verrechnung/')) return isAdmin ? '/admin/verrechnung' : REPORTS.to;
  if (!pathname.startsWith('/admin/')) return MORE_PATH;
  if (pathname === BILLING_PATH && !isAdmin) return MORE_PATH;
  // „laeufe“ ist keine eigene Seite, sondern nur ein Teil der Adresse.
  return pathname.replace(/\/laeufe\/[^/]+$|\/[^/]+$/, '');
}

/** Reiter, zu dem eine Seite gehört — Unterseiten über ihre übergeordneten Seiten. */
export function activeTab(pathname: string, me: Me | null): string {
  const parent = parentPath(pathname, me);
  return parent === null ? withoutTrailingSlash(pathname) : activeTab(parent, me);
}
