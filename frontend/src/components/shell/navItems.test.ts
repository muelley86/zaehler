import { describe, expect, it } from 'vitest';

import type { Me, UserRole } from '@/lib/types';

import { activeTab, parentPath, railItems, replaceForm, tabItems } from './navItems';

function user(role: UserRole, can_billing = false): Me {
  return {
    id: 1,
    username: 'tester',
    email: null,
    role,
    is_active: true,
    force_password_change: false,
    totp_enabled: false,
    can_assign_qr_tokens: false,
    can_billing,
    last_login_at: null,
  };
}

const labels = (items: { label: string }[]) => items.map((i) => i.label);

describe('tabItems', () => {
  it('zeigt Admin und Erfasser fünf Reiter mit Erfassen in der Mitte', () => {
    const five = ['Übersicht', 'Erfassungen', 'Erfassen', 'Auswertungen', 'Mehr'];
    expect(labels(tabItems(user('admin')))).toEqual(five);
    expect(labels(tabItems(user('recorder')))).toEqual(five);
  });

  it('lässt beim Leser Erfassen weg', () => {
    expect(labels(tabItems(user('reader')))).toEqual([
      'Übersicht',
      'Erfassungen',
      'Auswertungen',
      'Mehr',
    ]);
  });
});

describe('railItems', () => {
  it('führt den Admin zur Verwaltung', () => {
    expect(labels(railItems(user('admin', true), false))).toEqual([
      'Übersicht',
      'Erfassen',
      'Erfassungen',
      'Auswertungen',
      'Verwaltung',
    ]);
  });

  it('ab 1200 px ohne „Erfassen“, das steht dann auf der Übersicht', () => {
    expect(labels(railItems(user('recorder'), true))).toEqual([
      'Übersicht',
      'Erfassungen',
      'Auswertungen',
    ]);
  });

  it('führt andere nur mit Merkmal zur Abrechnung', () => {
    expect(railItems(user('reader', true), false).at(-1)).toMatchObject({
      to: '/admin/abrechnungskreise',
      label: 'Abrechnung',
    });
    expect(labels(railItems(user('reader'), false))).not.toContain('Abrechnung');
  });
});

describe('replaceForm', () => {
  it.each([
    ['/erfassen', '/erfassen', true],
    ['/', '/', true],
    ['/', '/erfassungen', false],
    ['/erfassungen', '/erfassungen', false],
  ])('%s von %s ersetzt den Eintrag: %s', (to, from, expected) => {
    expect(replaceForm(to, from).replace ?? false).toBe(expected);
  });
});

describe('parentPath', () => {
  it.each(['/', '/erfassen', '/erfassungen', '/auswertungen', '/mehr'])(
    '%s ist eine Hauptseite ohne Zurück',
    (path) => {
      expect(parentPath(path, user('admin'))).toBeNull();
    },
  );

  it.each([
    ['/admin', '/mehr'],
    ['/sync', '/mehr'],
    ['/passwort-aendern', '/mehr'],
    ['/2fa-einrichten', '/mehr'],
    ['/admin/messstellen', '/admin'],
    ['/admin/messstellen/7', '/admin/messstellen'],
    ['/admin/abrechnungskreise', '/admin'],
    ['/admin/abrechnungskreise/3', '/admin/abrechnungskreise'],
    ['/admin/abrechnungskreise/3/assistent', '/admin/abrechnungskreise/3'],
    ['/admin/abrechnungskreise/3/vergleich', '/admin/abrechnungskreise/3'],
    ['/admin/abrechnungskreise/3/laeufe/9', '/admin/abrechnungskreise/3'],
    ['/admin/abrechnungskreise/3/laeufe/9/anhang', '/admin/abrechnungskreise/3/laeufe/9'],
    ['/verrechnung/4', '/admin/verrechnung'],
  ])('%s führt den Admin nach %s', (path, parent) => {
    expect(parentPath(path, user('admin'))).toBe(parent);
  });

  it.each([
    ['/erfassungen/', null],
    ['/admin/', '/mehr'],
    ['/admin/messstellen/', '/admin'],
    ['/admin/messstellen/7/', '/admin/messstellen'],
  ])('versteht %s mit Schrägstrich am Ende', (path, parent) => {
    expect(parentPath(path, user('admin'))).toBe(parent);
  });

  it('führt ohne Adminrechte nie auf eine gesperrte Seite', () => {
    expect(parentPath('/admin/abrechnungskreise', user('reader', true))).toBe('/mehr');
    expect(parentPath('/verrechnung/4', user('recorder'))).toBe('/auswertungen');
  });
});

describe('activeTab', () => {
  it.each([
    ['/', '/'],
    ['/erfassungen', '/erfassungen'],
    ['/erfassungen/', '/erfassungen'],
    ['/mehr', '/mehr'],
    ['/sync', '/mehr'],
    ['/admin/', '/mehr'],
    ['/admin/messstellen/7/', '/mehr'],
    ['/admin/abrechnungskreise/3/laeufe/9/anhang', '/mehr'],
  ])('%s gehört zum Reiter %s', (path, tab) => {
    expect(activeTab(path, user('admin'))).toBe(tab);
  });

  it('ordnet eine verrechnete Messstelle beim Erfasser den Auswertungen zu', () => {
    expect(activeTab('/verrechnung/4', user('recorder'))).toBe('/auswertungen');
  });
});
