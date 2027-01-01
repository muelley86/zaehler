/** Anzeigenamen der Aktionen und Objekte im Audit-Log (``AuditAction``/``AuditEntityType``). */

const EREIGNISSE: Record<string, string> = {
  create: 'Angelegt',
  update: 'Geändert',
  delete: 'Gelöscht',
  login: 'Angemeldet',
  login_failed: 'Anmeldung fehlgeschlagen',
  logout: 'Abgemeldet',
  password_reset: 'Passwort zurückgesetzt',
  password_changed: 'Passwort geändert',
  meter_replaced: 'Zähler getauscht',
  totp_enabled: '2FA aktiviert',
  totp_disabled: '2FA deaktiviert',
  totp_failed: '2FA-Code falsch',
  backup_code_used: 'Backup-Code verwendet',
  backup_codes_regenerated: 'Backup-Codes neu erzeugt',
  access_granted: 'Zugriff erteilt',
  access_revoked: 'Zugriff entzogen',
  token_created: 'QR-Code erzeugt',
  token_assigned: 'QR-Code zugeordnet',
  token_unassigned: 'QR-Code gelöst',
  token_deleted: 'QR-Code gelöscht',
  backup_downloaded: 'Backup geladen',
  restore_performed: 'Backup eingespielt',
  billing_import: 'Stammdaten importiert',
  billing_run_finalized: 'Abrechnung festgeschrieben',
  billing_transferred: 'Nach Agrarmonitor übertragen',
};

/** Zuordnungen mit Zeitraum: ``<art>_changed`` und ``<art>_assignment_(created|updated|deleted)``. */
const ZUORDNUNGEN: Record<string, string> = {
  owner: 'Eigentümer',
  supplier: 'Lieferant',
  mieter: 'Mieter',
  kostenstelle: 'Kostenstelle',
  bill_to: 'Rechnungsempfänger',
};
const ZEITRAUM: Record<string, string> = {
  created: 'Zeitraum angelegt',
  updated: 'Zeitraum geändert',
  deleted: 'Zeitraum gelöscht',
};

const OBJEKTE: Record<string, string> = {
  user: 'Benutzer',
  reading: 'Erfassung',
  measuring_point: 'Messstelle',
  measuring_point_note: 'Notiz',
  physical_meter: 'Zähler',
  register: 'Register',
  location: 'Zählerstandort',
  main_location: 'Hauptstandort',
  owner: 'Eigentümer',
  supplier: 'Lieferant',
  mieter: 'Mieter',
  virtual_measuring_point: 'Verrechnete Messstelle',
  delivery: 'Lieferung',
  session: 'Sitzung',
  qr_token: 'QR-Code',
  report_config: 'Gespeicherte Auswertung',
  billing_circle: 'Abrechnungskreis',
  billing_position: 'Abrechnungsposition',
  billing_invoice: 'Rechnung',
  billing_run: 'Abrechnungslauf',
  system: 'System',
};

export function auditActionLabel(action: string): string {
  const fest = EREIGNISSE[action];
  if (fest) return fest;
  const wechsel = /^(.+)_changed$/.exec(action);
  const wechselArt = ZUORDNUNGEN[wechsel?.[1] ?? ''];
  if (wechselArt) return `${wechselArt} gewechselt`;
  const zeitraum = /^(.+)_assignment_(.+)$/.exec(action);
  const zeitraumArt = ZUORDNUNGEN[zeitraum?.[1] ?? ''];
  const vorgang = ZEITRAUM[zeitraum?.[2] ?? ''];
  return zeitraumArt && vorgang ? `${zeitraumArt}: ${vorgang}` : action;
}

export function auditEntityLabel(entity: string): string {
  return OBJEKTE[entity] ?? entity;
}
