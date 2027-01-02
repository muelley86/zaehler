# Datenmodell

> Ausgelagert aus CLAUDE.md, damit die Projekt-Memory schlank bleibt.


Drei Ebenen: MeasuringPoint → PhysicalMeter → Register → Reading

- MeasuringPoint (logische Messstelle, dauerhaft):
  id, name, type (electricity|water|heating), location_id,
  heating_source (oil|gas|wood_chips|wood|district_heat, nur bei heating),
  tank_capacity (nur Tankheizungen), is_bidirectional, has_dual_tariff, created_at,
  reading_interval_days (int, 1–3650, Default 35; seit Migration 0043 — Bestand
  per `server_default` auf 35 gesetzt)
  Beispiel: "Hauptzähler Strom Keller"

  Einen eigenen Typ „gas“ gibt es nicht: Gas ist ein Brennstoff der Heizung
  (`type=heating`, `heating_source=gas`).

  **Fälligkeit** (nur echte Messstellen, berechnet im Frontend in
  `frontend/src/lib/readingDue.ts`): fällig ⇔ nie abgelesen oder
  `volle Tage seit last_reading_at >= reading_interval_days` (Grenze inklusiv).
  `last_reading_at` = jüngste Ablesung über die aktiven Register des aktiven
  Zählers. Ablesbar (und damit überhaupt fällig) ist eine Messstelle nur mit
  eingebautem Zähler, der mindestens ein aktives Register hat — gilt einheitlich
  für Liste, Detailseite und Dashboard.

- PhysicalMeter (konkretes Gerät, wird getauscht):
  id, measuring_point_id, serial_number,
  installed_at, removed_at (nullable),
  initial_values (JSON: {obis_code: startwert}),
  transformer_factor (nullable, nur Strom; seit Migration 0035 am Gerät statt an der
  Messstelle — jede Ablesung wird mit dem Faktor des Geräts gerechnet, an dem sie hängt;
  `MeasuringPoint.transformer_factor` ist nur noch der Faktor des aktiven Geräts)
  Beim Tausch: removed_at am alten setzen, neuen anlegen mit
  installed_at und Anfangsständen (meist 0, manchmal nicht).

- Register: id, physical_meter_id, obis_code, label, unit, is_active

- Reading: id, register_id, value (Decimal), reading_date,
  note, created_at, created_by_user_id
  (Fotos liegen seit der 1→N-Umstellung in der Kind-Tabelle `reading_photo`,
  bis zu 6 je Erfassung — die frühere Einzelspalte `photo_path` ist abgelöst.)

Werte als Decimal speichern, NIEMALS Float (Rundungsfehler bei
Zählerständen). reading_date strikt von created_at trennen –
Erfassung erfolgt oft nachträglich.

- MeasuringPointNote (`measuring_point_note`, Migration 0045): id,
  measuring_point_id (FK, CASCADE), text (≤ 500), created_by_user_id (FK user,
  NOT NULL + SET NULL = effektives RESTRICT → User mit Notizen nur
  deaktivierbar), created_at (UTC). Unveränderlich; Löschen durch Ersteller
  oder Admin, beides im Audit-Log (`measuring_point_note`).

- User: id, username (unique), email (optional), password_hash,
  role (admin|recorder|reader), is_active, created_at, last_login_at,
  dashboard_layout (JSON `{order, collapsed}`, NULL = Standard; Migration 0044)

- Session: id, user_id, token_hash, created_at, expires_at,
  last_seen_at, user_agent, ip_address


## OBIS-Register pro Messstellentyp

Strom (je nach Konfiguration der MeasuringPoint):

- Wenn !has_dual_tariff: 1.8.0 (Bezug)
- Wenn !has_dual_tariff und is_bidirectional: zusätzlich 2.8.0 (Einspeisung)
- Wenn has_dual_tariff: 1.8.1 (HT) und 1.8.2 (NT) statt 1.8.0
- Wenn has_dual_tariff und is_bidirectional: zusätzlich 2.8.1 und 2.8.2

Wasser: ein Register (interne Bezeichnung `water`, Einheit m³, kein OBIS-Standard)

Heizung: keine Vorgabe — die Register (Bezeichnung, Einheit, Lieferungen ja/nein)
stellt der Anwender beim Anlegen zusammen, z. B. Tankstand und Betriebsstunden
(`core/obis.py`, `MeasuringPointCreate.registers`). „Nachfüllbar (Lieferungen)“
(`accepts_deliveries`) kehrt die Rechenrichtung um (alter Stand + Lieferungen −
neuer Stand) und gehört nur an Tank/Vorrat, nie an Betriebsstunden. Nachträglich
änderbar unter Messstelle ▸ Register ▸ Bearbeiten, Ausschalten nur ohne Lieferungen.

Bei der Erfassung werden ausschließlich die aktiven Register des
aktuell gültigen PhysicalMeter abgefragt.

## Verbrauchsberechnung

- Verbrauch wird pro Register berechnet, nicht pro Zähler
- Verbrauch zwischen zwei Readings = value_neu − value_alt,
  beide MÜSSEN am selben PhysicalMeter hängen
- Über Zählerwechsel hinweg: Verbrauch des Wechselzeitraums =
  letzter Stand am alten Meter − vorletzter Stand am alten Meter,
  ab installed_at neu beginnend mit initial_values des neuen Meters
- Aggregation auf MeasuringPoint-Ebene summiert über alle
  PhysicalMeter im jeweiligen Zeitraum
- Rollover (mechanischer Zähler): wenn value_neu < value_alt
  und kein Zählerwechsel dazwischen, als Überlauf behandeln
  (Konfiguration: max_value pro Register, default 99999.9). Lag der alte Stand
  schon über max_value, hat der Zähler mehr Stellen als eingestellt: dann gilt die
  nächste Zehnerpotenz als Überlaufpunkt (`rollover_span` in `services/consumption.py`,
  gemeinsam für Verbrauch, Berichte und Abrechnung). max_value = 0 schaltet ab.
- Eigenverbrauch PV NICHT berechnen (aus Bezug+Einspeisung allein
  nicht ableitbar, dafür wäre ein Smart-Meter-Reader nötig)
- Monats-/Bucket-Aggregation interpoliert **taggenau**: ein Verbrauchs-Delta,
  das über eine Monatsgrenze reicht, wird linear (konstanter Tagesverbrauch)
  anteilig auf die Monate verteilt (`split_across_buckets`). Monatswerte werden
  in `monthly_consumption` materialisiert (Cache) — siehe Sektion „Weitere
  Features → Metering".
- Quellenwahl zentral in `services/consumption_source.py::points_for_measuring_point`:
  Granularität `month`/`year` liest die materialisierte `monthly_consumption`-Tabelle
  (Jahres-Rollup ist exakt — ein Monats-Bucket überspannt nie eine Jahresgrenze),
  `day`/`week`/Gesamt (kein Bucket) rechnet on-the-fly aus den Roh-Readings —
  ebenso `month`/`year`, sobald der Zeitraum einen Monat nur teilweise umfasst.
  `SourceCache` memoisiert beide Quellen für die Dauer eines Requests.
- Freier Zeitraum: `aggregate_consumption` schneidet erst taggenau zu und bildet dann
  die Buckets. Angebrochene Buckets am Rand tragen den Zeitraum als Grenze
  (10.–20.02. statt 01.–29.02.); die Summe der Buckets entspricht dem Gesamtwert.
  Monats-Buckets haben inklusive Grenzen und dürfen nur mit ganzen Monaten
  zugeschnitten werden — die Quellenwahl stellt das sicher.

## Zählerwechsel-Workflow

Endpoint: POST /api/v1/measuring-points/{id}/replace-meter

Pflichtfelder:

- final_readings: Endstände aller aktiven Register des alten Zählers
- removed_at: Datum
- new_serial_number
- installed_at: Datum (>= removed_at); beide Daten nicht in der Zukunft
- initial_readings: Startstände des neuen Zählers pro OBIS-Code. Es gelten die Register des neuen
  Zählers: Nach dem Umschalten auf Doppeltarif sind das 1.8.1 und 1.8.2, ein Stand für 1.8.0 → 400
- new_transformer_factor (optional): Feld weglassen = Faktor des alten Geräts übernehmen,
  `null` = kein Wandler
- acknowledge_warnings (optional): Endstand trotz Plausibilitätswarnung übernehmen

Übernommen werden nur aktive Register, bei Heizung samt Maximalwert (Tank/Vorrat).
Für die Endstände gelten dieselben Plausibilitätsregeln wie beim Erfassen.

Atomar in einer Transaktion:

1. final_readings als Reading am alten PhysicalMeter speichern
2. removed_at am alten setzen, alle alten Register is_active=false
3. neuen PhysicalMeter mit Registern anlegen
4. initial_readings als erstes Reading am neuen PhysicalMeter

