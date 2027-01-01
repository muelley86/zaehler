# UI-Anforderungen

> Ausgelagert aus CLAUDE.md, damit die Projekt-Memory schlank bleibt.


- Mobile-first (Erfassung am Zählerschrank mit dem Handy)
- Eingabe großer Touch-Targets, numerische Tastatur bei Zahlenfeldern
- Foto-Upload optional (vom Zählerstand zur Beweissicherung), bis zu 6 Fotos je Erfassung
- Plausibilitätscheck beim Speichern: neuer Wert >= letzter Wert
  (außer Rollover oder Zählerwechsel) – Warnung, nicht harter Block
- Übersichtsdashboard (`features/dashboard/`): ein `GET /api/v1/dashboard`-Request
  pro Zeitraum/Granularität deckt die ganze Seite (kein `/measuring-points`,
  kein `/locations`), Client-Cache (SWR, 12 Einträge, `useDashboardData.ts`,
  auf Logout/401 geleert). Vier Kacheln: „Verbrauch im Zeitraum" (KPI mit Δ
  zur Vorperiode; bei erst teilweise abgelesenem Zeitraum nur gegen ebenso viele
  Tage, die Fußzeile sagt das dazu), „Fällige Messstellen" (laut individuellem Ableseintervall,
  Kopf zeigt die Anzahl), „Weitere Hinweise" (Abweichung > ±30 % ggü.
  Vorperiode) und „Top-Verbraucher" (Top 5, nur Bezug, reale Messstellen).
  Jede Kachel ist auf-/zuklappbar und per Drag & Drop (@dnd-kit, Griff links)
  oder ▲/▼ verschiebbar; Reihenfolge und Klappzustand speichert
  `useDashboardLayout.ts` je Benutzer serverseitig
  (`/auth/me/dashboard-layout`, PUT entprellt, Fehler still → Standard-Layout).
  Leere Kacheln bleiben mit Leertext stehen, damit die Anordnung stabil
  bleibt. Filterleiste und Erfasser-Hinweis sind fest oben. Filter inline
  (Desktop) bzw. Bottom-Sheet mit Chips (Mobile, `DashboardFilters.tsx`).
  **Keine Diagramme** (seit v2.72 entfernt — Verläufe gibt es in den
  Auswertungen): das Frontend sendet fest `granularity=month` (kleinste
  Reihe; die `totals[]` für KPI/Hinweise/
  Top-Verbraucher sind granularitätsunabhängig, `consumption[]` wird nicht
  ausgewertet). Cache-Hit mit Hintergrund-Refetch zeigt „Aktualisiere…". Kein
  CSV-Export auf dieser Seite (dafür der Export-Bereich).
- Auswertungen (`features/reports/`, Route `/auswertungen`): **kein Auto-Load**
  — Filter setzen (Gruppierung, Zeitraum, Auflösung, Vergleich, kategoriale
  Filter inkl. expliziter **Messstellen**-Mehrfachauswahl, echte und
  verrechnete gemischt (Label „(verrechnet)", Dropdown-Keys `r:<id>`/`v:<id>`)
  → Query-Params `measuring_point_id`/`virtual_measuring_point_id`, in
  Report-Configs als `measuring_point_ids`/`virtual_measuring_point_ids`; alle
  haben Standardwerte) und explizit **„Auswerten"** drücken, erst dann
  `GET /reports/aggregate` (`useReportQuery`: anstehende vs. ausgeführte
  Query, Abort des Vorgängers). **„Filter zurücksetzen"** (Aktionszeile)
  stellt die ganze Seite auf Standard und ist im Standardzustand deaktiviert.
  **Vergleich** (`ComparePeriodFields.tsx`): Periode 1 = der gewählte
  Zeitraum, Periode 2 = Vorjahr (Default, `previousYearRange`) | Vorperiode
  (`previousPeriodRange`, Regel wie `services/dashboard.py::previous_range`) |
  Benutzerdefiniert (von/bis); die aufgelösten Daten werden angezeigt. Gate
  (`runBlocker`): Button deaktiviert + Hinweis nur bei „Benutzerdefiniert"
  ohne Von/Bis, Periode 2 „Benutzerdefiniert" ohne Daten bzw. Vorjahr/
  Vorperiode bei offenem Zeitraum. **Gespeicherte Auswertungen** stehen immer ganz oben
  (auch leer); ein Klick übernimmt nur die Filter, ausgewertet wird erst per
  Button. Nach einer Filteränderung bleibt der letzte Lauf stehen mit Hinweis
  „Filter geändert – erneut auswerten"; Tabelle/CSV/partial-Hinweis leiten
  sich ausschließlich aus dem ausgeführten Lauf ab (CSV = das Angezeigte,
  „Speichern" = die aktuellen Filter). Ergebnis als **Tabelle | Diagramm**
  umschaltbar (Default Tabelle; Recharts-Chunk lädt erst beim Umschalten):
  Auflösung „Gesamt" oder Vergleich → Balken je Zeile (Vergleich: beide
  Perioden nebeneinander), Tag/Woche/Monat/Jahr → Verlauf je Gruppe(+Richtung)
  über `period_end`, Linie mit Umschalter auf Balken; ein Chart je (Zählerart,
  Einheit), Lesbarkeits-Hinweis ab 25 Serien. **Vergleichstabelle**:
  Messstelle | Zählerart | Zeitraum A | Zeitraum B | Δ | Δ % — die beiden
  Perioden-Köpfe zeigen den vom Backend zurückgemeldeten Datumsbereich des
  ausgeführten Laufs (`periodLabel`: „01.01.2025 – 31.12.2025", offene Enden
  „ab …"/„bis …", sonst „Gesamter Zeitraum"); dieselben Labels tragen die
  Vergleichs-CSV und die Diagramm-Legende. **Nur im CSV- und XLSX-Export**
  (`/reports/aggregate.csv` bzw. `.xlsx`, nicht Tabelle/JSON/Vergleichs-CSV) stehen
  zusätzlich `Seriennummer` (nach `Gruppen_ID`) sowie `Wandlerfaktor`,
  `Zählerstand_Beginn`, `Zählerstand_Ende` (vor `Verbrauch`) — befüllt nur
  bei Gruppierung „Messstelle" für echte Messstellen
  (`services/report_meter_readings.py`: taggenau interpolierte Stände an den
  Periodengrenzen, Rohwert wie am Display, HT/NT summiert, Zählerwechsel →
  „alt / neu").
- Globaler Datumsbereich (`components/GlobalDateRange.tsx`, State in
  `features/prefs/FilterPrefsProvider.tsx`, Helfer in `lib/dateRange.ts`):
  app-weiter Zeitraum-Filter (Dashboard, Erfassungen, Auswertungen — dort per
  Perioden-Preset statt `shared_range` abwählbar), sitzungspersistent
  (sessionStorage `app.dateRange`). Standard (v2.71.0): 1. Tag des Vormonats
  bis letzter Tag des laufenden Monats; „Datum zurücksetzen" stellt genau
  diesen Standard wieder her. Die ◀/▶-Pfeile verschieben monatsweise
  (`shiftRangeByMonths`); ein Monatsende bleibt dabei Monatsende
  (30.06. +1 → 31.07., Stepping invertierbar), andere Tage werden aufs
  Zielmonatsende geclampt.
- Export als CSV (alle Readings) und JSON (vollständiger Dump); CSV im
  deutschen Excel-Format (`;`-Delimiter, Komma-Dezimal, UTF-8-BOM)
- Login-Seite, "Passwort ändern"-Dialog, erzwungene Änderung beim
  ersten Login
- Admin-Bereich: User-Verwaltung (Liste, anlegen, deaktivieren,
  Rolle ändern, Passwort zurücksetzen), AuditLog-Ansicht. Rollen-Filter
  Alle/Admins/Erfasser/„Leser"/Inaktiv; im Editor ist die Rolle `reader`
  wählbar (Hinweis, dass Messstellen-Zuordnungen entfallen), dazu für Leser
  der Schalter „Abrechnung"; Benutzer mit diesem Merkmal tragen in der Liste
  die Markierung „Abrechnung". Der Zugriffs-Knopf gilt nur für Erfasser.
- App-Shell (`components/AppShell.tsx`): Die Desktop-Sidebar ist am Viewport fixiert
  (sticky, volle Fensterhöhe) und scrollt nicht mit der Seite. Drei Zonen: fester Kopf
  (Logo, darunter die App-Version, Suche, Datumsbereich), Navigation (scrollt nur bei
  sehr niedrigem Fenster in sich) und fester Fuß mit Profilzeile (führt nach `/mehr`)
  und Abmelden. Einen eigenen Menüeintrag „Einstellungen" gibt es in der Sidebar nicht.
  Mobil steht die Version ebenfalls unter dem App-Namen im Header.
- Seitenüberschrift (`components/ui/LargeTitle.tsx`): bleibt am Desktop beim Scrollen oben
  stehen (sticky, Glas-Hintergrund), mobil nicht. Ebenso das Untermenü der Verwaltung.
  Voraussetzung: kein Vorfahre ist Scroll-Container — Seiten-Container und `<main>` nutzen
  ab `md` daher `overflow-clip` statt `overflow-hidden`/`auto`. Sitzt ein Titel nicht direkt
  im Seiten-Container (Flex-Zeile o. ä.), `sticky={false}` setzen (so auf der
  Messstellen-Detailseite, wo der Titel neben dem Umbenennen-Stift steht).
  - Der Titel ist randlos über negative Ränder (`md:-mx-7`) und setzt deshalb `md:p-7`
    am Seiten-Container voraus. Neue Seiten übernehmen das Muster der bestehenden
    (`relative min-h-full overflow-hidden bg-bg md:overflow-clip`, innen `p-4 md:p-7`).
  - Die Auswahl-Leiste der Erfassungsliste klebt am Desktop unter dem Titel
    (`md:top-[4.5rem]` in `ReadingsListPage.tsx`). Der Wert ist an die einzeilige
    Titelhöhe gekoppelt: ändert sich die Höhe von `LargeTitle`, dort nachziehen. Bricht
    der Titel bei schmalem Fenster um, kann die Leiste ihn überlappen (bekannt, offen).
  - Ein „Zurück"-Link über dem Titel (Detailseiten) bleibt nicht stehen, nur der Titel.
  - Mobil bleibt alles wie zuvor: Seiten-Container und `<main>` behalten dort
    `overflow-hidden`/`auto`, sticky Header und Tab-Leiste liegen außerhalb von `<main>`.
- Messstellen-Detailseite (`features/admin/measuring-points/MeasuringPointDetailPage.tsx`):
  - Verbrauchskurve: Summe und Durchschnitt je Einheit und Richtung (`consumptionTotals`),
    nie h mit L oder Bezug mit Einspeisung (OBIS `2.8.x`) addieren. Der Durchschnitt teilt
    durch die Zahl der Perioden: HT und NT zählen als eine, maßgeblich ist das Register mit
    den meisten Werten. Der Tooltip zeigt je Register dessen eigene Einheit.
  - Register ▸ Bearbeiten (nur Heizung): Schalter „Nachfüllbar (Lieferungen)“ je Register,
    speichert sofort, Ablehnung erscheint am Register. Bei Fernwärme nur sichtbar, wenn er
    fälschlich an ist.
- Navigation zur Abrechnung für Nicht-Admins: Erfasser und Leser mit dem Merkmal
  „Abrechnung" bekommen in der Sidebar einen Abschnitt „Abrechnung" mit dem Eintrag
  „Abrechnungskreise" und unter Einstellungen (`/mehr`, mobil der einzige Einstieg)
  dieselbe Zeile. Beide kommen aus `sectionsFor(me)` in `features/admin/adminNav.ts`.
  Admins erreichen das Modul weiterhin über „Verwaltung".
- Oberfläche der Rolle `reader` (Buchhaltung, nur lesend; `canRecord(me)` in
  `lib/permissions.ts` blendet alles Erfassende aus):
  - Navigation ohne Eintrag „Erfassen"; in der Tab-Leiste steht stattdessen
    „Auswertungen".
  - Die globale Suche führt von einem Treffer in die Erfassungsliste der
    Messstelle (`/erfassungen?mp=<id>`) statt in die Erfassungsmaske.
  - `/erfassen` leitet auf das Dashboard um.
  - Ein gescanntes QR-Etikett (`/q/:token`) führt zu den Erfassungen der
    zugeordneten Messstelle (`/erfassungen?mp={id}`, `ReaderQrRedirect`). Ist der
    Token unbekannt oder keiner Messstelle zugeordnet, geht es auf das Dashboard.
  - Auf der Erfassungsliste entfallen Bearbeiten, Löschen und Mehrfachauswahl;
    ist genau eine Messstelle gefiltert (Ziel der Suche), stehen darüber deren
    Notizen, ausschließlich lesend. Admins und Erfasser haben die Notizen
    auf ihren eigenen Seiten und sehen sie hier nicht.
  - Der Offline-Stammdaten-Snapshot wird für Leser nicht geladen.
- Reading-Liste zeigt Ersteller-Namen pro Eintrag
- QR-Scan-Workflow (Token-Verheiratung):
  - Admin erzeugt im Bereich `/qr-codes` anonyme Tokens auf Vorrat
    (8-Zeichen Crockford-Base32, z.B. `K7MP3X9F`). Tokens werden in einer
    eigenen Tabelle `qr_token` verwaltet — nicht direkt aus der MP-ID
    abgeleitet.
  - Bulk-Druck: ausgewählte Tokens werden auf einem A4-Bogen ausgedruckt.
    Zwei Layouts wählbar (gespeichert in localStorage):
    `cut-2x4` (Schnitt-Bogen 95×65 mm, 8/Bogen — Default, mit Token-Text
    und MP-Namen) und `avery-l6008` (Avery L6008-20, wetterfest, 25,4 ×
    10 mm, 7×27 = 189/Bogen). Auf den Avery-Bögen wird nur der QR als
    10×10 mm Quadrat mittig pro Etikett gedruckt — keine Token-/MP-
    Beschriftung, weil sie auf dieser Größe nur Platz kostet.
    Für den Avery-Bogen sind Margin/Pitch in mm im UI feinjustierbar
    (Override pro Layout in localStorage). Alte localStorage-Keys
    (`avery-l4731rev`, `avery-3320`) werden in `loadPrefs()` migriert
    bzw. verworfen. **Beim Drucken im Browser-Dialog** zwingend
    „Ränder: Keine" und „Skalierung: 100 %" wählen — sonst staucht
    der Browser den Inhalt und die letzte Etikettenreihe rutscht aus
    dem Druckbereich. Das Pop-up zeigt vor dem Druck einen gelben
    Hinweis-Banner mit genau diesen Einstellungen. Wichtig in
    `QrTokensPrintSheet.tsx`: `window.open` darf NICHT mit `noopener`
    aufgerufen werden — sonst gibt der Browser `null` zurück und das
    `document.write` greift nie (weiße Seite).
  - Vor Ort: Mitarbeiter scannt mit Smartphone-Kamera (oder In-App-Scanner
    `html5-qrcode`, lazy-loaded), landet auf `/erfassen?token=…`. Backend
    löst über `GET /api/v1/qr-tokens/{token}/resolve` auf:
    - zugeordnet → MP wird vorausgewählt, sofort erfassen
    - frei + Berechtigung → Assign-Modal mit MP-Dropdown
    - frei ohne Berechtigung → Hinweis "Bitte Admin um Zuordnung bitten"
    - unbekannt → "Ungültiger QR-Code"
  - Token-Endpoints (`/api/v1/qr-tokens`): Listing/Bulk-Create/Render-QR
    /Unassign/Delete sind admin-only. Der Assign-Endpoint ist auch für
    Recorder offen, deren `User.can_assign_qr_tokens=true` ist (für Reader wirkt das
    Merkmal nicht) — und nur
    für MPs, auf die der Recorder über Feature B Zugriff hat.
  - `parseScannedUrl` versteht zusätzlich das Legacy-Format `?mp=X` für
    eventuell noch existierende ausgedruckte Direkt-URL-Etiketten —
    neu wird nur noch `?token=X` ausgegeben.
  - Permissions-Policy: `camera=(self)` für Same-Origin-Kamera-Zugriff.
  - Der frühere Endpoint `GET /api/v1/measuring-points/{id}/qr` ist
    entfernt (Direkt-URL-Druck wird nicht mehr unterstützt).

## Designregeln

Verbindlich für alle Ansichten. Farbwerte stehen nur in `frontend/src/styles/index.css`.

- **Kontrast**: Text mindestens 4,5:1, hell und dunkel. Farbiger Text nutzt `text-primary-deep`,
  `text-success`, `text-warning`, `text-danger`; der leiseste Grauton für Text ist `text-tertiary`.
- **Weiße Schrift** steht nur auf `bg-*-fill` oder `bg-gradient-primary`. Das leuchtende
  `bg-primary` und `bg-gradient-brand` (Logo) sind reine Schmuckflächen ohne Text.
- **Keine festen Farben** in Komponenten (`orange-500`, Hex): jeder Wert braucht ein dunkles
  Gegenstück als Token. Ausnahme: Kamera- und Fotoansicht, immer auf Schwarz.
- **Tabellen in der Verwaltung** erst ab `xl`; darunter Karten. Neben Haupt- und Untermenü bleiben
  bei 768 px nur rund 320 px Inhalt.
- **Bedienflächen** auf dem Handy mindestens 40 px hoch.
- **Meldungen** stehen dort, wo die Aktion ausgelöst wurde, nicht am Seitenanfang.
- **Texte** deutsch und mit Umlauten, keine internen Kürzel. Englische Fehlertitel des Backends
  übersetzt `lib/problemTitles.ts`, Rollen `lib/roleLabels.ts`, das Audit-Log `auditLabels.ts`.
- **Einheiten** nie in Großbuchstaben setzen (`normal-case`): kWh, m³.
- **Seitentitel** immer über `LargeTitle` (setzt h1 und Browser-Tab).
- Keine Platzhalter für noch nicht gebaute Funktionen anzeigen.
