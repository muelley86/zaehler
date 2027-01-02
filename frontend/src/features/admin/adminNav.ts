/**
 * Alle Bereiche der Verwaltung, in Gruppen. Daraus entstehen das Untermenü ab 768 px
 * ({@link AdminLayout}) und die Liste auf `/admin` ({@link AdminHubPage}).
 *
 * Die Reihenfolge ist die Anzeige-Reihenfolge. Ein neuer Bereich braucht hier einen Eintrag,
 * eine Seite unter `features/admin/<slug>/` und eine Route in `App.tsx`.
 */

import type { ReactNode } from 'react';
import {
  Building2,
  Database,
  Gauge,
  Handshake,
  KeyRound,
  MapPin,
  QrCode,
  Receipt,
  ScrollText,
  Sigma,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { createElement } from 'react';

export type AdminGroup = 'Zähler und Standorte' | 'Personen und Verträge' | 'Abrechnung' | 'System';

export interface AdminNavItem {
  /** Absoluter Pfad, immer `/admin/...`. */
  to: string;
  label: string;
  icon: ReactNode;
  description: string;
  group: AdminGroup;
  /** Auch für Benutzer mit dem Merkmal `can_billing` sichtbar (sonst nur Admins). */
  billing?: true;
}

export const ADMIN_SECTIONS: AdminNavItem[] = [
  {
    to: '/admin/messstellen',
    label: 'Messstellen',
    icon: createElement(Gauge, { size: 18 }),
    description: 'Zähler, Register, Tarife',
    group: 'Zähler und Standorte',
  },
  {
    to: '/admin/standorte',
    label: 'Zählerstandorte',
    icon: createElement(MapPin, { size: 18 }),
    description: 'Adressen und Geo-Punkte',
    group: 'Zähler und Standorte',
  },
  {
    to: '/admin/hauptstandorte',
    label: 'Hauptstandorte',
    icon: createElement(Building2, { size: 18 }),
    description: 'Fassen mehrere Zählerstandorte zusammen',
    group: 'Zähler und Standorte',
  },
  {
    to: '/admin/verrechnung',
    label: 'Verrechnete Messstellen',
    icon: createElement(Sigma, { size: 18 }),
    description: 'Virtuelle Messstellen aus +/− Komponenten',
    group: 'Zähler und Standorte',
  },
  {
    to: '/admin/eigentuemer',
    label: 'Eigentümer',
    icon: createElement(User, { size: 18 }),
    description: 'Stammdaten und zugeordnete Messstellen',
    group: 'Personen und Verträge',
  },
  {
    to: '/admin/mieter',
    label: 'Mieter',
    icon: createElement(KeyRound, { size: 18 }),
    description: 'Stammdaten und zugeordnete Messstellen',
    group: 'Personen und Verträge',
  },
  {
    to: '/admin/lieferanten',
    label: 'Lieferanten',
    icon: createElement(Handshake, { size: 18 }),
    description: 'Stammdaten und zugeordnete Messstellen',
    group: 'Personen und Verträge',
  },
  {
    to: '/admin/abrechnungskreise',
    label: 'Abrechnungskreise',
    icon: createElement(Receipt, { size: 18 }),
    description: 'Stromabrechnung: Kreise und abgerechnete Messstellen',
    group: 'Abrechnung',
    billing: true,
  },
  {
    to: '/admin/benutzer',
    label: 'Benutzer',
    icon: createElement(Users, { size: 18 }),
    description: 'Konten, Rollen, Zugriffe',
    group: 'System',
  },
  {
    to: '/admin/qr-codes',
    label: 'QR-Codes',
    icon: createElement(QrCode, { size: 18 }),
    description: 'Token-Vorrat und Druck',
    group: 'System',
  },
  {
    to: '/admin/import',
    label: 'Import',
    icon: createElement(Upload, { size: 18 }),
    description: 'Historische Zählerstände aus Excel/CSV',
    group: 'System',
  },
  {
    to: '/admin/audit',
    label: 'Änderungsprotokoll',
    icon: createElement(ScrollText, { size: 18 }),
    description: 'Wer wann was geändert hat',
    group: 'System',
  },
  {
    to: '/admin/system',
    label: 'Sicherung',
    icon: createElement(Database, { size: 18 }),
    description: 'Backup und Wiederherstellung',
    group: 'System',
  },
];

/**
 * Sichtbare Bereiche für den angemeldeten Benutzer: Admins sehen alles, Benutzer mit dem Merkmal
 * `can_billing` nur die Abrechnung.
 */
export function sectionsFor(me: { role: string; can_billing: boolean } | null): AdminNavItem[] {
  if (me?.role === 'admin') return ADMIN_SECTIONS;
  if (me?.can_billing) return ADMIN_SECTIONS.filter((s) => s.billing);
  return [];
}

/** Die sichtbaren Bereiche nach Gruppen; leere Gruppen fehlen. */
export function groupsFor(
  me: Parameters<typeof sectionsFor>[0],
): { label: AdminGroup; items: AdminNavItem[] }[] {
  const visible = sectionsFor(me);
  return [...new Set(visible.map((section) => section.group))].map((label) => ({
    label,
    items: visible.filter((section) => section.group === label),
  }));
}
