# API

Übersicht der Endpunkte mit den Besonderheiten, die man dem Schema nicht ansieht.
Felder und Typen vollständig: `/docs` (nur bei `METERS_DEBUG=True`).

Zugriff: Wo nichts anderes steht, darf jeder angemeldete Benutzer lesen; Erfasser
sehen nur zugeordnete Messstellen, fremde antworten mit 404. „Admin“ und
„Abrechnung“ (Admin oder Merkmal `can_billing`) sind genannt.

Alle Endpoints unter `/api/v1`. Fehler im RFC-7807-Format
(`application/problem+json`). Decimal-Werte als String.

Zeiträume (`from_at`, `to_at`) liegen zwischen 1900 und 2199, Ein- und Ausbau sowie
Ablesungen ab 1900 und nicht in der Zukunft, Stände unter 10¹²; sonst 422.

## Auth

- `POST /auth/login`
- `POST /auth/logout`
- `GET /auth/me`
- `POST /auth/change-password`
- `POST /auth/2fa/verify` — zweiter Login-Schritt (`{code}`)
- `GET /auth/2fa/status`, `POST /auth/2fa/setup`, `POST /auth/2fa/activate`
- `POST /auth/2fa/disable` und `POST /auth/2fa/backup-codes/regenerate` —
  beide mit Re-Auth-Body `{current_password, code}` (`code` = TOTP oder
  Backup-Code, Pflicht bei aktivem 2FA); falsch → 400
- `GET /auth/me/dashboard-layout` — Kachel-Layout des angemeldeten Users, vom Frontend nicht mehr genutzt
  (`{order, collapsed}` mit IDs `kpi|due|insights|top`); ohne gespeichertes
  Layout der Standard, beim Lesen tolerant normalisiert
- `PUT /auth/me/dashboard-layout` — speichert das Layout (unbekannte/doppelte
  IDs → 422, fehlende werden angehängt); kein Audit, reine UI-Präferenz

## Users (admin only)

`PUT /users/{id}/measuring-points` lehnt Admin- und Reader-Targets mit 422 ab.

- `GET /users`
- `POST /users`
- `PATCH /users/{id}`, `DELETE /users/{id}`
- `GET|PUT /users/{id}/measuring-points` — Zuordnung für Erfasser
- `POST /users/{id}/reset-password`
- `POST /users/{id}/sessions/revoke`

## Measuring Points

- `GET /measuring-points` — jede MP inkl. `reading_interval_days` und
  `last_reading_at` (jüngste Ablesung der aktiven Register, gebündelt in einer
  Query; `null` = nie abgelesen). `GET/PATCH /measuring-points/{id}` liefern
  beide Felder ebenso; `reading_interval_days` ist in POST/PATCH setzbar (1–3650).
- `POST /measuring-points`
- `PATCH /measuring-points/{id}`
- `DELETE /measuring-points/{id}` — 409, solange Erfassungen, Lieferungen oder eine
  Abrechnungsposition daran hängen
- `POST /measuring-points/{id}/replace-meter` — prüft die Endstände gegen die
  letzten Erfassungen. Unplausibel → 400 mit Klartext; mit
  `acknowledge_warnings: true` wird trotzdem getauscht.
- `GET /measuring-points/{id}/state` — letzter Stand je aktivem Register
- `GET /measuring-points/states` — dasselbe für alle zugänglichen Messstellen auf
  einmal (`[{measuring_point_id, registers}]`), für das Offline-Abbild. Messstellen
  ohne aktives Register fehlen
- `GET /measuring-points/{id}/consumption` — Verbrauchsreihe
- `GET /measuring-points/{id}/users` (Admin) — zugeordnete Erfasser
- Zeitlich gültige Zuordnungen (Admin): `owners`, `suppliers`, `mieters`,
  `kostenstellen`, `bill-to`. Je Art gleich aufgebaut:
  `GET|POST /measuring-points/{id}/<art>`,
  `PATCH|DELETE /measuring-points/{id}/<art>/{assignment_id}` und
  `POST /measuring-points/{id}/change-<art im Singular>`, das die laufende
  Periode beendet und eine neue beginnt. Perioden dürfen sich nicht überlappen.
- `GET /measuring-points/{id}/notes` — Notizen, neueste zuerst; jeder User mit
  Zugriff auf die MP (Recorder ohne Zuordnung → 404).
- `POST /measuring-points/{id}/notes` — `{text}` (1–500 Zeichen, getrimmt);
  Ersteller und `created_at` setzt der Server. Admin + zugeordnete Recorder.
- `DELETE /measuring-point-notes/{id}` — Ersteller oder Admin; fremde Notiz
  für Recorder → 404. Keine Bearbeitung vorgesehen.

## Physical Meters und Register (Admin)

- `PATCH /physical-meters/{id}`
- `POST /physical-meters/{id}/registers`
- `PATCH|DELETE /registers/{id}`
  - `PATCH`: `label`, `unit`, `is_active`, `max_value`, `accepts_deliveries`; die
    Monatswerte des Registers werden danach neu berechnet. `accepts_deliveries: false`
    → 409, solange Lieferungen am Register hängen.
  - `DELETE` → 409, solange Ablesungen oder Lieferungen am Register hängen.

## Virtual Measuring Points

Verrechnete Messstellen (Summe/Differenz echter Messstellen).

- `GET /virtual-measuring-points`, `GET /virtual-measuring-points/{id}`
- `GET /virtual-measuring-points/{id}/consumption` und `…/breakdown`
- `POST`, `PATCH`, `DELETE` (Admin)

## Stammdaten

- `/locations`, `/main-locations` — Lesen für alle Angemeldeten, Schreiben Admin
- `/owners`, `/suppliers`, `/mieters` — Admin
- Je Ressource `GET`, `POST`, `GET|PATCH|DELETE /{id}` und
  `GET /{id}/measuring-points` (Letzteres für alle Angemeldeten, auf sichtbare
  Messstellen begrenzt)

## Search

- `GET /search?q=&limit=` — Messstellen-Suche für Erfassung und Suchfeld

## Dashboard

Liefert die Daten für Übersicht, „Auswertungen ▸ Monate“ und „Auswertungen ▸ Verbrauch“.

- `GET /dashboard?granularity=day|week|month|year&from_at=YYYY-MM-DD&to_at=YYYY-MM-DD`
  — ein Request für alle Messstellen. Je zugänglicher Messstelle:
  Stammdaten-Minimum (Name, Typ, Standort, Hauptstandort, Eigentümer,
  Kostenstelle), aktive Register, `last_reading_at`, Verbrauchsreihe
  (`consumption[]`, Buckets der gewählten Granularität) und `totals[]`
  (`current`/`previous` je OBIS-Code, Einheit und Richtung `bezug|einspeisung`;
  `null` = kein Ablese-Intervall deckt den Zeitraum). Verrechnete Messstellen
  unter `virtual_items[]` (Netto-Reihe, `obis_code: "virtual"`, plus
  `location_id`/`location_name`/`main_location_id`/`main_location_name` wie
  bei echten Messstellen). Top-Level:
  `from_date`, `to_date`, `previous_from_date`, `previous_to_date`,
  `granularity`, `partial` (`true` für Recorder: nur zugeordnete
  Messstellen enthalten). Vorperiode = gleich viele ganze Monate zurück, wenn
  der Bereich monatsaligned ist, sonst gleiche Tageslänge endend am Tag vor
  `from_at`. Ist der Zeitraum erst teilweise abgelesen (laufender Monat),
  umfasst `totals[].previous` nur ebenso viele Tage; `previous_shortened` ist
  dann `true`, `previous_to_date` nennt weiter das Ende der ganzen Vorperiode.
  Die Reihe liest bei `granularity=month|year` und ganzen Monaten die Tabelle
  `monthly_consumption`, sonst die Roh-Ablesungen; `totals[]` rechnen mit
  Zeitraum immer aus den Roh-Ablesungen.
  `from_at > to_at` → 422. Die Oberfläche sendet immer `granularity=month`:
  Monatstabelle und Verbrauch-Hinweis beim Erfassen lesen `consumption[]` eines
  Zwölf-Monats-Fensters, „Verbrauch“ liest `totals[]` und `consumption[]` des
  gewählten Zeitraums. Die anderen Werte bleiben für API-Clients gültig.

## Reports

- `GET /reports/aggregate?dimension=…&granularity=total|day|week|month|year&from_at=&to_at=`
  sowie `GET /reports/aggregate.csv` und `GET /reports/aggregate.xlsx` (gleiche
  Parameter, gleiche Spalten; im XLSX sind Seriennummern Textzellen — Excel
  nullt in einer CSV alles jenseits der 15. Stelle). Kategoriale Filter als
  wiederholbare Query-Params: `main_location_id`, `location_id`, `owner_id`,
  `kostenstelle`, `meter_type`, `measuring_point_id` und
  `virtual_measuring_point_id` (explizite Messstellen-Auswahl, echte bzw.
  verrechnete — getrennte ID-Namensräume). Ist einer der beiden gesetzt, gilt
  die Auswahl für beide: nicht gewählte echte und verrechnete Messstellen
  entfallen. Verrechnete Zeilen (nur `dimension=measuring_point`) respektieren
  `main_location_id`, `location_id` und `meter_type` wie echte Messstellen;
  bei `owner_id` oder `kostenstelle` entfallen sie (keine solchen Attribute).
  Der Response echot `from_date`/`to_date`.
  Kostenstelle und Eigentümer gruppieren/filtern nach dem **aktuellen** Wert
  (offene Periode), nicht zeitraumgenau.
  CSV-Spalten: `Dimension;Gruppe;Gruppen_ID;Seriennummer;Zählerart;Richtung;
  Einheit;Periode_von;Periode_bis;Wandlerfaktor;Zählerstand_Beginn;
  Zählerstand_Ende;Verbrauch`. Seriennummer, Wandlerfaktor und Zählerstände
  gibt es **nur im CSV** und nur bei `dimension=measuring_point` für echte
  Messstellen (sonst leer): Beginn = Stand am Ende des Tages vor
  `Periode_von`, Ende = Stand am Ende von `Periode_bis`, taggenau zwischen
  Ablesungen interpoliert wie der Verbrauch (Ablesung auf der Grenze = echter
  Wert; offener Zeitraum = erste/letzte Ablesung). Stände wie am Display,
  daher `Verbrauch = (Ende − Beginn) × Wandlerfaktor`; bei Überlauf eines
  mechanischen Zählers in der Periode ist Ende < Beginn und es gilt
  `Verbrauch = (Ende − Beginn + Überlaufpunkt) × Wandlerfaktor` (Maximalwert des Registers,
  bei Ständen darüber die nächste Zehnerpotenz). HT/NT-Register
  einer Zeile summiert. Bei Zählerwechsel im Zeitraum: Seriennummern `alt / neu`,
  Beginn vom alten, Ende vom neuen Gerät (Differenz geht dann nicht auf).
- `GET|POST /report-configs`, `PATCH|DELETE /report-configs/{id}`: `filters`
  enthält u. a. `measuring_point_ids` und `virtual_measuring_point_ids`
  (fehlen in Alt-Configs → leer).

## Readings

- `GET /readings`
- `POST /readings`
- `PATCH /readings/{id}`
- `DELETE /readings/{id}`, `POST /readings/bulk-delete`
- `POST /readings/{id}/photos`, `GET|DELETE /readings/{id}/photos/{photo_id}`

## Entries und Lieferungen

- `GET /entries` — Ablesungen und Lieferungen gemeinsam, neueste zuerst; Filter
  `measuring_point_id`, `location_id`, `location_none`, `meter_type`, `obis`,
  `kind`, `from_at`, `to_at`, `search`; `limit` (max. 5000).
  Weiterblättern: `next_cursor` der Antwort unverändert als `cursor` mitgeben
  (`null` = Ende); anders als mit `offset` geht dabei nichts verloren, wenn
  zwischendurch Einträge dazukommen oder wegfallen
- `GET /deliveries`, `GET|POST /registers/{id}/deliveries`
- `PATCH|DELETE /deliveries/{id}`, `POST /deliveries/bulk-delete` (Admin)

## Schreibrechte der Rolle `reader`

Schreib-Routen (`POST/PATCH/DELETE /readings`, `POST /readings/bulk-delete`,
Foto-Upload/-Löschung, `POST /registers/{id}/deliveries`,
`POST /measuring-points/{id}/notes`, `DELETE /measuring-point-notes/{id}`,
`POST /qr-tokens/{token}/assign`) antworten für die Rolle `reader` mit 403.

## Export

- `GET /export/readings.csv` — Zeitpunkte in Ortszeit
- `GET /export/dump.json` (Admin)
- `GET /export/backup.zip` (Admin) — Voll-Backup aus Datenbank, Fotos und Manifest

## Imports und Restore (Admin)

- `POST /imports/readings/preview`, `POST /imports/readings/commit` — CSV-Import
- `POST /restore/upload`, `POST /restore/{token}/commit`, `DELETE /restore/{token}`

## QR-Tokens

- `GET /qr-tokens/{token}/resolve` — alle Angemeldeten
- `POST /qr-tokens/{token}/assign` — Admin oder Erfasser mit `can_assign_qr_tokens`
- `GET|POST /qr-tokens`, `GET /qr-tokens/{token}/qr`,
  `DELETE /qr-tokens/{token}/assign`, `DELETE /qr-tokens/{token}` (Admin)

## Billing Circles (Abrechnung)

Abrechnungskreise mit Positionen, Eingangsrechnungen und Monatsläufen; der
fachliche Ablauf steht in `docs/features.md`.

- `GET|POST /billing-circles`, `GET|PATCH|DELETE /billing-circles/{id}`
- `POST /billing-circles/import` (Admin) — Stammdaten
- `GET /billing-circles/recipients` — mögliche Empfänger (nur `id`, `name`)
- `GET /billing-circles/overview`, `GET /billing-circles/unassigned-meters`
- `GET /billing-circles/{id}/verlauf`, `…/check`, `…/readings`
- `GET|POST /billing-circles/{id}/positions`, `PUT …/positions/order`,
  `PATCH|DELETE …/positions/{position_id}`
- `GET|POST /billing-circles/{id}/invoices`, `GET|DELETE …/invoices/{invoice_id}`,
  `GET …/invoices/{invoice_id}/pdf`
- `GET|POST /billing-circles/{id}/runs`, `GET …/runs/vergleich`,
  `GET|PATCH|DELETE …/runs/{run_id}`, `PATCH …/runs/{run_id}/lines/{line_id}`
- `POST …/runs/{run_id}/refresh`, `…/finalize`, `…/excel-import`
- `GET …/runs/{run_id}/transfer`, `POST …/transfers`,
  `DELETE …/transfers/{transfer_id}`
- `GET …/runs/{run_id}/anhang`, `…/monats-json`, `…/vergleich`

## Audit (Admin)

- `GET /audit-log?limit=&before_id=` (neueste zuerst; `before_id` = letzte ID der vorigen Seite)

## Health

- `GET /health` — ohne Anmeldung
