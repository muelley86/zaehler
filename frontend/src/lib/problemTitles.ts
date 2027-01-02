/**
 * Deutsche Texte zu den englischen Fehlertiteln des Backends (RFC-7807 ``title``).
 *
 * Die Titel sind Teil der Schnittstelle und bleiben englisch. Angezeigt werden sie nur, wenn der
 * Fehler kein ``detail`` mitbringt; ``ApiError`` übersetzt sie dafür an einer Stelle.
 */
const TITEL: Record<string, string> = {
  '2FA setup required': 'Zwei-Faktor-Authentisierung muss erst eingerichtet werden.',
  'Bill-to assignment not found': 'Zeitraum für den Rechnungsempfänger nicht gefunden.',
  'Billing circle code already exists': 'Einen Abrechnungskreis mit diesem Kürzel gibt es bereits.',
  'Billing circle not found': 'Abrechnungskreis nicht gefunden.',
  'Billing invoice not found': 'Rechnung nicht gefunden.',
  'Billing position not found': 'Abrechnungsposition nicht gefunden.',
  'Billing run line not found': 'Zeile im Abrechnungslauf nicht gefunden.',
  'Billing run not found': 'Abrechnungslauf nicht gefunden.',
  'Cannot delete this reading': 'Diese Erfassung darfst du nicht löschen.',
  'Cannot edit this reading': 'Diese Erfassung darfst du nicht ändern.',
  'Challenge expired or unknown': 'Die Anmeldung ist abgelaufen. Bitte neu beginnen.',
  'Current password incorrect': 'Das aktuelle Passwort ist falsch.',
  'Delivery not found': 'Lieferung nicht gefunden.',
  Forbidden: 'Dafür fehlt dir die Berechtigung.',
  'Internal Server Error': 'Auf dem Server ist ein Fehler aufgetreten.',
  'Invalid TOTP / backup code': 'Der Code ist falsch.',
  'Invalid TOTP code': 'Der Code ist falsch.',
  'Invalid credentials': 'Benutzername oder Passwort ist falsch.',
  'Invoice PDF not found': 'Das PDF zur Rechnung fehlt auf dem Server.',
  'Invoice not found': 'Rechnung nicht gefunden.',
  'Kostenstelle assignment not found': 'Kostenstellen-Zeitraum nicht gefunden.',
  'Location name already exists': 'Einen Zählerstandort mit diesem Namen gibt es bereits.',
  'Location not found': 'Zählerstandort nicht gefunden.',
  'MainLocation name already exists': 'Einen Hauptstandort mit diesem Namen gibt es bereits.',
  'MainLocation not found': 'Hauptstandort nicht gefunden.',
  'Measuring point not found': 'Messstelle nicht gefunden.',
  'Note not found': 'Notiz nicht gefunden.',
  'Method Not Allowed': 'Diese Aktion wird nicht unterstützt.',
  'Mieter assignment not found': 'Mieter-Zeitraum nicht gefunden.',
  'Mieter not found': 'Mieter nicht gefunden.',
  'New password must differ': 'Das neue Passwort muss sich vom alten unterscheiden.',
  'No photo for this reading': 'Zu dieser Erfassung gibt es kein Foto.',
  'Not Found': 'Nicht gefunden.',
  'Owner assignment not found': 'Eigentümer-Zeitraum nicht gefunden.',
  'Owner name already exists': 'Einen Eigentümer mit diesem Namen gibt es bereits.',
  'Owner not found': 'Eigentümer nicht gefunden.',
  'Photo file not found': 'Das Foto fehlt auf dem Server.',
  'Physical meter not found': 'Zähler nicht gefunden.',
  'Reading already exists at this timestamp':
    'Zu diesem Zeitpunkt ist für das Register bereits ein Stand erfasst.',
  'Reading not found': 'Erfassung nicht gefunden.',
  'Register not found': 'Register nicht gefunden.',
  'Register not found or inactive': 'Register nicht gefunden oder nicht mehr aktiv.',
  'Report config name already exists':
    'Eine gespeicherte Auswertung mit diesem Namen gibt es bereits.',
  'Report config not found': 'Gespeicherte Auswertung nicht gefunden.',
  'Supplier assignment not found': 'Lieferanten-Zeitraum nicht gefunden.',
  'Supplier name already exists': 'Einen Lieferanten mit diesem Namen gibt es bereits.',
  'Supplier not found': 'Lieferant nicht gefunden.',
  'TOTP already enabled': 'Zwei-Faktor-Authentisierung ist bereits aktiv.',
  'TOTP code required': 'Bitte den Code aus der Authenticator-App oder einen Backup-Code eingeben.',
  'TOTP not enabled': 'Zwei-Faktor-Authentisierung ist nicht aktiv.',
  'Token not found': 'QR-Code nicht gefunden.',
  'Transfer not found': 'Übertragung nicht gefunden.',
  Unauthorized: 'Nicht angemeldet. Bitte neu anmelden.',
  'User not found': 'Benutzer nicht gefunden.',
  'Username already taken': 'Diesen Benutzernamen gibt es bereits.',
  'Validation failed': 'Die Eingaben sind unvollständig oder ungültig.',
  'Virtual measuring point name already exists':
    'Eine verrechnete Messstelle mit diesem Namen gibt es bereits.',
  'Virtual measuring point not found': 'Verrechnete Messstelle nicht gefunden.',
};

/** Deutscher Text zum Titel; unbekannte Titel bleiben, wie sie sind. */
export function problemTitleDe(title: string): string {
  return TITEL[title] ?? title;
}

/** Begründungen des Backends, die Namen aus der Schnittstelle enthalten. */
const DETAIL: Record<string, string> = {
  'from_at darf nicht nach to_at liegen.': 'Das Von-Datum darf nicht nach dem Bis-Datum liegen.',
};

export function problemDetailDe(detail: string): string {
  return DETAIL[detail] ?? detail;
}
