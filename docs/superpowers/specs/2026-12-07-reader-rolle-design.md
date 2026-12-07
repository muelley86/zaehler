# Rolle `reader` — Design

Stand: 2026-12-07 · Größe: kleine Änderung (kurzes Design)

## Absicht

Die Buchhaltung soll Zählerstände und Verbräuche ansehen, auswerten und als CSV
exportieren, um damit weiterzuarbeiten — ohne je etwas zu erfassen oder zu ändern.
Dafür gibt es eine dritte Rolle `reader` neben `admin` und `recorder`.

## Ziele

- `reader` sieht **alle** Messstellen, ohne Zuordnung (Entscheidung des Nutzers
  2026-12-07). Auswertungen und Exporte sind vollständig wie beim Admin.
- `reader` kann nichts schreiben: keine Zählerstände, Lieferungen, Fotos, Notizen,
  QR-Zuordnungen.
- `reader` nutzt die vorhandenen Exporte: `/export/readings.csv` und
  `/reports/aggregate.csv`.

## Nicht-Ziele

- Keine neuen Exportformate oder Auswertungen.
- Kein Zugriff auf Verwaltung: Benutzer, Stammdaten, System, Voll-Backup
  (`dump.json`, `backup.zip`) bleiben admin-only.
- Keine Einschränkung eines `reader` auf einzelne Messstellen.

## Anti-Ziele

- Ein `reader` darf über keine Route schreiben können, auch nicht über eine, die
  später hinzukommt und nur `CurrentUser` verlangt.
- `recorder` darf sich nicht ändern: weiterhin nur zugeordnete Messstellen, 404
  statt 403 auf fremde.

## Ansätze

1. **Eigene Rolle mit zwei zentralen Regeln (gewählt).** Neuer Enum-Wert
   `UserRole.READER`. Eine Regel „sieht alle Messstellen“ (Admin oder Reader) in
   `services/access.py`, eine Regel „darf erfassen“ (Admin oder Recorder) als
   Dependency in `api/deps.py`. Alle heutigen `role is ADMIN`-Prüfungen, die die
   Lesesicht meinen, gehen über die erste Regel; alle Schreib-Routen für
   Nicht-Admins über die zweite. Kostet einen Durchgang durch die betroffenen
   Stellen, ist danach aber an zwei Orten nachlesbar.
2. **Reader als Recorder mit automatisch vergebenen Zuordnungen** auf alle
   Messstellen plus Schreibsperre. Verworfen: Die Zuordnungen müssten bei jeder
   neuen Messstelle nachgezogen werden, und Auswertungen blieben fälschlich als
   „unvollständig“ markiert.
3. **Merkmal statt Rolle** (`read_only` am Recorder). Verworfen: Der Nutzer will
   eine Rolle; ein Merkmal, das Schreibrechte entzieht und die Sicht erweitert,
   wäre schwerer zu durchschauen als `can_billing`.

Die Wahl des Ansatzes ist meine Entscheidung; der Nutzer hat das Wie mir überlassen.

## Backend

- `models/_enums.py`: `READER = "reader"`. Die Spalte ist ein String ohne
  CHECK-Constraint (`native_enum=False, length=16`), es gibt keine Migration.
- `services/access.py`: neue Funktion `sees_all_measuring_points(user)` → wahr
  für Admin und Reader. `accessible_mp_ids`, `assert_can_access_mp`,
  `assert_can_access_register` und `restrict_mp_query` nutzen sie statt
  `role is ADMIN`.
- Dieselbe Regel ersetzt die Lesesicht-Prüfungen in `api/v1/readings.py` (Liste),
  `deliveries.py` (Liste), `exports.py` (`readings.csv`), `dashboard.py` und
  `reports.py` (`partial` ist für Reader falsch).
- `api/deps.py`: neue Dependency `require_recorder` / `RecorderUser` → 403
  „Diese Aktion erfordert die Berechtigung zum Erfassen.“ für Reader. 403 ist
  hier richtig: Der Reader sieht die Messstelle ohnehin, es gibt nichts zu
  verbergen. Die 404-Regel für Recorder bleibt unberührt.
- `RecorderUser` ersetzt `CurrentUser` an allen Schreib-Routen in `readings.py`
  (6), `deliveries.py` (1), `measuring_point_notes.py` (2) und der
  QR-Zuordnung in `qr_tokens.py` (1). `auth.py` (eigenes Passwort, 2FA, Logout)
  bleibt offen. Abrechnungs-Routen bleiben bei `require_billing`.
- `api/v1/users.py`:
  - Schutz des letzten Admins greift bei jeder Herabstufung, nicht nur zu
    `recorder`.
  - `GET /users/{id}/measuring-points` liefert für Reader alle Messstellen,
    `PUT` lehnt Reader wie Admins mit 422 ab.
  - Wechsel auf `reader` löscht vorhandene Zuordnungen des Benutzers (sonst
    lebten sie bei einem späteren Wechsel zurück auf `recorder` unbemerkt
    wieder auf); das steht im Audit-Eintrag der Rollen-Änderung.
- Merkmale (meine Entscheidung):
  - `can_assign_qr_tokens` wirkt für Reader nicht (ist ein Schreibrecht).
  - `can_billing` bleibt unabhängig von der Rolle und funktioniert auch für
    Reader — die Buchhaltung kann so zusätzlich abrechnen, wenn der Admin das
    Merkmal setzt.
- `measuring_points.py` (Liste „wer hat Zugriff“): aktive Reader erscheinen wie
  Admins als Zugriff über die Rolle.

## Frontend

- `lib/types.ts`: `UserRole = 'admin' | 'recorder' | 'reader'`.
- Ein Helfer `canRecord(me)` (Admin oder Recorder) an einer Stelle; er blendet
  für Reader aus: Erfassen-Einstieg in der `AppShell`, QR-Scan zum Erfassen,
  Bearbeiten/Löschen in `ReadingsListPage`, Notiz anlegen/bearbeiten in
  `MeasuringPointNotes`, Offline-Queue-Erfassung.
- Benutzerverwaltung: `reader` als Option beim Anlegen und Bearbeiten, eigener
  Filter-Pill „Leser“, Rollen-Badge; Zugriffs-Knopf (Messstellen-Zuordnung) und
  QR-Schalter nur bei `recorder`.
- Start nach dem Login für Reader: Dashboard wie bisher; Auswertungen und
  Export sind über die vorhandene Navigation erreichbar.

## Tests

- Backend-Integration: Reader liest Messstellen, Stände, Lieferungen, Dashboard,
  Auswertung und beide CSV-Exporte vollständig und ohne Zuordnung; jede der zehn
  Schreib-Routen antwortet 403; Admin-Routen 403; Recorder-Verhalten (404,
  Zuordnung) unverändert; Herabstufung des letzten Admins zu `reader` wird
  abgelehnt; Rollenwechsel löscht Zuordnungen.
- Ein Test, der alle registrierten Routen mit schreibender Methode durchgeht und
  sicherstellt, dass ein Reader außerhalb von `/auth/` und den
  Abrechnungs-Routen nirgends ein 2xx bekommt — fängt künftige Routen ab.
- Frontend: Erfassen-Elemente für Reader nicht sichtbar; Benutzerverwaltung
  zeigt und setzt die Rolle.

## Doku

`docs/auth.md` (Rollen, Zugriff), `docs/api.md`, `CLAUDE.md` (Rollen-Satz in der
Architektur).

## Dem Umsetzenden überlassen

- Genaue Namen der Helfer und der deutsche Anzeigename der Rolle („Leser“ als
  Vorschlag).
- Ob einzelne Frontend-Stellen über `canRecord` oder über vorhandene
  Serverfelder (z. B. `can_edit` an einem Reading) ausgeblendet werden.
