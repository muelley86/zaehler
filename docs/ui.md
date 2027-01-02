# UI-Anforderungen

> Ausgelagert aus CLAUDE.md, damit die Projekt-Memory schlank bleibt.


- Mobile-first (Erfassung am Zählerschrank mit dem Handy)
- Eingabe großer Touch-Targets, numerische Tastatur bei Zahlenfeldern
- Foto-Upload optional (vom Zählerstand zur Beweissicherung), bis zu 6 Fotos je Erfassung
- Plausibilitätscheck beim Speichern: neuer Wert >= letzter Wert
  (außer Rollover oder Zählerwechsel) – Warnung, nicht harter Block
- Übersicht (`features/overview/OverviewPage.tsx`, Startseite): was fällig ist, und der Weg in den Rundgang.
  Daten kommen aus `useOverview` (`GET /dashboard?granularity=month`, Zwölf-Monats-Fenster). Der Speicher
  (`overviewStore.ts`) ist mit der Zahl in der Leiste und „Erfassen“ gemeinsam, es gibt nur eine Anfrage je
  Fenster. Ohne Netz dient das Stammdaten-Abbild: Fällige und Rundgang gehen, Monatswerte fehlen. Scheitert
  `/dashboard` sonst oder gibt es kein Abbild, kommen die Messstellen aus `/measuring-points`, mit Meldung und
  „Erneut versuchen“. Speichern, „Rückgängig“, Synchronisieren sowie Ändern und Löschen unter „Erfassungen“
  laden die Übersicht neu (`refreshOverview`). Änderungen in der Verwaltung (Messstellen, Zähler, Standorte,
  Stammdaten, Import) meldet `lib/api.ts` über `lib/writeEvents.ts`; welche Pfade zählen, steht in `overviewStore.ts`.
  - **Kopf** (`DueHeader.tsx`): „3 Zähler sind fällig“, höchstens drei Orte, „Rundgang starten“. Gezählt wird die
    gefilterte Auswahl, ein Zusatz sagt das; die Zahl in der Leiste bleibt ungefiltert. Läuft heute schon ein
    Rundgang, heißt der Knopf „Rundgang fortsetzen“, daneben „Neu starten“. Er ist das einzige Gelb im Inhalt.
  - **Handy** (`DueList.tsx`): alle Messstellen nach Zählerstandort, „Ohne Standort“ und „Verrechnet“ zuletzt;
    je Zeile Name, letzte Ablesung und „Fällig“. Die sechs Filter liegen im Dialog hinter „Filter“, aktive
    stehen als entfernbare Marken darunter.
  - **Ab 768 px**: Filter inline, „Nur fällige“ und die Monatstabelle für den zentralen Zeitraum (`MonthPages.tsx`,
    gemeinsam mit „Monate“). Was fällig ist, hängt nie am Zeitraum. Liste und Tabelle stehen nie zugleich im DOM.
  - **Monatstabelle** (Regeln in `monthTable.ts`): je Messstelle eine Zeile pro Einheit und Richtung (HT und NT
    summiert, h und L nie addiert), „Verrechnet“ als letzte Gruppe ohne Lücken, Werte taggenau verteilt. Ab 100
    ohne, darunter mit einer Nachkommastelle. L ist die letzte Ablesung der Messstelle:

    | Zelle | Bedingung | Anzeige |
    |---|---|---|
    | vollständig | Wert, L am oder nach dem Monatsende | Zahl, Tönung nach Anteil am Zeilenmaximum |
    | teilweise | Wert, L vor dem Monatsende | Zahl ohne Tönung, darunter sichtbar „bis TT.MM.“ |
    | Lücke | nach L bis zum laufenden Monat, fällig | ein gestricheltes Band mit Plus über alle Monate |
    | offen | wie Lücke, nicht fällig | leer, antippbar |
    | ausstehend | nur offline erfasst | „…“ |
    | keine Daten | übrige Monate ohne Wert | Strich |
    | nicht geladen | wie keine Daten, aber die Übersicht fehlt | Strich, im Hinweistext „nicht geladen“ |
    Rechts steht die **Summe** (Σ) je Zeile. Sie zählt immer alle Monate des Zeitraums, auch solche, die keinen Platz
    haben (`MonthSpan`); angefangene Monate zählen mit. Eine Summenzeile gibt es nicht: Haupt- und Unterzähler
    zählten doppelt.
  - Antippen führt Admins und Erfasser zu `/erfassen?mp=`, Leser zu `/erfassungen?mp=` (`rowLinks.ts`).
    Leser sehen Fällige und Lücken, aber weder Rundgang noch Erfassen.
  - **Ab 1200 px** (`useIsWide`) steht rechts die Spalte `RecordColumn.tsx` mit demselben Formular wie „Erfassen“,
    darunter letzte Ablesungen und Verbrauch je Monat; Leser sehen Notizen statt des Formulars. Rundgang-Knopf
    und „Erfassen“ in der Leiste entfallen.
    - Im Formular heißt der Knopf „Speichern und weiter“, solange nach einem fälligen Zähler ein weiterer folgt.
    - `?mp=` nennt die gewählte Messstelle (`useColumnSelection.ts`). Ohne Angabe gilt die erste offene, sonst die
      erste Zeile, sonst die erste überhaupt; sie wechselt nie von selbst, solange die Seite offen ist. Blendet ein Filter die gewählte aus,
      springt die Auswahl, außer dort steht noch eine Eingabe.
    - Nach dem Speichern eines fälligen Zählers folgt der nächste offene der gefilterten Auswahl (`useDueWalk.ts`).
      Offen (`useOpenPoints.ts`) heißt fällig oder halb gespeichert, aber nicht gerade gespeichert (`savedMarks.ts`).
      Halb gespeicherte zählen überall als fällig: im Kopf, in der Leiste, in Liste, Tabelle und Auswahl.
    - `/erfassen` führt ab 1200 px hierher (`RecordRoute.tsx`), darunter zieht eine angefangene Erfassung dorthin um
      (`useMoveToRecordPage.ts`). `keepForm` erhält dabei Fotos, Zeitpunkt und eine angefangene Lieferung.
    - Die Spalte ist ein eigener Rollbereich und endet immer im Fenster (`useColumnScroll.ts`), „Speichern“ klebt
      an ihrem Ende. Scrollte sie mit dem Dokument, wären Feld und Warnung weiter unten in der Tabelle
      unerreichbar. Jede Messstelle beginnt oben.
- Erfassungen (`features/readings/ReadingsListPage.tsx`): unter 768 px Zeilen nach Tagen (`EntryList.tsx`), darüber
  eine Tabelle (`EntryTable.tsx`), nie beides im DOM. Regeln stehen in `entryItems.ts` und `entryText.ts`, Laden und
  „Zurück“ in `useEntries.ts`, Filter und Link-Parameter in `useReadingsFilters.ts`.
  - Antippen öffnet die Einzelheiten (`EntryDetails.tsx`) als Dialog, ab 1200 px in der Spalte rechts
    (`EntryColumn.tsx`, anfangs der erste Eintrag). Bearbeiten und Löschen gibt es nur dort. Verschwindet der Eintrag
    durch Filter oder Löschen, schließen sich seine Einzelheiten.
  - Die Warnung des Servers steht beim Bearbeiten im Formular („Trotzdem speichern“, „Korrigieren“) und gilt nur
    für die Werte, zu denen sie kam.
  - Am Handy liegen die Filter im Dialog hinter „Filter“ (`components/ui/FilterSheet.tsx`, auch auf der Übersicht).
  - Register ohne OBIS-Kennzahl (Wasser) heißen nach ihrer Bezeichnung, nie nach dem internen Code.
- Auswertungen (`features/analysis/AnalysisPage.tsx`, Route `/auswertungen`): drei Ansichten, in der
  Adresse als `?ansicht=`. Ohne Angabe „Monate“, sonst `verbrauch` oder `bericht`. Nur die gezeigte
  Ansicht ist eingehängt und lädt.
  - **Monate** (`MonthsView.tsx`): die Monatstabelle aus `features/overview/` mit `useOverview`. Sie zeigt die vollen
    Monate des zentralen Zeitraums (`monthsOfRange`), höchstens die letzten zwölf, unter 640 px Breite vier, und sagt
    es, wenn sie kürzt. Geladen wird trotzdem der ganze Zeitraum, für die Summe. Künftige Monate entfallen, sobald der Zeitraum begonnen hat. Liegt er im laufenden Jahresfenster,
    wird nichts nachgeladen. Bis neue Monate geladen sind, bleiben die alten stehen. Namen führen Admins zur Detailseite, alle anderen zu den Erfassungen.
  - **Verbrauch** (`ConsumptionView.tsx`): Kennzahlen mit Vergleich, Balken je Monat für eine
    Zählerart, Abweichungen über 30 %, größte Verbraucher. Je Einheit und Richtung ein eigenes Diagramm
    (`monthlyByType.ts`), nie eine gemeinsame Achse. Monate, die in der Antwort fehlen, sind „keine Daten“,
    nie 0. Jedes Diagramm hat eine Tabelle für Vorleseprogramme.
  - Beide teilen sich mit der Übersicht die sechs Filter `filters.dashboard.*` (`useDashboardFilters`);
    „Bericht“ hat eigene.
  - Scheitert das Laden, bleiben die alten Zahlen stehen; die Meldung nennt den Grund und den Zeitraum der Zahlen.
  - Der Seitentitel klebt hier nicht (`sticky={false}`), er läge über dem klebenden Tabellenkopf.
- Ansicht „Bericht“ (`features/reports/`): **kein Auto-Load**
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
  Einheit), Lesbarkeits-Hinweis ab 25 Serien. Ein Verlauf zeichnet je Diagramm höchstens die
  25 Serien mit dem größten Verbrauch (`MAX_TIMESERIES`) und sagt das; Tabelle und Export enthalten alle.
  Kommt das Ergebnis aus dem Lese-Cache, steht „Stand von …“ darüber; Berichte dürfen im Service Worker
  30 s rechnen statt 5 s (`isReportRead`). **Vergleichstabelle**:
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
  app-weiter Zeitraum-Filter, zentral im App-Rahmen und nicht auf den Seiten: ab 768 px immer in der
  Leiste links über „Übersicht“, am Handy als Zeile unter der Kopfzeile auf den Seiten, deren Inhalt ihm folgt
  (`usesDateRange` in `navItems.ts`: Erfassungen, Auswertungen, Messstellen-Detailseite; die Übersicht hat dort
  keine Monate). „Bericht“ nennt ihn bei Perioden-Preset `shared_range`; sitzungspersistent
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
- Rahmen (`components/AppShell.tsx`, Teile unter `components/shell/`): unter 768 px Kopfzeile
  oben (`MobileHeader`) und Reiter unten (`TabBar`), darüber die Leiste links (`NavRail`, 104 px,
  am Fenster fest). Die Einträge je Rolle stehen nur in `navItems.ts`. Die App-Version steht in
  der Leiste unter dem Namen und unter „Mehr“. ⌘K bzw. Strg+K öffnet die Suche.
  - **Reiter**: Übersicht, Erfassungen, Erfassen, Auswertungen, Mehr. **Leiste**: Übersicht (mit der Zahl der
    Fälligen), Erfassen (nur unter 1200 px), Erfassungen, Auswertungen, Verwaltung bzw. Abrechnung, Suchen,
    bei offenen Einträgen Synchronisierung, unten Profil („Mehr“) und Abmelden.
  - **Gescrollt wird immer das Dokument** (Ausnahme: die Spalte zum Erfassen ab 1200 px), `<main>` ist nie Scroll-Container, sonst kleben Titel
    und Leisten nicht. Klebende und feste Elemente richten sich nach `--app-header`,
    `--app-tabbar` und `--app-bottom` aus `index.css`, nie nach festen Pixelwerten.
  - **Nie `transform` oder `filter` an einem Vorfahren fester Leisten**: „Speichern“ säße sonst
    nicht mehr am Fenster. Der Seitenwechsel blendet deshalb nur `opacity` ein.
  - **Zurück** (`useGoBack`): ein Schritt im Verlauf, wenn er in der App liegt; bei direkt
    geöffneten Unterseiten zur übergeordneten Seite (`parentPath`). Neue Unterseiten mit
    abweichender Adresse dort eintragen.
  - **Scrollposition** (`useScrollRestoration`): vorwärts oben, Zurück und Neuladen an der alten
    Stelle, bei Filteränderungen kein Sprung. Gewartet wird, bis `<main>` hoch genug ist. `body`
    eignet sich dafür nicht, er ist fest 100 % hoch.
  - **Bildschirmtastatur** (`useKeyboardInset`): setzt `data-keyboard="open"` und
    `--keyboard-inset`; die Tab-Leiste verschwindet, „Speichern“ sitzt über der Tastatur.
    Gerechnet wird mit dem größeren Wert aus `innerHeight` und `clientHeight`: In der installierten App meldet iOS
    `innerHeight` beim Aufklappen kurz zu klein. Safari zeigt das nicht, also immer auch vom Startbildschirm prüfen.
    Auf iOS ab 27.3 und Android verkleinert das System die Seite selbst (`interactive-widget=resizes-content` in `index.html`),
    feste Leisten stehen beim Scrollen von allein still. Für ältere iOS-Versionen rechnet der Hook: beim schnellen Scrollen und
    beim Nachfedern bleibt der Wert stehen. **Die Seitenhöhe darf nie von `--keyboard-inset` abhängen**, sonst springt die Seite.
  - **Erfassungsliste** (`readingsListCache.ts`): Einträge und Filter stehen nach Zurück sofort
    wieder da. Nur im Arbeitsspeicher, geleert mit den übrigen Nutzer-Caches in `AuthProvider`.
- **Schrift in Eingabefeldern**: am Handy mindestens 16 px (`text-body`), sonst zoomt iOS beim Antippen hinein. Kleiner nur ab
  768 px (`text-body md:text-body-sm`). Geprüft in `components/ui/fieldFontSize.test.ts`.
- **Tippflächen**: unter 768 px mindestens 40 px hoch (`min-h-10 … md:min-h-0`), auch Links in Tabellen und
  Kontrollkästchen (Label drumherum).
- **Kopieren** nur über `useCopy` (`lib/useCopy.ts`): `navigator.clipboard` fehlt ohne HTTPS, und ein stiller
  Fehlschlag wäre bei Backup-Codes gefährlich.
- **Änderungsprotokoll**: je 200 Einträge, „Ältere Einträge laden“ holt weitere (`before_id`); die Rohdaten
  stehen zugeklappt unter „Einzelheiten“.
- Dialoge (`components/ui/Sheet.tsx`): am Handy an der Kopfzeile nach unten wegziehbar.
  Der Hintergrund wird an `html` gesperrt (`useScrollLock`), nie an `body`: sonst springt die Seite
  auf Position 0.
- `Sheet` mit `dismissible={false}` schließt nur per Knopf, nicht per Escape, Hintergrund oder
  Wegziehen: während des Speicherns (sonst geht die Fehlermeldung verloren) und bei Backup-Codes.
- **Rückfragen** (`components/ui/dialogs.ts`): `askConfirm`, `askText` und `showMessage` statt `window.confirm`,
  `prompt` und `alert`; `DialogHost` zeigt sie. Die Handlung gehört in `run`: Scheitert sie, steht der Grund im
  offenen Dialog, und man kann es erneut versuchen. Der Knopf nennt die Handlung („Löschen“), nie „OK“.
- Liegen Dialoge übereinander, gilt Escape nur dem obersten (`dialogLayers.ts`). Das Feld, das beim Öffnen den Fokus
  bekommt, trägt `data-autofocus`, nicht `autoFocus`.
- **Erfassen** (`features/recording/`): Die Adresse nennt immer, was zu sehen ist, und übersteht so das
  Neuladen nach einem App-Update. Die Seite wählt nie still eine Messstelle vor, der Stand landete
  sonst beim falschen Zähler. Ab 1200 px ersetzt die Spalte der Übersicht diese Seite.
  - **Auswahl** (`RecordPicker.tsx`): „QR-Code scannen“, Suche nach Name, Standort, Einbauort oder
    Zählernummer, Fällige zuerst.
  - **Formular** (`RecordPanel.tsx`, auf Seite und Spalte gleich): je Register der letzte Stand über dem Feld,
    darunter Verbrauch seit der letzten Ablesung bzw. Warnung („kleiner“, „mehr als das Dreifache des
    stärksten Monats“; nur Hinweis). Leere Felder werden nicht gespeichert. Zugeklappt **Zeitpunkt** („Jetzt“,
    Datum und Uhrzeit, Monatsende), **Foto** und **Notiz**. Eine angetippte Lücke bietet „Stand vom TT.MM.“ an,
    datiert aber nie selbst zurück. Die Warnung des Servers steht am Register mit „Trotzdem speichern“ und
    „Korrigieren“. Nachfüllbare Register haben den Umschalter „Stand | Lieferung“.
  - **Nach dem Speichern** 8 Sekunden „Rückgängig“ (`UndoNotice.tsx`; Zeiger und Fokus halten die Meldung,
    ein Fehlschlag bleibt stehen, ebenso der Hinweis, dass ein Stand trotz abgebrochener Verbindung
    angekommen sein kann). Lieferungen lassen sich so nicht zurücknehmen.
  - `/erfassen` setzt den Rundgang fort, ohne Rundgang zeigt es die Auswahl. `?mp=7` ist das Formular,
    `&monat=2026-12` die angetippte Lücke, `?token=` wird durch `?mp=` ersetzt. `?ansicht=liste` zeigt
    die Auswahl neben einem laufenden Rundgang, `?ansicht=abschluss` dessen Ergebnis
    (`recordAddress.ts`).
  - Der Rundgang (`round.ts`) geht die Fälligen der gefilterten Auswahl nach Hauptstandort, Standort und Name
    durch. Oben stehen „2 von 7“, Balken, „Überspringen“ und „Beenden“, am Ende der Abschluss mit
    „Übersprungene nachholen“. Er liegt mit den Entwürfen im `sessionStorage` und gilt nur am selben Tag.
    Gestartet wird er mit `writeRound(userId, startRound(ids))` und dem Wechsel zu `/erfassen`.
  - Wechsel im Rundgang ersetzen den Verlaufseintrag, damit „Zurück“ zur Übersicht führt; nur die Auswahl
    aus der Liste ist ein eigener Schritt.
  - Solange ein `token` ansteht, ist das Formular versteckt, aber eingehängt (Fotos). Automatisches
    Weitergehen verdrängt den Code nie, es wird nachgeholt, wenn er scheitert oder abgebrochen wird.
    Führt der Code zum Zähler, der gerade speichert, bleibt dieser offen. Das gilt nur für diesen Lauf
    (`saveCounts.ts`): Wer danach speichert oder ein zurückgehaltenes Feld leert, geht weiter.
  - Mit der Übersicht abgeglichen wird beim Betreten von `/erfassen` und beim Weitergehen, nie während
    ein Zähler offen ist.
- Seitenüberschrift (`components/ui/LargeTitle.tsx`): einzige Quelle der `h1`. Am Handy steht sie per
  Portal in der Kopfzeile, `headerAction` ergänzt dort einen Knopf; `trailing` und `subtitle` bleiben
  auf der Seite. Ab 768 px steht der Titel auf der Seite und bleibt beim Scrollen oben stehen.
  Sitzt er nicht direkt im Seiten-Container (Flex-Zeile o. ä.), `sticky={false}` setzen.
  - Der Titel ist randlos über negative Ränder (`md:-mx-7`) und setzt deshalb `md:p-7` am
    Seiten-Container voraus. Neue Seiten: außen `min-h-full bg-bg`, innen `p-4 md:p-7`.
  - „Zurück“-Links über dem Titel nur ab 768 px (`hidden md:inline-flex`), am Handy übernimmt
    das die Kopfzeile.
- Messstellen-Detailseite (`features/admin/measuring-points/MeasuringPointDetailPage.tsx`):
  - Je Messstelle eine eigene Instanz (`key={id}`), damit beim Wechsel über die Suche nie Daten der vorigen
    stehen bleiben. Scheitert der Verbrauch, steht dort der Fehler, nicht die alte Kurve.
  - „Zähler tauschen“ fragt Anfangsstände für die Register des **neuen** Zählers ab (`newMeterRegisters.ts`).
  - Verbrauchskurve: Summe und Durchschnitt je Einheit und Richtung (`consumptionTotals`),
    nie h mit L oder Bezug mit Einspeisung (OBIS `2.8.x`) addieren. Der Durchschnitt teilt
    durch die Zahl der Perioden: HT und NT zählen als eine, maßgeblich ist das Register mit
    den meisten Werten. Der Tooltip zeigt je Register dessen eigene Einheit.
  - Register ▸ Bearbeiten (nur Heizung): Schalter „Nachfüllbar (Lieferungen)“ je Register,
    speichert sofort, Ablehnung erscheint am Register. Bei Fernwärme nur sichtbar, wenn er
    fälschlich an ist.
- Navigation zur Abrechnung für Nicht-Admins: Erfasser und Leser mit dem Merkmal
  „Abrechnung" bekommen in der Leiste links den Eintrag „Abrechnung" (`navItems.ts`) und
  unter „Mehr" (`/mehr`, mobil der einzige Einstieg) die Zeile „Abrechnungskreise"
  (`sectionsFor(me)` in `features/admin/adminNav.ts`).
  Admins erreichen das Modul weiterhin über „Verwaltung".
- Oberfläche der Rolle `reader` (Buchhaltung, nur lesend; `canRecord(me)` in
  `lib/permissions.ts` blendet alles Erfassende aus):
  - Navigation ohne Eintrag „Erfassen"; die Tab-Leiste hat dann vier statt fünf Reiter.
  - Die globale Suche führt von einem Treffer in die Erfassungsliste der
    Messstelle (`/erfassungen?mp=<id>`) statt in die Erfassungsmaske.
  - `/erfassen` leitet auf die Übersicht um.
  - Ein gescanntes QR-Etikett (`/q/:token`) führt zu den Erfassungen der
    zugeordneten Messstelle (`/erfassungen?mp={id}`, `ReaderQrRedirect`). Ist der
    Token unbekannt oder keiner Messstelle zugeordnet, geht es auf die Übersicht.
  - In den Erfassungen entfallen Bearbeiten, Löschen und Mehrfachauswahl;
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
    `html5-qrcode`, lazy-loaded), landet auf `/erfassen?token=…` (ab 1200 px in der Spalte). Backend
    löst über `GET /api/v1/qr-tokens/{token}/resolve` auf:
    - zugeordnet → Formular dieser Messstelle, im Rundgang geht es danach beim nächsten offenen weiter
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
- **Gelb** (`bg-action` mit `text-on-action`) nur für die eine Haupthandlung: `Button
  variant="filled"` und „Erfassen“ in Tab-Leiste und Leiste. Nie für Schmuck oder Auswahl.
- **Tannengrün** (`bg-brand` mit `text-on-brand`, ruhiger `text-brand-muted`) nur für den Rahmen.
  Darauf `on-brand` setzen, damit der Fokusrahmen sichtbar ist.
- **Weiße Schrift** sonst nur auf `bg-*-fill`. Medienfarben (Strom, Wasser, Wärme) nie als Text auf
  `fill-strong`, dort reicht der Kontrast nicht. `styles/theme.test.ts` prüft die Paare.
- **Kein Glas, Verlauf oder Glanz.** Schatten (`shadow-float`) nur für Schwebendes wie Dialoge.
- **Icons** aus `lucide-react`, keine Schriftzeichen wie ▼ oder ×.
- **Keine festen Farben** in Komponenten (`orange-500`, Hex): jeder Wert braucht ein dunkles
  Gegenstück als Token. Ausnahme: Kamera- und Fotoansicht, immer auf Schwarz.
- **Verwaltung:** Die Bereiche stehen in Gruppen in `adminNav.ts`. `/admin` zeigt sie als Liste, ab 768 px
  kommt das Untermenü dazu; eine Reiterleiste gibt es nicht.
  - **Anlegen** steht neben dem Titel (`admin/_shared/CreateTitle.tsx`), am Handy als Plus in der Kopfzeile. Der
    Dialog schließt nicht durch Danebentippen oder Escape, damit Eingaben nicht verloren gehen.
  - **Löschen** von Stammdaten steht nie in der Zeile, sondern unter dem Formular im Bearbeiten-Dialog oder am Ende der
    Detailseite (`DeleteAction.tsx`). Die Rückfrage nennt den Datensatz und was mit seinen Daten geschieht.
    In der Zeile löschen nur untergeordnete Einträge ohne eigene Seite: QR-Codes, Lieferungen, Rechnungen,
    Register und Perioden der Zuordnungen.
  - Namen brechen um, statt abgeschnitten zu werden. Lange Titel stehen am Handy kleiner und zweizeilig im Kopf.
- **Seiten vor der App** (Anmelden, Passwort setzen, 2FA einrichten) teilen sich `auth/AuthFrame.tsx`.
- **Backup-Codes** gibt es nur einmal zu sehen: Das Konto wird erst nach dem Schließen neu geladen, sonst baut
  die erzwungene 2FA-Einrichtung den Dialog ab.
- **Tabellen in der Verwaltung** erst ab `xl`; darunter Karten. Neben Haupt- und Untermenü bleiben
  bei 768 px nur rund 320 px Inhalt.
- **Bedienflächen** auf dem Handy mindestens 40 px hoch. Icon-Knöpfe: `h-10 w-10 md:h-8 md:w-8`.
- **Darstellungsfehler** fängt `components/ErrorBoundary.tsx` ab: einmal im Rahmen um die Seiten (Navigation bleibt,
  ein Seitenwechsel versucht es neu), einmal in `main.tsx` um alles.
- **Abrechnungsblatt:** behält sein A4-Maß und rollt auf schmalen Bildschirmen für sich; im Druck gilt das nicht.
- **Meldungen** stehen dort, wo die Aktion ausgelöst wurde, nicht am Seitenanfang.
- **Texte** deutsch und mit Umlauten, keine internen Kürzel. Englische Fehlertitel des Backends
  übersetzt `lib/problemTitles.ts`, Rollen `lib/roleLabels.ts`, das Audit-Log `auditLabels.ts`.
- **Einheiten** nie in Großbuchstaben setzen (`normal-case`): kWh, m³.
- **Seitentitel** immer über `LargeTitle` (setzt h1 und Browser-Tab).
- Keine Platzhalter für noch nicht gebaute Funktionen anzeigen.
