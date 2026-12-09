# API

> Stub. Wird im Implementierungs-Schritt befüllt.

Alle Endpoints unter `/api/v1`. Fehler im RFC-7807-Format
(`application/problem+json`). Decimal-Werte als String.

## Auth

- `POST /auth/login`
- `POST /auth/logout`
- `POST /auth/change-password`
- `POST /auth/2fa/verify` — zweiter Login-Schritt (`{code}`)
- `GET /auth/2fa/status`, `POST /auth/2fa/setup`, `POST /auth/2fa/activate`
- `POST /auth/2fa/disable` und `POST /auth/2fa/backup-codes/regenerate` —
  beide mit Re-Auth-Body `{current_password, code}` (`code` = TOTP oder
  Backup-Code, Pflicht bei aktivem 2FA); falsch → 400
- `GET /auth/me/dashboard-layout` — Kachel-Layout des angemeldeten Users
  (`{order, collapsed}` mit IDs `kpi|due|insights|top`); ohne gespeichertes
  Layout der Standard, beim Lesen tolerant normalisiert
- `PUT /auth/me/dashboard-layout` — speichert das Layout (unbekannte/doppelte
  IDs → 422, fehlende werden angehängt); kein Audit, reine UI-Präferenz

## Users (admin only)

`PUT /users/{id}/measuring-points` lehnt Admin- und Reader-Targets mit 422 ab.

- `GET /users`
- `POST /users`
- `PATCH /users/{id}`
- `POST /users/{id}/reset-password`
- `POST /users/{id}/sessions/revoke`

## Measuring Points

- `GET /measuring-points` — jede MP inkl. `reading_interval_days` und
  `last_reading_at` (jüngste Ablesung der aktiven Register, gebündelt in einer
  Query; `null` = nie abgelesen). `GET/PATCH /measuring-points/{id}` liefern
  beide Felder ebenso; `reading_interval_days` ist in POST/PATCH setzbar (1–3650).
- `POST /measuring-points`
- `PATCH /measuring-points/{id}`
- `DELETE /measuring-points/{id}`
- `POST /measuring-points/{id}/replace-meter`
- `GET /measuring-points/{id}/notes` — Notizen, neueste zuerst; jeder User mit
  Zugriff auf die MP (Recorder ohne Zuordnung → 404).
- `POST /measuring-points/{id}/notes` — `{text}` (1–500 Zeichen, getrimmt);
  Ersteller und `created_at` setzt der Server. Admin + zugeordnete Recorder.
- `DELETE /measuring-point-notes/{id}` — Ersteller oder Admin; fremde Notiz
  für Recorder → 404. Keine Bearbeitung vorgesehen.

## Dashboard

- `GET /dashboard?granularity=day|week|month|year&from_at=YYYY-MM-DD&to_at=YYYY-MM-DD`
  — ein Request für die ganze Dashboard-Seite. Je zugänglicher Messstelle:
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
  `from_at`. `granularity=month|year` liest die materialisierte Tabelle
  `monthly_consumption`, `day|week` rechnet aus den Roh-Ablesungen.
  `from_at > to_at` → 422. Die Dashboard-UI sendet seit v2.72 fest
  `granularity=month` (sie zeigt keine Verbrauchsreihe mehr; `totals[]` sind
  granularitätsunabhängig) — die anderen Werte bleiben für API-Clients gültig.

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
  `Verbrauch = (Ende − Beginn + Maximalwert) × Wandlerfaktor`. HT/NT-Register
  einer Zeile summiert. Bei Zählerwechsel im Zeitraum: Seriennummern `alt / neu`,
  Beginn vom alten, Ende vom neuen Gerät (Differenz geht dann nicht auf).
- `GET|POST /report-configs`, `PATCH|DELETE /report-configs/{id}`: `filters`
  enthält u. a. `measuring_point_ids` und `virtual_measuring_point_ids`
  (fehlen in Alt-Configs → leer).

## Readings

- `GET /readings`
- `POST /readings`
- `PATCH /readings/{id}`
- `DELETE /readings/{id}`

Schreib-Routen (`POST/PATCH/DELETE /readings`, `POST /readings/bulk-delete`,
Foto-Upload/-Löschung, `POST /registers/{id}/deliveries`,
`POST /measuring-points/{id}/notes`, `DELETE /measuring-point-notes/{id}`,
`POST /qr-tokens/{token}/assign`) antworten für die Rolle `reader` mit 403.

## Export

- `GET /export/readings.csv`
- `GET /export/dump.json`

## Audit

- `GET /audit-log`
