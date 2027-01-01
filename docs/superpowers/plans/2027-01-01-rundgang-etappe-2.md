# Rundgang-Oberfläche, Etappe 2: Erfassen, Rundgang, Übersicht — Umsetzungsplan

> **Für ausführende Agenten:** ERFORDERLICHER SKILL: superpowers:subagent-driven-development oder
> superpowers:executing-plans, Aufgabe für Aufgabe. Schritte sind abhakbar (`- [ ]`).

**Ziel:** Am Handy führt die App von einem fälligen Zähler zum nächsten, am Rechner zeigt die Übersicht
zwölf Monate aller Zähler, und Erfassen ist überall derselbe Baustein.

**Architektur:** Regeln (Monatsfenster, Zellzustände, Rundgangsfolge) sind reine Funktionen. Eine gemeinsame
Datenquelle (`overviewStore`) speist Übersicht, Ansicht „Monate“ und die Anzahl in der Leiste.
`RecordReadingPage.tsx` wird in Speicherlogik, Formular und Seite zerlegt; `RecordPanel` läuft auf der Seite
und ab 1200 px in der Spalte. Die gewählte Messstelle steht immer als `?mp=` in der Adresse.

**Technik:** React 19, react-router 8, Tailwind 4, Recharts (nur Ansicht „Verbrauch“), IndexedDB (`idb`), Vitest/RTL/MSW.

**Spec:** `docs/superpowers/specs/2027-01-01-rundgang-oberflaeche-design.md`, Abschnitte Übersicht, Erfassen,
Auswertungen, Rollen. Sie gilt vor dem Modell daneben.

**Voraussetzung:** Die Prüfung der Etappe 1 (v2.101.0) auf einem echten Handy durch den Nutzer ist erledigt.

## Global Constraints

- Backend, Endpunkte, Rechte und Rechenregeln bleiben unverändert. Keine Migration.
- Werte gehen als Decimal-String an den Server (`parseDe`), nie als `number`. `Number` nur für die Anzeige.
- Fälligkeit ausschließlich über `lib/readingDue.ts`. Ohne aktives Register ist eine Messstelle nie fällig.
- Nie automatisch rückdatieren. Die Plausibilitätsprüfung des Servers bleibt maßgeblich; Offline-Einträge gehen
  weiter mit `acknowledgeWarnings: false` in die Warteschlange.
- Breiten: unter 768 px Handy, 768–1199 px Leiste mit „Erfassen“, ab 1200 px Spalte rechts ohne „Erfassen“.
- Gelb (`bg-action`) nur: Hauptknopf, „Erfassen“ in Tab-Leiste und Leiste, Anzahl Fälliger.
- Text mindestens 4,5:1, hell und dunkel; keine festen Farben; Medienfarben nie auf `fill-strong`.
- Bedienflächen am Handy mindestens 40 px. Kein `transform`/`filter` an Vorfahren fester Leisten. Kein Lookbehind in Regex.
- Jeder Lade- und Fehlerzustand zeigt `LargeTitle`. Nur das Dokument scrollt, und nie waagerecht.
- Kein `any`, kein `as` ohne Begründung; neue Dateien höchstens 400 Zeilen, Funktionen unter 50; Abdeckung mindestens 80 %.
- Tests zu Offline, Rechten und Plausibilität behalten ihre Aussage; geändert wird nur, wie sie die Oberfläche ansprechen.
- Commits nach Conventional Commits, Autor ist der Nutzer, kein Hinweis auf Claude.
- Vor jeder Oberflächenänderung `~/.claude/skills/impeccable/reference/craft-floor.md` und `docs/ui.md` lesen.

Alle Befehle in `frontend/`, `pnpm` ist lokal nicht installiert. **Gesamtprüfung** vor jedem Commit (erwartet: ohne Fehler;
Ausgangslage 125 Dateien, 1133 Tests grün, 6 alte ESLint-Warnungen). Die vier Befehle dürfen parallel laufen:

```bash
TZ=Europe/Berlin node_modules/.bin/vitest run
node_modules/.bin/tsc -b --noEmit
node_modules/.bin/eslint .
node_modules/.bin/prettier "src/**/*.{ts,tsx,css}" "*.{ts,js}" --check
```

## Entscheidungen, die die Spec offenlässt

1. **Angefangene Eingaben** werden auch außerhalb des Rundgangs gemerkt. Das schließt die bekannte Lücke, dass ein App-Update
   getippte Werte löscht. Sie gelten nur am selben Kalendertag: Ein Wert von gestern würde sonst mit „Jetzt“ gespeichert.
2. **„Jetzt“** wird beim Speichern bestimmt, nicht beim Öffnen des Formulars.
3. **Lücke angetippt:** Der Knopf nennt das Ende des letzten abgeschlossenen Monats im Band. Andere Monate gehen über „Zeitpunkt“.
   Liegt nur der laufende Monat im Band, gibt es keinen Knopf.
4. **Offline erfasst:** Monate zwischen der letzten Ablesung am Server und dem ausstehenden Stand zeigen „…“ mit dem Hinweistext
   „Offline erfasst, noch nicht übertragen“. Ein Strich hieße fälschlich „keine Daten“.
5. **Nie abgelesen oder neuer Zähler ohne Stand:** Das Band beginnt nach dem letzten Monat mit Wert, sonst im laufenden Monat.
6. **768–1199 px** bekommt „Rundgang starten“ neben der Überschrift, weil Erfassen dort eine eigene Seite ist.
7. **Filter** teilen sich Übersicht, Monate und Verbrauch über die vorhandenen Schlüssel `filters.dashboard.*`. Ist „Filter merken“
   aus, gelten sie wie heute nur bis zum Verlassen der Seite.
8. **Fälligenzahl in der Leiste** zählt ungefiltert, die Überschrift der Übersicht gefiltert. Aktive Filter stehen daneben.

## Bewusst nicht in dieser Etappe

- Erfassungsliste und Inhalt des Berichts (Etappe 3), Verwaltung und übrige Browser-Rückfragen (Etappe 4).
- `dashboard-layout` bleibt im Backend ungenutzt stehen. `@dnd-kit` bleibt, `PositionsList` nutzt es.

## Review Focus

1. Zähler getauscht, neuer noch ohne Stand: alte Werte bleiben sichtbar, das Band beginnt danach (Aufgabe 1).
2. Eingabe von gestern, Tab über Nacht offen: Der Wert erscheint nicht mehr und wird nie mit heutigem Datum gespeichert (Aufgabe 4).
3. „Rückgängig“, während der Eintrag schon übertragen wird: Die App behauptet nicht, er sei gelöscht (Aufgabe 3).
4. Messstelle im Rundgang wurde inzwischen von jemand anderem abgelesen oder entzogen: Der Rundgang überspringt sie ohne Fehler (Aufgabe 7).
5. Tablet wird beim Tippen gedreht und überschreitet 1200 px: Messstelle und Eingabe bleiben (Aufgabe 11).

## Dateien

| Datei (unter `src/`) | Aufgabe |
|---|---|
| `features/overview/monthWindow.ts`, `monthTable.ts`, `dueOrder.ts` (neu) | reine Regeln |
| `features/overview/overviewStore.ts`, `useOverview.ts`, `snapshotItems.ts` (neu) | gemeinsame Daten, offline |
| `features/overview/MonthTable.tsx` (neu) | Tabelle für Übersicht und „Monate“ |
| `features/overview/OverviewPage.tsx`, `DueList.tsx`, `RecordColumn.tsx` (neu) | Startseite |
| `features/recording/saveReadings.ts`, `undoSave.ts`, `recordDraft.ts`, `round.ts`, `usageHint.ts` (neu) | Logik ohne React |
| `features/recording/useRecordData.ts`, `useQrToken.ts` (neu) | Messstelle, Stände, QR-Code |
| `features/recording/RecordPanel.tsx`, `ReadingsForm.tsx`, `RegisterField.tsx`, `ReadingTimeField.tsx`, `PhotoPicker.tsx`, `DeliveryForm.tsx`, `SaveBar.tsx`, `UndoNotice.tsx` (neu) | Erfassungsbaustein |
| `features/recording/RecordPage.tsx`, `RecordPicker.tsx`, `RoundBar.tsx`, `RoundSummary.tsx` (neu) | Seite „Erfassen“ |
| `features/analysis/AnalysisPage.tsx`, `ConsumptionView.tsx`, `MonthsView.tsx`, `TypeMonthBars.tsx`, `monthlyByType.ts` (neu) | Auswertungen |
| `lib/offline/outbox.ts`, `lib/offline/syncEngine.ts` | Zurücknehmen ohne Wettlauf |
| `components/shell/navItems.ts`, `NavRail.tsx`, `App.tsx`, `features/auth/AuthProvider.tsx` | Einbindung |
| gelöscht: `features/readings/RecordReadingPage.tsx`, `features/dashboard/{DashboardPage,DashboardTile,dashboardLayout,useDashboardLayout}` samt Tests | |

`features/dashboard/` behält Filter, Kennzahlen, `KpiTiles`, `DeviationsCard`, `TopConsumers` und `useDashboardData` für „Verbrauch“.

---

### Task 1: Regeln der Monatstabelle

**Files:** Create `src/features/overview/{monthWindow,monthTable,dueOrder}.ts` und je `.test.ts`.

**Interfaces:** Produces:

```ts
export interface MonthWindow { from: string; to: string; months: string[] } // Tage 'YYYY-MM-DD', Monate 'YYYY-MM'
export function monthWindow(now: Date, endOffset?: number): MonthWindow;     // 12 Monate; 0 = bis laufender Monat, -12 = davor
export function phonePage(page: number): { endOffset: number; start: number; end: number }; // 0 = jüngste vier Monate

export type OverviewItem = DashboardMeasuringPoint & { pending_reading_at: string | null };
export type CellState = 'full' | 'partial' | 'gap' | 'open' | 'pending' | 'none';
export interface MonthCell { month: string; state: CellState; value: number | null; share: number | null }
export interface MonthRow {
  key: string; mpId: number; virtual: boolean; name: string; type: MeterType; unit: string;
  direction: FlowDirection; due: boolean; lastReadingAt: string | null;
  gapMonth: string | null; // letzter abgeschlossener Monat im Band oder in den offenen Zellen
  cells: MonthCell[];
}
export interface MonthGroup { key: string; label: string; rows: MonthRow[] }
export function buildMonthGroups(items: OverviewItem[], virtual: DashboardVirtualMeasuringPoint[], months: string[], now: Date): MonthGroup[];
export function formatCell(value: number): string;

export function isItemDue(item: OverviewItem, now: Date): boolean;       // jüngeres von last_reading_at und pending_reading_at
export function dueInRoundOrder(items: OverviewItem[], now: Date): OverviewItem[];
```

- [ ] **Step 1: Fehlschlagende Tests.** Uhr fest auf `2027-01-15T12:00` (Europe/Berlin), Fixtures aus `features/dashboard/testFixtures.ts`.

```ts
// monthWindow
'zwölf Monate bis zum laufenden'     // from 2026-02-01, to 2027-01-31, months[0] '2026-02', months[11] '2027-01'
'blättert um zwölf Monate'           // endOffset -12 → to 2026-01-31
'Viererschritte am Handy'            // phonePage(0) {0, 8, 12}; (2) {0, 0, 4}; (3) {-12, 8, 12}
// monthTable, L = letzte Ablesung
'vollständig, wenn L am Monatsende oder später liegt' // L 2026-12-31T23:59:59 lokal → Dezember 'full'
'teilweise, wenn L im Monat liegt'                    // L 12.12. → Dezember 'partial', share null
'Lücke bis zum laufenden Monat, wenn fällig'          // L 30.11., Intervall 35 → Dez, Jan 'gap', gapMonth '2026-12'
'offen, wenn nicht fällig'                            // L 30.11., Intervall 365 → Dez, Jan 'open'
'keine Daten vor der ersten Ablesung'                 // 'none'
'nur der laufende Monat fehlt: kein Monatsende'       // gapMonth null
'nie abgelesen: Band nur im laufenden Monat'          // elf 'none', ein 'gap'
'neuer Zähler ohne Stand: Band nach dem letzten Wert' // L null, Werte bis Okt → Okt 'full', Nov–Jan 'gap'
'kein aktives Register: nie Lücke, nie offen'         // registers [] → Monate nach L 'none'
'ausstehender Offline-Stand'                          // Server-L 30.11., pending 10.01. → Dez, Jan 'pending', due false
'HT und NT eine Zeile, Einspeisung eigene'            // 1.8.1 100 + 1.8.2 50 → 150 kWh; 2.8.0 → direction 'einspeisung'
'h und L nie addiert'                                 // zwei Zeilen
'Tönung ist der Anteil am Zeilenmaximum'              // 50 von 200 → share 0.25; negativer Wert → 0
'Gruppen alphabetisch, „Ohne Standort“ und dann „Verrechnet“ zuletzt'
'verrechnete Zeile ohne Lücken'                       // nur 'full' oder 'none', due false
'formatCell'                                          // 1234.5 → '1.235'; 12.34 → '12,3'; -5 → '-5,0'
// dueOrder
'fällige nach Hauptstandort, Standort, Name; ohne Angabe zuletzt'
'Offline-Stand zählt als abgelesen'
```

- [ ] **Step 2:** `node_modules/.bin/vitest run src/features/overview` → FAIL (Module fehlen).
- [ ] **Step 3: Umsetzen.** L als lokales Datum. Zeilen entstehen aus `registers` und `consumption` gemeinsam, damit nie abgelesene Zähler
  erscheinen. Richtung: `obis_code.startsWith('2.8.')` → Einspeisung (wie `MeasuringPointDetailPage.tsx:1229`). Sortieren mit `localeCompare(…, 'de')`.
- [ ] **Step 4:** → PASS. Gesamtprüfung, `git commit -m "feat(frontend): Regeln für Monatstabelle und Rundgangsfolge"`.

---

### Task 2: Gemeinsame Daten und Anzahl Fälliger

**Files:** Create `src/features/overview/{overviewStore,useOverview,snapshotItems}.ts` (+ Tests). Modify `src/components/shell/NavRail.tsx` (+ Test),
`src/features/auth/AuthProvider.tsx` (+ Test).

**Interfaces:** Consumes Aufgabe 1. Produces:

```ts
export interface Overview {
  items: OverviewItem[] | null; virtualItems: DashboardVirtualMeasuringPoint[]; partial: boolean;
  servedAt: Date | null; fromCache: boolean; refreshing: boolean; error: string | null;
  /** true: nur Stammdaten-Abbild, keine Verbräuche. */ snapshotOnly: boolean;
  retry: () => void;
}
export function useOverview(window: MonthWindow, enabled?: boolean): Overview;
export function refreshOverview(): Promise<void>;  // nach Speichern, Rückgängig und SYNCED_EVENT
export function clearOverview(): void;
export function itemsFromSnapshot(snapshot: MasterDataSnapshot): OverviewItem[]; // ohne consumption und totals
export function useDueCount(enabled: boolean): number;
```

- [ ] **Step 1: Fehlschlagende Tests:**

```ts
'zwei Nutzer desselben Fensters lösen eine Anfrage aus'
'fragt granularity=month mit from_at und to_at des Fensters ab'
'zeigt beim Blättern den gemerkten Stand sofort und lädt nach'
'refreshOverview lädt neu, ohne die alten Zahlen wegzunehmen'
'lädt nach SYNCED_EVENT neu'
'offline ohne Zwischenspeicher: Stammdaten-Abbild, snapshotOnly true'
'offline ohne Abbild: Fehlermeldung, retry versucht es erneut'
'offener Offline-Stand setzt pending_reading_at seiner Messstelle'   // Register → Messstelle über das Abbild
'abgelehnter Offline-Stand zählt nicht als abgelesen'                // status 'error' (latestPendingByRegister filtert)
'clearOverview verwirft auch die Antwort einer laufenden Anfrage'    // anderer Benutzer am selben Gerät
'Abmelden leert die Übersicht'                                       // AuthProvider.test.tsx
'Leiste zeigt die Anzahl Fälliger an „Übersicht“, bei null keine'    // Name des Links: „Übersicht, 3 fällig“
'unter 768 px fragt die Leiste nichts ab'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Modul-Speicher mit `useSyncExternalStore`, höchstens drei Fenster, gleichzeitige Anfragen zusammengelegt, Neuladen beim
  Einhängen nur, wenn der Stand älter als 30 s ist. `clearOverview` in `purgeUserCaches` aufrufen. `useDueCount` nutzt
  `monthWindow(new Date())`; `NavRail` übergibt `useIsDesktop()`. Anzahl als gelbe Marke (`bg-action text-on-action`).
  Bestehende Tests mit `DESKTOP_QUERY` und `AppShell` brauchen einen `/dashboard`-Handler.
- [ ] **Step 4:** → PASS. Gesamtprüfung, `git commit -m "feat(frontend): gemeinsame Übersichtsdaten und Anzahl Fälliger"`.

---

### Task 3: Offline-Einträge sicher zurücknehmen

Heute sendet ein laufender Sync auch Einträge, die nach dem Einlesen der Warteschlange gelöscht wurden: `postReading` prüft nicht, ob es sie noch gibt.

**Files:** Modify `src/lib/offline/outbox.ts`, `src/lib/offline/syncEngine.ts` (+ beide Tests).

**Interfaces:** Produces:

```ts
export interface EnqueueResult { photosDropped: boolean; itemIds: string[] } // Reihenfolge wie readings
/** Zählt den Sendeversuch; false, wenn der Eintrag weg ist. Lesen und Schreiben in einer Transaktion. */
export function claimItem(id: string): Promise<boolean>;
/** Löscht nur nie gesendete Einträge (pending, attempts 0) samt verwaister Fotos. */
export function withdrawItems(ids: string[]): Promise<{ withdrawn: string[]; tooLate: string[] }>;
```

- [ ] **Step 1: Fehlschlagende Tests:**

```ts
'enqueueGroup nennt die Kennungen'
'withdrawItems entfernt ungesendete Einträge und ihre Fotos'
'withdrawItems lässt Fotos stehen, solange ein Eintrag der Gruppe bleibt'
'withdrawItems meldet gesendete und verschwundene Einträge als zu spät'
'Sync sendet einen während des Laufs zurückgenommenen Eintrag nicht' // zwei Einträge; im POST des ersten den zweiten zurücknehmen → ein POST
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** In `postReading` ersetzt `claimItem` das `updateItem(… attempts + 1)`; bei `false` weiter mit dem nächsten Eintrag,
  ohne Erfolg oder Konflikt zu zählen.
- [ ] **Step 4:** → PASS. Gesamtprüfung, `git commit -m "fix(frontend): zurückgenommene Offline-Einträge werden nicht mehr gesendet"`.

---

### Task 4: Erfassen zerlegen, Speicherlogik herauslösen

Sichtbar ändert sich nichts außer den gemerkten Eingaben.

**Files:** Create `src/features/recording/{saveReadings,undoSave,recordDraft}.ts` (+ Tests), `useRecordData.ts` (+ Test), `PhotoPicker.tsx`,
`DeliveryForm.tsx`, `SaveBar.tsx`, `ReadingsForm.tsx`, `RegisterField.tsx`, `RecordPage.tsx`. Verschieben: `readings/RecordReadingPage.test.tsx` →
`recording/RecordPage.test.tsx`. Delete `readings/RecordReadingPage.tsx`. Modify `App.tsx`, `AuthProvider.tsx`.

**Interfaces:** Consumes Aufgabe 3. Produces:

```ts
export interface ReadingEntry { registerId: number; label: string; obisCode: string; unit: string; value: string } // value aus parseDe
export interface SaveInput {
  userId: number; mpName: string; entries: ReadingEntry[]; readingAt: string; note: string | null; photos: File[];
  acknowledged: ReadonlySet<number>;              // Register mit „Trotzdem speichern“
  lastKnown: ReadonlyMap<number, string | null>;  // Prüfung gegen den letzten Stand, wenn der Server fehlt
}
export interface SaveOutcome {
  saved: { registerId: number; readingId: number }[];
  queued: { registerId: number; itemId: string }[];
  warnings: { registerId: number; text: string }[];       // nicht gespeichert, wartet auf Entscheidung
  failure: { registerId: number; text: string } | null;   // bricht ab; spätere Register bleiben ungesendet
  photoCount: number; photoWarning: string | null;
}
export function saveReadings(input: SaveInput): Promise<SaveOutcome>;
export function undoSave(saved: { readingIds: number[]; itemIds: string[] }): Promise<{ removed: number; failed: number }>;

export type ReadingTime = { kind: 'now' } | { kind: 'at'; input: string } | { kind: 'monthEnd'; month: string };
export interface RecordDraft { values: Record<number, string>; time: ReadingTime; note: string }
export function readDraft(userId: number, mpId: number, today: string): RecordDraft | null;
export function writeDraft(userId: number, mpId: number, draft: RecordDraft, today: string): void; // leer → löschen
export function clearRecordSession(userId: number): void;  // Entwürfe und Rundgang
/** Lädt Messstellen und nur die Stände der gewählten; mischt Offline-Werte ein. */
export function useRecordData(mpId: number | null): RecordData;
export interface RecordData {
  points: MeasuringPointRead[] | null; error: string | null; servedAt: Date | null; fromCache: boolean;
  states: ReadonlyMap<number, RegisterStateRead>; pendingRegisterIds: ReadonlySet<number>; reloadStates: () => void;
}
```

- [ ] **Step 1: Fehlschlagende Tests:**

```ts
// saveReadings (MSW, fake-indexeddb)
'speichert alle Register und lädt Fotos an jeden Stand'
'Warnung hält nur ihr Register zurück, die übrigen werden gespeichert'
'bestätigtes Register geht mit acknowledge_warnings true'
'Fehler bricht ab und nennt, was schon gespeichert ist'
'Netz weg nach dem ersten Register: Rest mit Fotos in die Warteschlange'
'offline unter dem letzten Stand: Warnung statt Warteschlange, nach Bestätigung eingereiht mit acknowledgeWarnings false'
'volle Warteschlange: Stände gesichert, Hinweis zu den Fotos'
// undoSave
'löscht online je Stand und offline aus der Warteschlange'
'404 beim Löschen gilt als entfernt, 403 und Netzfehler als gescheitert'
'schon gesendeter Offline-Eintrag gilt als gescheitert'
// recordDraft
'merkt Werte, Zeitpunkt und Notiz je Messstelle und Benutzer'
'verwirft Eingaben von gestern'
'unlesbarer Speicher ergibt null'
'Abmelden löscht Entwürfe'                       // AuthProvider.test.tsx
// useRecordData
'lädt nur die Stände der gewählten Messstelle'
'ohne Netz und Zwischenspeicher kommen Stände aus dem Abbild'
// RecordPage.test.tsx
'stellt getippte Werte nach dem Neuladen wieder her'
'löscht den Entwurf eines gespeicherten Registers'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Abläufe aus `RecordReadingPage.tsx` übernehmen: `enqueueRemaining`, `uploadPhotos`, `saveOne`, Hinweistexte wörtlich.
  `window.confirm` entfällt in der Logik; bis Aufgabe 5 fragt das Formular damit `warnings` ab und ruft `saveReadings` ein zweites Mal
  nur mit den bestätigten Registern. Fotos werden nicht gemerkt (wie heute). `useRecordData` übernimmt Fehlertexte und `SYNCED_EVENT`.
- [ ] **Step 4:** → PASS; alle 23 Tests aus der verschobenen Datei grün mit unveränderter Aussage. Gesamtprüfung,
  `git commit -m "refactor(frontend): Erfassen zerlegt, angefangene Eingaben bleiben erhalten"`.

---

### Task 5: Neues Erfassungsformular

**Files:** Create `src/features/recording/{RecordPanel,ReadingTimeField}.tsx`, `usageHint.ts` (+ Tests). Modify `ReadingsForm.tsx`, `RegisterField.tsx`, `SaveBar.tsx`, `RecordPage.tsx`.

**Interfaces:** Consumes Aufgaben 2 und 4. Produces:

```ts
export interface SavedGroup { mpId: number; mpName: string; readingIds: number[]; itemIds: string[] }
export function RecordPanel(props: {
  mpId: number; suggestedMonth: string | null;      // 'YYYY-MM' aus der angetippten Lücke
  saveLabel?: string;                               // Standard 'Speichern'
  onSaved: (group: SavedGroup) => void;             // erst wenn keine Warnung mehr offen ist
}): JSX.Element;
/** null, wenn Maßstab fehlt (unter drei Monatswerte, nachfüllbar) oder nichts auffällt. */
export function highUsageFactor(delta: number, days: number, months: ConsumptionPoint[]): number | null;
```

- [ ] **Step 1: Fehlschlagende Tests:**

```ts
// usageHint: stärkster Monat 310 kWh in 31 Tagen → 10 je Tag
'schweigt beim Dreifachen'         // 300 in 10 Tagen → null
'meldet mehr als das Dreifache'    // 400 in 10 Tagen → 4
'schweigt unter drei Monatswerten'
'unter einem Tag zählt als ein Tag'
// RecordPanel
'zeigt den letzten Stand mit Einheit und Datum am Feld'
'kennzeichnet einen Offline-Stand als ausstehend'
'nennt den Verbrauch seit der letzten Ablesung mal Wandlerfaktor'
'warnt bei kleinerem Stand, nicht bei nachfüllbarem Register'
'auffällig hoher Verbrauch ist nur ein Hinweis'        // Speichern bleibt möglich, kein zweiter Schritt
'leeres Register heißt „bleibt ohne neuen Stand“, sobald ein anderes ausgefüllt ist'
'Zeitpunkt, Foto und Notiz sind eingeklappt und zeigen ihren Wert'  // „Jetzt“, „2 Fotos“, Notiztext
'„Jetzt“ ist die Uhrzeit beim Speichern'               // Uhr zwischen Öffnen und Speichern 10 min vorstellen
'Lücke angetippt: bleibt „Jetzt“, Knopf „Stand vom 31.12.“ setzt das Monatsende'
'Warnung des Servers steht im Formular; „Trotzdem speichern“ sendet nur dieses Register'
'„Korrigieren“ setzt den Fokus ins Feld und sendet nichts'
'geänderter Wert oder Zeitpunkt verwirft die Warnung'
'onSaved kommt einmal mit allen Kennungen, auch nach bestätigter Warnung'
'Umschalter „Stand | Lieferung“ nur bei nachfüllbarem Register'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Aufbau je Register: Bezeichnung und OBIS, letzter Stand in `.num text-headline` rechtsbündig, darunter das Feld gleich
  ausgerichtet, darunter die Meldung (`role="status"`). Kopf: Symbol, Name, Ort, Einbauort, letzte Ablesung, Wandlerfaktor-Hinweis,
  `MeasuringPointNotes variant="compact"`. Vergleichswerte: Punkte der Messstelle aus `useOverview` mit gleichem `obis_code` und gleicher Einheit
  (`register_id` ist dort nur ein Stellvertreter); der Wandlerfaktor ist darin enthalten. `RecordPanel` mit `key={mpId}` einsetzen.
- [ ] **Step 4:** → PASS; `grep -rn "window.confirm" src/features/recording` ohne Treffer. Gesamtprüfung,
  `git commit -m "feat(frontend): neues Erfassungsformular mit Warnungen im Formular"`.

---

### Task 6: Rückgängig

**Files:** Create `src/features/recording/UndoNotice.tsx` (+ Test). Modify `RecordPage.tsx`.

**Interfaces:** Consumes `SavedGroup`, `undoSave`, `refreshOverview`. Produces
`UndoNotice({ group, message, onUndone, onExpire }: { group: SavedGroup; message: string; onUndone: (g: SavedGroup) => void; onExpire: () => void })`.

- [ ] **Step 1: Fehlschlagende Tests** (falsche Uhr):

```ts
'verschwindet nach 8 Sekunden'
'wartet, solange Zeiger oder Fokus darauf liegt'
'zweites Speichern ersetzt die Meldung'
'Rückgängig löscht alle Stände der Gruppe'          // „Rückgängig gemacht.“
'teilweise gescheitert'                             // „1 von 2 Ständen ließ sich nicht löschen. Prüfe die Erfassungen.“
'schon übertragen'                                  // „Der Eintrag wird schon übertragen. Lösche ihn in den Erfassungen.“
'Lieferung bekommt kein Rückgängig'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Meldung über der Speichern-Leiste, `role="status"`; sie lebt in der Seite, nicht im Formular, damit sie den Wechsel
  zum nächsten Zähler übersteht. Nach dem Löschen `refreshOverview()` und `reloadStates()`.
- [ ] **Step 4:** → PASS. Gesamtprüfung, `git commit -m "feat(frontend): gespeicherte Stände lassen sich zurücknehmen"`.

---

### Task 7: Auswahl, Adresse und Rundgang

**Files:** Create `src/features/recording/{round.ts,useQrToken.ts,RecordPicker.tsx,RoundBar.tsx,RoundSummary.tsx}` (+ Tests). Modify `RecordPage.tsx` (+ Test), `recordDraft.ts`.

**Interfaces:** Consumes Aufgaben 1, 2, 5, 6. Produces:

```ts
export type RoundStatus = 'open' | 'saved' | 'skipped';
export interface Round { order: number[]; status: Record<number, RoundStatus> }
export function startRound(mpIds: number[]): Round;
export function reconcileRound(round: Round, dueIds: ReadonlySet<number>): Round; // offene, die nicht mehr fällig oder sichtbar sind, entfallen
export function nextOpen(round: Round, after: number | null): number | null;       // ab der Stelle danach, dann von vorn
export function markRound(round: Round, mpId: number, status: RoundStatus): Round;
export function retrySkipped(round: Round): Round;
export function readRound(userId: number): Round | null;   // sessionStorage `app.record.<userId>`, zusammen mit den Entwürfen
export function writeRound(userId: number, round: Round | null): void;
export function useQrToken(onResolved: (mpId: number) => void): {
  warning: string | null; dismiss: () => void; assignToken: string | null; closeAssign: () => void;
};
```

Adressen: `/erfassen` = laufender Rundgang, sonst Auswahl · `/erfassen?mp=7` = Formular · `&monat=2026-12` = angetippte Lücke · `?token=` wird aufgelöst
und durch `?mp=` ersetzt. `location.state.mpId` aus Etappe 1 entfällt, weil `?mp=` stehen bleibt.

- [ ] **Step 1: Fehlschlagende Tests:**

```ts
// round
'nextOpen geht der Reihe nach und beginnt danach von vorn'
'reconcileRound lässt gespeicherte und übersprungene stehen und entfernt offene, die nicht mehr fällig sind'
'retrySkipped öffnet nur die übersprungenen'
'Rundgang eines anderen Benutzers wird nicht gelesen'
// RecordPage
'ohne Auswahl: QR-Scanner, Suche und Liste, fällige zuerst'
'Auswahl steht in der Adresse und übersteht das Neuladen'
'unbekannte oder nicht ablesbare Messstelle: Hinweis und Liste'      // ?mp=999
'?monat= mit laufendem, künftigem oder unlesbarem Monat wird ignoriert'
'/erfassen setzt den Rundgang beim nächsten offenen fort'
'„Speichern und weiter“ öffnet den nächsten, Anzeige „2 von 7“'
'Überspringen lässt Eingaben als Entwurf stehen und geht weiter'
'Rückgängig öffnet die Messstelle im Rundgang wieder'
'Scan eines Zählers außerhalb der Reihe: danach geht es beim nächsten offenen weiter'
'Scan ohne Netz und ohne gespeicherte Zuordnung: Hinweis mit Weg zur Liste'
'inzwischen von anderen abgelesene Messstelle wird übergangen'
'Abschluss „4 gespeichert, 1 übersprungen“ mit „Übersprungene nachholen“'
'Beenden verlässt den Rundgang und führt zur Übersicht'
'ganzer Rundgang offline aus dem Stammdaten-Abbild'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Wechsel innerhalb des Rundgangs mit `replace`, damit „Zurück“ zur Übersicht führt; Auswahl aus der Liste mit `push`. Über dem
  Formular außerhalb des Rundgangs ein Textknopf „Andere Messstelle“. Gespeichert und übersprungen zählen als erledigt; „2 von 7“ ist die
  Stelle in `order`. Gehört die Messstelle nicht dazu, steht dort „Außer der Reihe, noch 4 offen“. `useQrToken` übernimmt Formatprüfung,
  Zuordnungsdialog und Hinweistexte aus der alten Seite. Zuletzt nach jedem Speichern `refreshOverview()`.
- [ ] **Step 4:** → PASS. Gesamtprüfung, `git commit -m "feat(frontend): Rundgang durch die fälligen Zähler"`.

---

### Task 8: Monatstabelle zeichnen

**Files:** Create `src/features/overview/MonthTable.tsx` (+ Test).

**Interfaces:** Consumes `MonthGroup`. Produces:

```ts
export function MonthTable(props: {
  groups: MonthGroup[]; months: string[]; selectedMpId?: number | null;
  rowHref: (row: MonthRow) => string;
  /** null = Lücken nicht antippbar (Leser). */ gapHref: ((row: MonthRow) => string) | null;
}): JSX.Element;
```

- [ ] **Step 1: Fehlschlagende Tests:**

```ts
'eine Tabelle mit Spaltenköpfen je Monat und Zeilenkopf je Messstelle'
'Band ist eine Zelle über alle fehlenden Monate mit einem Plus'  // colSpan 2, Name „Stand für Strom Werkstatt nachtragen“
'offene Monate sind leer und führen ebenfalls zum Erfassen'
'Leser: Band sichtbar, aber kein Link'
'teilweiser Monat nennt „bis 12.12.“'
'genauer Wert mit Einheit steht für Vorleseprogramme'
'ausstehender Monat nennt den Offline-Stand'
'verrechnete Zeile führt zu ihrer Detailseite'
'Fußzeile erklärt die taggenaue Verteilung'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Tönung: `color-mix(in srgb, var(--primary-soft) <share>%, transparent)` über eine CSS-Variable je Zelle. Kopf klebt unter
  `--app-header`; die Tabelle darf deshalb in keinem Kasten mit eigenem Überlauf liegen. Kontrast der Zahl auf voller Tönung in `theme.test.ts` ergänzen.
- [ ] **Step 4:** → PASS. Gesamtprüfung, `git commit -m "feat(frontend): Monatstabelle"`.

---

### Task 9: Auswertungen mit drei Ansichten

Kommt vor der neuen Übersicht, damit keine Angabe der Kacheln zwischendurch fehlt.

**Files:** Create `src/features/analysis/{AnalysisPage,MonthsView,ConsumptionView,TypeMonthBars}.tsx`, `monthlyByType.ts` (+ Tests). Modify `App.tsx`,
`features/reports/ReportsPage.tsx` (Titel wandert in `AnalysisPage`), deren Tests.

**Interfaces:** Consumes Aufgaben 1, 2, 8 sowie `useDashboardData`, `useDashboardFilters`, `KpiTiles`, `DeviationsCard`, `TopConsumers`. Produces
`monthlyByType(items: DashboardMeasuringPoint[], type: MeterType): { unit: string; direction: FlowDirection; months: { month: string; value: number }[] }[]`.

- [ ] **Step 1: Fehlschlagende Tests:**

```ts
'/auswertungen zeigt „Monate“, ?ansicht=verbrauch und ?ansicht=bericht die anderen'
'unbekannte Ansicht fällt auf „Monate“ zurück'
'Wechsel der Ansicht behält Filter'
'Handy: vier Monate, Blättern in Viererschritten über das Fenster hinaus'
'ab 768 px zwölf Monate; „Weiter“ ist am laufenden Monat gesperrt'
'Verbrauch: Zeitraum-Auswahl, Kennzahlen mit Vergleich, Balken, Abweichungen, größte Verbraucher'
'Balken trennen Einheiten und Einspeisung'          // monthlyByType
'Erfasser sieht den Hinweis auf unvollständige Summen'
'Bericht: gespeicherte Auswertung laden und auswerten wie bisher'   // vorhandene ReportsPage-Tests
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Umschalter als Links mit `aria-current`. `TypeMonthBars` lädt Recharts per `lazy`, Farben aus `useChartTheme`.
  `GlobalDateRange` nur in „Verbrauch“ und „Bericht“.
- [ ] **Step 4:** → PASS. Gesamtprüfung, `git commit -m "feat(frontend): Auswertungen mit Monaten, Verbrauch und Bericht"`.

---

### Task 10: Neue Übersicht

**Files:** Create `src/features/overview/{OverviewPage,DueList}.tsx` (+ Tests). Modify `App.tsx`, `lib/types.ts`. Delete `features/dashboard/`
`{DashboardPage,DashboardTile,dashboardLayout,useDashboardLayout,DashboardSkeletons}` samt Tests, `DueCard`, `DashboardLayout`-Typen.

**Interfaces:** Consumes Aufgaben 1, 2, 7, 8 und `DashboardFilters`. Produces `OverviewPage()`.

- [ ] **Step 1: Fehlschlagende Tests:**

```ts
'Handy: „3 Zähler sind fällig“, Orte, „Rundgang starten“'            // Einzahl: „1 Zähler ist fällig“
'ohne Fällige: „Alles abgelesen“ ohne Knopf'
'Rundgang übernimmt die gefilterte Reihenfolge'
'Liste nach Standort, „Ohne Standort“ zuletzt, fällig in Worten'
'Antippen öffnet /erfassen?mp=, beim Leser /erfassungen?mp='
'Leser sieht weder Rundgang noch Erfassen'
'ab 768 px Monatstabelle mit „Nur fällige“ und Blättern'
'Lücke führt zu /erfassen?mp=7&monat=2026-12'
'offline ohne Verbräuche: Liste und Rundgang funktionieren, Tabelle sagt, dass Verbräuche fehlen'
'offline erfasster Zähler ist nicht mehr fällig'
'Erfasser sieht den Hinweis „nur Messstellen mit Zugriff“'
'leere Installation: Admin darf anlegen, andere werden an den Admin verwiesen'
'Ladezustand und Fehler behalten den Seitentitel'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Handy und Rechner über `useIsDesktop()`, nie beide im DOM. Aus der alten Seite übernehmen: `PARTIAL_HINT`, Leerzustände,
  Filterleiste. Die Tests von `DashboardPage` zu Filtern, Leerzuständen und Rollen wandern mit; Kachel- und Verschiebe-Tests entfallen.
- [ ] **Step 4:** → PASS; `grep -rn "dashboard-layout\|DashboardTile" src` ohne Treffer. Gesamtprüfung,
  `git commit -m "feat(frontend): Übersicht mit Fälligen und Monatstabelle"`.

---

### Task 11: Spalte rechts ab 1200 px

**Files:** Create `src/features/overview/RecordColumn.tsx` (+ Test). Modify `OverviewPage.tsx`, `lib/useMediaQuery.ts`, `App.tsx`, `components/shell/navItems.ts`, `NavRail.tsx` (+ Tests).

**Interfaces:** Consumes `RecordPanel`, `UndoNotice`, `useQrToken`. Produces `WIDE_QUERY = '(min-width: 1200px)'`, `useIsWide(): boolean`,
`railItems(me: Me | null, wide: boolean)`, `RecordColumn({ mpId, suggestedMonth, onSaved })`.

- [ ] **Step 1: Fehlschlagende Tests:**

```ts
'wählt die erste fällige Messstelle, sonst die erste'
'Zeile anklicken setzt ?mp= mit replace und behält die Scrollposition'
'Speichern eines fälligen Zählers wählt den nächsten fälligen, eines nicht fälligen bleibt'
'zeigt die letzten fünf Ablesungen, Verbrauch je Monat und für Admins den Link zur Detailseite'
'Leser: Notizen statt Formular'
'/erfassen?mp=7&monat=… und /erfassen?token=… landen auf der Übersicht'
'Leiste ab 1200 px ohne „Erfassen“, darunter mit'
'Breite unterschreitet 1200 px beim Tippen: /erfassen?mp=7 mit denselben Werten'   // und umgekehrt
'Filter blendet die gewählte Messstelle aus: Auswahl springt auf die erste sichtbare'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Ablesungen: `GET /entries?measuring_point_id=7&kind=reading&limit=5`. Beim Unterschreiten von 1200 px leitet die Übersicht nur
  weiter, wenn für die Messstelle ein Entwurf besteht; sonst bleibt sie stehen. Die Spalte klebt und scrollt nicht für sich, solange sie in das
  Fenster passt. Nach dem Speichern `nextOpen`-Regel der Aufgabe 7 auf `dueInRoundOrder` ohne die eben gespeicherte Messstelle anwenden.
- [ ] **Step 4:** → PASS. Gesamtprüfung, `git commit -m "feat(frontend): Erfassen neben der Monatstabelle"`.

---

### Task 12: Ansehen, nachmessen, dokumentieren

**Files:** Modify `docs/ui.md` (Übersicht, Auswertungen, Erfassen, Navigation), `docs/features.md` (Offline, QR), `docs/anleitung.md` (Erfassen, Rundgang, Auswertungen),
`docs/architecture.md` (Ordner), `README.md`, falls dort die Kacheln stehen. `CHANGELOG.md` pflegt release-please.

- [ ] **Step 1:** App gegen eine eigene Testdatenbank mit erfundenen Daten und eigenen Ports starten; 8000, 5173, 8001 und 5174 nicht anfassen. Übersicht,
  Erfassen (Auswahl, Formular, Rundgang, Abschluss) und alle Auswertungen bei 375, 390, 768, 1200 und 1440 px hell und dunkel ansehen, als Admin, Erfasser und Leser.
- [ ] **Step 2: Messen.** Erwartet:
  - 390 × 844, Messstelle mit zwei Registern: beide Felder und „Speichern“ ohne Scrollen sichtbar, auch im Rundgang.
  - 360 bis 1920 px: `document.documentElement.scrollWidth` höchstens gleich der Fensterbreite.
  - Textkontrast mindestens 4,5:1, auch auf voll getönten Zellen. Genau ein `h1` je Seite. axe ohne neue Meldung.
  - Übersicht mit 60 Messstellen: Tippen im Formular ohne spürbare Verzögerung, kein Neuzeichnen der Tabelle je Taste.
- [ ] **Step 3: Abläufe im Browser:** Rundgang über drei Zähler mit Überspringen, Warnung, Rückgängig und Neuladen in der Mitte; derselbe Rundgang offline mit
  späterer Übertragung (jeder Stand genau einmal am Server); App-Update beim Tippen (Messstelle und Werte bleiben); alles einmal nur mit der Tastatur.
- [ ] **Step 4:** Abdeckung wie in Etappe 1 in einer Kopie unter `$TMPDIR` messen; jede neue Datei mindestens 80 %.
- [ ] **Step 5:** Doku nachführen, Gesamtprüfung, `git commit -m "docs: neue Oberfläche, Etappe 2"`.
- [ ] **Step 6:** Review des ganzen Branches. Danach fragen, ob hochgeladen und der Pull Request angelegt werden soll. Der Testplan enthält das echte Handy:
  Rundgang am Zählerschrank, Foto im Rundgang, Flugmodus, Speichern über der Tastatur.
