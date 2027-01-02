# Neue Oberfläche „Rundgang mit Monatstabelle“ — Design

Stand: 2027-01-01 · Größe: Projekt (vier Etappen, jede einzeln auslieferbar)

Bedienbares Modell: `2027-01-01-rundgang-oberflaeche-modell.html` (im Browser öffnen,
Richtung „Kombination“). Es zeigt Aufbau, Farben und Abläufe mit erfundenen Daten. Bei
Widersprüchen gilt dieses Dokument.

**(N)** = Entscheidung des Nutzers, **(V)** = mein Vorschlag, mit dem Entwurf freizugeben.

## Absicht

Die App soll auf Handy und Rechner deutlich besser bedienbar sein und sich wie eine
installierte App anfühlen (N). Ein neues Aussehen ist gewünscht, ohne austauschbaren
KI-Stil und mit Bedienbarkeit als erstem Maßstab (N). Meine Lesart: Es geht vor allem um
das Ablesen am Zählerschrank mit dem Handy und das Prüfen am Rechner.

## Ziele

- Am Handy führt die App von einem fälligen Zähler zum nächsten.
- Am Rechner zeigt die Startseite zwölf Monate aller Zähler; Lücken lassen sich daneben
  nachtragen.
- Erfassen funktioniert auf allen Geräten gleich.
- Scrollposition, Übergänge, Zurück-Weg und Startbildschirm verhalten sich wie in einer App.

Messbar:

- 390 × 844: In „Erfassungen“ sind ohne Scrollen mindestens 6 Einträge ganz sichtbar
  (heute knapp 2).
- 390 × 844: Bei einem Zähler mit zwei Registern sind beide Felder und „Speichern“ ohne
  Scrollen sichtbar.
- Zurück führt auf ±5 px zur vorherigen Scrollposition; eine neu geöffnete Seite beginnt oben.
- Kein waagerechtes Scrollen der Seite zwischen 360 und 1920 px.

## Nicht-Ziele

- Keine neuen Rechte, Rechenregeln, Endpunkte oder Migrationen. Das Backend bleibt unverändert.
- Kein Sammelbogen für mehrere Zähler eines Orts (N): nur ein Weg zu erfassen.
- Keine Änderung an QR-Druckbögen, Rechnungsanhängen und Exporten.
- Keine inhaltliche Umgliederung der Messstellen-Detailseite und des Abrechnungsmoduls.

## Anti-Ziele

- Ein Stand landet unbemerkt beim falschen Zähler oder mit falschem Datum.
- Ein offline erfasster Stand geht verloren oder wird doppelt gesendet.
- Die Oberfläche behauptet Lücken, wo keine sind (jährlich abgelesene Zähler).
- Funktionen verschwinden, ohne dass dieses Dokument es sagt.

## Ansätze

1. **Rundgang mit Monatstabelle (gewählt, N).** Handy nach Aufgabe, Rechner nach Jahr, ein
   gemeinsamer Erfassungsbaustein. Preis: zwei verschiedene Startseiten.
2. **Nur Rundgang / nur Medienfarben / nur Jahresplan.** Verworfen: Dem Rundgang fehlt der
   Jahresüberblick, Medienfarben ist bei langer Arbeit unruhig, der Jahresplan zeigt am Handy
   zu wenig.
3. **Altes Aussehen behalten, nur Abläufe erneuern.** Verworfen (N).

Technisch: schrittweiser Umbau der vorhandenen React-Komponenten (V). Ein Neuschreiben oder
eine Komponentenbibliothek brächte Risiko für Offline, QR und Abrechnung ohne Gewinn.

## Gestaltung

- **Farben:** Tannengrün (Rahmen, Links, Auswahl), Weiß, Gelb nur für das, was als Nächstes
  dran ist (Hauptknopf, Erfassen in der Tab-Leiste, Anzahl Fälliger). Werte hell und dunkel aus
  den Klassen `.a` und `.a.dark` des Modells. Strom, Wasser und Wärme behalten eigene
  Symbolfarben. Die Regeln „mindestens 4,5:1“ und „keine festen Farben in Komponenten“ bleiben.
- **Hauptknopf:** dunkle Schrift auf Gelb. Andere Aktionen sind grau getönt oder Textlinks;
  Löschen rot.
- **Schrift:** Atkinson Hyperlegible Next, selbst gehostet über `@fontsource`, ersetzt Inter Tight
  und JetBrains Mono. Zahlen mit Tabellenziffern, Ausrichtung rechts.
- **Entfällt:** Glas, Unschärfe, Farbschleier (`PageGlows`), leuchtende Schatten, Abschnittstitel in
  Großbuchstaben. Listen sind Zeilen mit Trennlinie; Karten nur, wo etwas abgegrenzt werden muss.
- **Logo, App-Symbole, `theme-color` und Manifest-Farben** werden Tannengrün. Damit passt auch der
  Startbildschirm. Die Ausrichtung ist nicht mehr auf Hochformat festgelegt.

## Rahmen und Navigation

| Breite | Navigation | Erfassen |
|---|---|---|
| unter 768 px | Kopfzeile, Tab-Leiste unten | eigene Seite |
| 768–1199 px | Leiste links (104 px, Symbol mit Text) inkl. „Erfassen“ | eigene Seite |
| ab 1200 px | Leiste links, ohne „Erfassen“ | Spalte rechts auf der Übersicht |

- **Tab-Leiste:** Übersicht, Erfassungen, Erfassen, Auswertungen, Mehr. Leser: ohne Erfassen.
  Der Hinweis auf nicht übertragene Einträge bleibt an „Mehr“.
- **Leiste links:** Übersicht (mit Anzahl Fälliger), Erfassungen, Auswertungen, Verwaltung (Admin)
  bzw. Abrechnung (Merkmal), Suchen; bei Bedarf Synchronisierung; unten Profil mit dem Weg zu
  Einstellungen und Abmelden. Abmelden bleibt offline gesperrt.
- **Kopfzeile am Handy:** eine Zeile mit Seitentitel (das ist die h1), links „Zurück“ auf
  Unterseiten, rechts Suche, auf „Erfassen“ der QR-Scanner. Logo, Version und Benutzername
  entfallen dort; die Version steht unter „Mehr“.
- **Zurück:** einen Schritt im Verlauf, wenn er in der App liegt, sonst zur übergeordneten Seite.
- **Suche:** vorhandene globale Suche, zusätzlich ⌘K / Strg+K.
- **Zeitraum:** verlässt die Navigation und steht bei den Filtern der Seiten, die ihn nutzen
  (Erfassungen; Auswertungen ▸ Verbrauch und Bericht). Er bleibt seitenübergreifend derselbe.
  **Geändert am 02.01.2027 auf Wunsch des Nutzers:** wieder zentral im App-Rahmen, in der Leiste links über
  „Übersicht“, am Handy unter der Kopfzeile. Die Monatstabelle folgt ihm, ihr eigenes Blättern entfällt.
- **Offline- und Alter-Hinweise** bleiben, direkt unter der Kopfzeile.

### Verhalten wie eine App

- Nur das Dokument scrollt. Vorwärts beginnt oben, Zurück stellt die Position wieder her; erneutes
  Antippen des aktiven Reiters scrollt nach oben. Die Erfassungsliste behält dafür ihre
  nachgeladenen Einträge im Speicher (geleert bei Abmelden/401, wie der Dashboard-Cache).
- Seiten blenden kurz ein (höchstens 200 ms). Dialoge fahren von unten ein und lassen sich am
  Griff nach unten wegziehen. „Bewegung reduzieren“ schaltet beides ab.
- Bei offener Bildschirmtastatur ist die Tab-Leiste ausgeblendet und „Speichern“ sitzt direkt über
  der Tastatur (iOS und Android).
- Ladezustände zeigen Platzhalter in Form des Inhalts statt „Lade…“.

## Übersicht

Datenquelle auf allen Breiten: `GET /dashboard?granularity=month` mit dem Zwölf-Monats-Fenster.
Fälligkeit ausschließlich über `lib/readingDue.ts`. Offline erfasste, noch nicht übertragene
Stände zählen als abgelesen.

### Handy

- Kopfbereich: „3 Zähler sind fällig“, betroffene Orte, „Rundgang starten“. Ohne Fällige: „Alles
  abgelesen“ ohne Knopf.
- Darunter alle Messstellen nach Zählerstandort (alphabetisch, „Ohne Standort“ zuletzt), je Zeile
  Name, letzte Ablesung, fällig in Worten und Farbe. Antippen öffnet das Erfassen.
- Alle sechs heutigen Filter (Hauptstandort, Zählerstandort, Zählerart, Messstelle, Eigentümer,
  verrechnete Messstellen) hinter einem Knopf, aktive als entfernbare Marken sichtbar. Übersicht,
  Monate und Verbrauch teilen sich diese Filter.
- Leser gelangen beim Antippen zu `/erfassungen?mp=…`, wie heute bei der Suche.
- Die Zeile mit Hinweis „nur Messstellen mit Zugriff“ bleibt für Erfasser.

### Ab 768 px: Monatstabelle

- Zeilen: Messstellen nach Standort. Je Messstelle eine Zeile pro Einheit und Richtung: HT und NT
  summiert, Einspeisung als eigene Zeile, h und L nie addiert. Verrechnete Messstellen stehen in
  einer letzten Gruppe „Verrechnet“, ohne Lücken, und führen zu ihrer Detailseite.
- Spalten: zwölf Monate bis einschließlich des laufenden (V; im Modell ein Kalenderjahr). So ist die
  Tabelle im Januar nicht leer. Pfeile blättern um zwölf Monate. Der Tabellenkopf bleibt stehen.
- Zustand einer Zelle, mit L = Datum der letzten Ablesung:

  | Zustand | Bedingung | Anzeige |
  |---|---|---|
  | vollständig | Wert vorhanden, L ≥ Monatsende | Zahl, Tönung nach Anteil am Zeilenmaximum |
  | teilweise | Wert vorhanden, L vor dem Monatsende | Zahl mit „bis TT.MM.“ im Hinweistext, ohne Tönung |
  | Lücke | Monat nach L bis einschließlich des laufenden, Messstelle fällig | ein durchgehendes gestricheltes Band mit einem Plus |
  | offen | wie Lücke, aber nicht fällig | leer, antippbar |
  | keine Daten | vor der ersten Ablesung | Strich, nicht antippbar |

  Die API liefert volle Monatsgrenzen, auch wenn nur Teile abgedeckt sind; deshalb entscheidet L.
- Ein Band statt einzelner Lücken je Monat (V; im Modell noch einzeln): Eine einzige Ablesung füllt
  alles, und ein jährlich abgelesener Zähler meldet so nicht zwölf fehlende Werte.
- L gilt je Messstelle (Maximum über ihre Register, wie heute die Fälligkeit). Wird nur ein Register
  abgelesen, gilt die Messstelle als abgelesen. Das Erfassen weist deshalb vor dem Speichern auf leere
  Register hin.
- Werte ab 100 ohne, darunter mit einer Nachkommastelle; der genaue Wert steht im Hinweistext und
  für Vorleseprogramme. Die Werte sind taggenau verteilt (interpoliert); eine Fußzeile sagt das.
- Überschrift: „3 Zähler sind fällig“. Filter und „Nur fällige“ daneben.

### Ab 1200 px: Spalte rechts

Gewählte Messstelle (anfangs die erste fällige, sonst die erste): Erfassen, die letzten fünf
Ablesungen, Verbrauch je Monat, Link zur Detailseite (Admin). Leser sehen die Spalte ohne
Erfassen, dafür mit den Notizen. Die Auswahl steht als `?mp=` in der Adresse; `/erfassen?mp=…`
und QR-Links landen ab 1200 px hier.

## Erfassen

Ein Baustein für Seite und Spalte. Er übernimmt alle heutigen Fähigkeiten:

1. Kopf: Symbol, Name, Ort, Einbauort, letzte Ablesung. Hinweis zum Wandlerfaktor und Notizen der
   Messstelle, wenn vorhanden.
2. Je aktivem Register: letzter Stand groß über dem Eingabefeld, Ziffer unter Ziffer, mit Einheit
   und Datum, „ausstehend“ bei Offline-Werten. Leere Felder werden nicht gespeichert; sobald ein anderes
   Feld ausgefüllt ist, steht dort „bleibt ohne neuen Stand“. Das hält nicht auf.
3. Sofortmeldung unter dem Feld: Verbrauch seit der letzten Ablesung, mal Wandlerfaktor; Warnung bei
   kleinerem Stand (nicht bei nachfüllbaren Registern) und bei auffällig
   hohem Verbrauch (V; nur Hinweis, kein Halt): je Tag mehr als das Dreifache des stärksten Monats im
   Zwölf-Monats-Fenster desselben Registers. Der stärkste Monat als Maßstab vermeidet Fehlalarm im
   Winter. Quelle ist die Dashboard-Antwort; fehlt sie offline oder gibt es unter drei Monatswerte,
   entfällt der Hinweis.
4. Drei eingeklappte Zeilen: **Zeitpunkt** („Jetzt“), **Foto** (bis zu 6, Kamera oder Galerie),
   **Notiz**. Zeitpunkt bietet Datum mit Uhrzeit oder „Monatsende“.
5. „Speichern“ bzw. im Rundgang „Speichern und weiter“.

- **Lücke angetippt:** Der Zeitpunkt bleibt „Jetzt“, daneben steht ein Knopf „Stand vom 30.11.“.
  Nie automatisch rückdatieren: Ein heutiger Stand mit altem Datum wäre ein unbemerkter Fehler,
  während ein heutiger Stand die Lücke auch füllt.
- **Warnung des Servers** erscheint im Formular mit „Trotzdem speichern“ und „Korrigieren“ statt als
  Browserfenster. Die Prüfung beim Server bleibt maßgeblich.
- **Lieferungen** (nachfüllbare Register): Umschalter „Stand | Lieferung“ wie heute.
- **Nach dem Speichern:** Meldung mit „Rückgängig“ für 8 Sekunden. Online löscht das die gerade
  angelegten Einträge (`DELETE /readings/{id}`, für Erfasser innerhalb von 24 Stunden erlaubt; beides
  steht im Audit-Log), offline entfernt es sie aus der Warteschlange. Sind sie inzwischen übertragen
  oder scheitert das Löschen, sagt die Meldung das. Für Lieferungen gibt es kein Rückgängig.
- Teilweise gespeicherte Register, Fotofehler und volle Warteschlange behalten ihr heutiges Verhalten.

### Rundgang

- „Rundgang starten“ legt die Reihenfolge fest: alle fälligen Messstellen nach Hauptstandort,
  Standort, Name. Gesetzte Filter begrenzen ihn.
- Oben „2 von 7“ mit Balken. „Überspringen“ geht weiter, „Beenden“ verlässt den Rundgang.
- Ein QR-Scan öffnet den gescannten Zähler; danach geht der Rundgang beim nächsten offenen weiter.
  Ohne Verbindung lässt sich ein Code wie heute nur auflösen, wenn er schon einmal gescannt wurde;
  sonst sagt die Meldung das und bietet die Liste an. Mehr bräuchte das Backend.
- Reihenfolge, Stand und angefangene Eingaben liegen im `sessionStorage`, je Benutzer. Ein Neuladen
  (etwa nach der Kamera) setzt fort; Fotos gehen dabei wie heute verloren. Abmelden löscht ihn.
- Abschluss: „4 gespeichert, 1 übersprungen“, mit Knopf für die übersprungenen.
- Funktioniert offline mit dem vorhandenen Stammdaten-Abbild, das auch offline erfasste Stände ihrer
  Messstelle zuordnet.
- Ab 1200 px läuft derselbe Ablauf in der rechten Spalte, ohne eigenen Start: Nach dem Speichern
  eines fälligen Zählers wird der nächste fällige gewählt.
- „Erfassen“ in der Tab-Leiste setzt einen laufenden Rundgang fort, sonst öffnet es die Auswahl:
  QR-Scanner, Suche und Liste, fällige zuerst.

## Erfassungen

- Handy: eine Zeile je Eintrag (Symbol, Messstelle mit Register, Ort und Datum, Stand, Verbrauch),
  nach Tagen gruppiert. Antippen öffnet die Details von unten: alle Angaben, Ersteller, Fotos,
  Bearbeiten, Löschen gemäß Rechten.
- Ab 768 px: Tabelle mit Datum, Messstelle, Ort, Stand, Verbrauch, Erfasst von; Details ab 1200 px in
  einer Spalte rechts, darunter als Dialog.
- Suche und Filter in einer Zeile; am Handy öffnen Filter von unten, aktive stehen als entfernbare
  Marken darunter. Mehrfachauswahl, Sammellöschen, CSV, Lieferungen und Nachladen bleiben.

## Auswertungen

Drei Ansichten unter `/auswertungen?ansicht=…`:

- **Monate** (Standard): die Monatstabelle. Am Handy vier Monate mit Blättern in Viererschritten.
- **Verbrauch:** Inhalt der heutigen Dashboard-Kacheln: Verbrauch im Zeitraum mit Vergleich, Balken je
  Monat für die gewählte Zählerart, Abweichungen über 30 %, größte Verbraucher.
- **Bericht:** die heutige Auswertungsseite mit gespeicherten Auswertungen, unverändert im Ablauf.

Die frei verschiebbaren Kacheln entfallen (N). Spalte und Endpunkt `dashboard-layout` bleiben im
Backend ungenutzt; ihr Abbau ist eine eigene, spätere Änderung (V).

## Verwaltung, Abrechnung, Mehr, Anmeldung

- **Handy:** Die Reiterleiste entfällt. `/admin` ist eine gruppierte Liste mit vollen Namen:
  *Haus* (Messstellen, Zählerstandorte, Hauptstandorte, Verrechnete Messstellen), *Personen und
  Verträge* (Eigentümer, Mieter, Lieferanten), *Abrechnung* (Abrechnungskreise), *System* (Benutzer,
  QR-Codes, Import, Änderungsprotokoll, Sicherung).
- **Ab 768 px:** Untermenü mit denselben Gruppen. Quelle bleibt `adminNav.ts`.
- „Anlegen“ steht als Knopf neben dem Titel statt als eigener Block. Listen werden Zeilen; Tabellen wie
  bisher erst ab 1280 px. Löschen wandert aus den Zeilen in Detailseite oder Bearbeiten-Dialog.
- Detailseiten, Abrechnung, Synchronisierung, Anmeldung, Passwort und 2FA erhalten das neue Aussehen
  bei gleichem Inhalt und Ablauf.
- **Mehr:** Verwaltung bzw. Abrechnung, Darstellung, Filter merken, Synchronisierung, Passwort, 2FA,
  Abmelden, Version, Installationshinweis. „Auswertungen“ entfällt dort.
- Die übrigen Browser-Rückfragen werden durch einen gemeinsamen Dialog ersetzt.

## Rollen

| | Admin | Erfasser | Leser |
|---|---|---|---|
| Übersicht | alle | zugeordnete | alle, ohne Erfassen und Rundgang |
| Fällige, Lücken | ja | ja | sichtbar, Lücken nicht antippbar |
| `/erfassen`, QR | ja | ja | Umleitung wie heute |
| Abrechnung | über Verwaltung | mit Merkmal | mit Merkmal |

Die Rechte prüft weiterhin das Backend; 404 statt 403 bleibt.

## Umsetzung

Etappen, jede ein eigener Pull Request mit grünen Tests und lauffähiger App:

1. **Aussehen und Rahmen:** Farben, Schrift, Grundbausteine, Navigation, Kopfzeile, Scrollen,
   Übergänge, Dialoge, Symbole. Übersicht und Erfassen noch mit heutigem Inhalt; der Zeitraum steht
   bis Etappe 2 auch auf der bisherigen Übersicht.
2. **Erfassen, Rundgang, Übersicht**, Monatstabelle und die Ansichten „Monate“ und „Verbrauch“.
   Die Kacheln entfallen erst hier, damit nie eine Angabe fehlt.
3. **Erfassungen und Bericht.**
4. **Verwaltung, Abrechnung, Mehr, Anmeldung,** Browser-Rückfragen, Aufräumen.

- Zellzustände, Monatsfenster, Rundgangsfolge und Zeilensummen sind reine Funktionen mit eigenen Tests.
- `RecordReadingPage.tsx` (1304 Zeilen) und `ReadingsListPage.tsx` (1628) werden in ihrer Etappe nach
  Aufgaben zerlegt; neue Dateien höchstens 400 Zeilen. Andere große Dateien nur, soweit berührt.
- Testabdeckung mindestens 80 %. Tests zu Offline, Rechten und Plausibilität behalten ihre Aussage;
  geändert wird nur, wie sie die Oberfläche ansprechen.
- Jede Etappe wird bei 375, 390, 768, 1200 und 1440 px hell und dunkel angesehen, der Erfassungsweg
  offline und mit Tastatur durchlaufen. Vor Etappe 2 prüft der Nutzer auf einem echten Handy.
- `docs/ui.md` (Designregeln, App-Shell, Dashboard, Auswertungen) wird je Etappe nachgeführt.

## Dem Bauenden überlassen

Dateischnitt, Aufbau der Komponenten, genaue Abstände und Übergänge im Rahmen des Modells, Technik der
Tastaturerkennung und der Scroll-Wiederherstellung.
