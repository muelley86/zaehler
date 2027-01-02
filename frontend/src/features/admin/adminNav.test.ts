/**
 * Sichtbarkeit der Admin-Bereiche: Admins sehen alles, Benutzer mit dem Merkmal „darf abrechnen"
 * nur die Abrechnung, alle anderen nichts.
 */
import { describe, expect, it } from 'vitest';

import { ADMIN_SECTIONS, groupsFor, sectionsFor } from './adminNav';

describe('sectionsFor', () => {
  it('zeigt Admins alle Bereiche', () => {
    expect(sectionsFor({ role: 'admin', can_billing: false })).toHaveLength(ADMIN_SECTIONS.length);
  });

  it('zeigt Benutzern mit Abrechnungsrecht nur die Abrechnung', () => {
    const sichtbar = sectionsFor({ role: 'recorder', can_billing: true });
    expect(sichtbar.map((s) => s.to)).toEqual(['/admin/abrechnungskreise']);
  });

  it('zeigt Erfassern ohne Merkmal nichts', () => {
    expect(sectionsFor({ role: 'recorder', can_billing: false })).toEqual([]);
    expect(sectionsFor(null)).toEqual([]);
  });

  it('beschreibt die Bereiche mit echten Umlauten', () => {
    const texte = ADMIN_SECTIONS.map((s) => s.description).join(' ');
    expect(texte).not.toMatch(/ueber|Zaehler|Eigentuemer/);
  });

  it('führt keine Seite, die nur aus Platzhaltern besteht', () => {
    expect(ADMIN_SECTIONS.map((s) => s.to)).not.toContain('/admin/sessions');
  });
});

describe('groupsFor', () => {
  it('ordnet die Bereiche wie im Haus gebraucht, mit vollen Namen', () => {
    const groups = groupsFor({ role: 'admin', can_billing: false });
    expect(groups.map(({ label, items }) => [label, items.map((item) => item.label)])).toEqual([
      [
        'Zähler und Standorte',
        ['Messstellen', 'Zählerstandorte', 'Hauptstandorte', 'Verrechnete Messstellen'],
      ],
      ['Personen und Verträge', ['Eigentümer', 'Mieter', 'Lieferanten']],
      ['Abrechnung', ['Abrechnungskreise']],
      ['System', ['Benutzer', 'QR-Codes', 'Import', 'Änderungsprotokoll', 'Sicherung']],
    ]);
  });

  it('lässt leere Gruppen weg', () => {
    const groups = groupsFor({ role: 'reader', can_billing: true });
    expect(groups.map((group) => group.label)).toEqual(['Abrechnung']);
    expect(groupsFor({ role: 'reader', can_billing: false })).toEqual([]);
  });
});
