# Rundgang-Oberfläche, Etappe 3: Erfassungen und Bericht — Umsetzungsplan

> **Für ausführende Agenten:** ERFORDERLICHER SKILL: superpowers:subagent-driven-development oder
> superpowers:executing-plans, Aufgabe für Aufgabe. Schritte sind abhakbar (`- [ ]`).

**Ziel:** Erfassungen sind am Handy eine dichte Liste und ab 768 px eine Tabelle, Einzelheiten stehen in einer
Detailansicht, Rückfragen erscheinen als Dialog der App.

**Architektur:** `ReadingsListPage.tsx` (1712 Zeilen) wird in reine Funktionen (`entryItems`, `entriesCsv`), Hooks
(`useReadingsFilters`, `useEntries`) und Ansichten zerlegt. Rückfragen laufen über `askConfirm`/`askText` und
einen einmal eingehängten `DialogHost`. Etappe 4 stellt die übrigen Seiten darauf um.

**Technik:** React 19, react-router 8, Tailwind 4, Vitest/RTL/MSW.

**Spec:** `docs/superpowers/specs/2027-01-01-rundgang-oberflaeche-design.md`, Abschnitte Erfassungen,
Auswertungen (Bericht), Rollen, Ziele.

## Global Constraints

- Backend, Endpunkte, Rechte und Rechenregeln bleiben unverändert.
- 390 × 844: ohne Scrollen mindestens 6 Einträge ganz sichtbar. Kein waagerechtes Scrollen von 360 bis 1920 px.
- Liste unter 768 px, Tabelle ab 768 px, Spalte rechts ab 1200 px (`useIsDesktop`, `useIsWide`); nie beides im DOM.
- Neue Dateien höchstens 400 Zeilen. Gelb nur für die eine Haupthandlung. Regeln in `docs/ui.md`.
- Bearbeiten/Löschen: Admin immer, Erfasser eigene Stände bis 24 h, Lieferungen nur Admin, Leser nie.
- Werte als Decimal-String (`parseDe`), `Number` nur für die Anzeige.

## Review Focus

- Löschen scheitert (offline): Meldung im Dialog, Eintrag bleibt, erneuter Versuch möglich → Aufgabe 1.
- Dialog über einem Dialog: Escape schließt nur den oberen → Aufgabe 1.
- Gewählter Eintrag verschwindet durch Filter oder Löschen: Details zeigen nie einen fremden oder alten Eintrag → Aufgabe 4.
- Fenster wird zwischen Handy- und Rechnerbreite verändert, während Details offen sind → Aufgabe 4.
- Auswahlmodus: Antippen markiert und öffnet keine Details, gesperrte Einträge bleiben unmarkiert → Aufgabe 3.

### Aufgabe 1: Gemeinsame Rückfrage-Dialoge

**Dateien:** neu `src/components/ui/dialogs.ts`, `src/components/ui/DialogHost.tsx`, `DialogHost.test.tsx`;
ändern `Sheet.tsx` (Stapel), `index.ts`, `main.tsx`, `src/tests/render.tsx`.

**Schnittstelle:**

```ts
interface ConfirmOptions {
  title: string; text?: string; confirmLabel: string;
  destructive?: boolean;          // roter statt gelber Knopf
  run?: () => Promise<void>;      // läuft im offenen Dialog, Fehler erscheint dort
  errorText?: string;             // Ersatztext für unbekannte Fehler
}
askConfirm(o: ConfirmOptions): Promise<boolean>   // true = bestätigt und `run` gelungen
askText(o: { title; label; confirmLabel; type?: 'text'|'password'; minLength?: number; hint?: string;
  run?: (value: string) => Promise<void>; errorText?: string }): Promise<string | null>
showMessage(o: { title: string; text: string }): Promise<void>
```

- [ ] Tests: bestätigt → `true`; Abbrechen, Escape → `false`; `run` scheitert → `role=alert` im Dialog, Dialog offen,
  zweiter Versuch gelingt → `true`; während `run` nicht schließbar; zwei Anfragen nacheinander statt verschluckt;
  Escape bei Dialog über `Sheet` schließt nur den Dialog; `askText` mit `minLength` 12 sperrt den Knopf.
- [ ] Umsetzen, Tests grün, Commit `feat(frontend): gemeinsame Rückfragen statt Browserfenster`.

### Aufgabe 2: Regeln und Daten aus der Seite lösen

**Dateien:** neu in `src/features/readings/`: `entryItems.ts` (+Test), `entriesCsv.ts` (+Test), `useReadingsFilters.ts`,
`useEntries.ts`.

**Schnittstelle:** `entryItems.ts`: `RegisterIndex`, `Item`, `buildRegisterIndex(points)`, `entriesToItems(entries, index)`,
`itemKey(item)` (`r-501`/`d-7`), `itemEditable(item, me)`, `itemDelta(item): number | null` (mal Wandlerfaktor, bei
Korrektur `null`), `groupByDay(items)`, `dayLabel(day, now)` („Heute, 02.01.2027“). `entriesCsv.ts`: `entriesToCsv(items): string`.
`useReadingsFilters(points, restored)`: Filterwerte, `setFilters`, `chips: FilterChip[]`, `activeCount`, `reset`, `buildQuery`.
`useEntries(...)`: `entries,total,nextCursor,error,hide,loadMore,loadAll,fetchAll,refresh`.

- [ ] Tests für die reinen Funktionen zuerst, dann verschieben. Bestehende Tests der Seite bleiben grün.
- [ ] Commit `refactor(frontend): Erfassungsliste in Regeln, Daten und Ansicht zerlegt`.

### Aufgabe 3: Liste, Tabelle, Filterzeile, Auswahl

**Dateien:** neu `EntryList.tsx`, `EntryTable.tsx`, `ReadingsFilterBar.tsx`, `SelectionBar.tsx`, `src/components/ui/FilterSheet.tsx`
(Knopf mit Anzahl, entfernbare Marken, Dialog; auch von `DashboardFilters` genutzt).

- [ ] Tests: Handyzeile nennt Messstelle, Register, Ort, Stand, Verbrauch; Marke entfernt genau ihren Filter; Zeitraum
  steht am Handy als Marke ohne Entfernen und öffnet die Filter; Tabelle hat die Spalten Datum, Messstelle, Ort, Stand,
  Verbrauch, Erfasst von; im Auswahlmodus öffnet Antippen nichts, gesperrte Einträge bleiben unmarkiert.
- [ ] Umsetzen. Nachladen und CSV melden Fehler an ihrem Knopf statt als Browserfenster.
- [ ] Commit `feat(frontend): Erfassungen als Zeilen am Handy und Tabelle am Rechner`.

### Aufgabe 4: Details, Bearbeiten, Löschen

**Dateien:** neu `EntryDetails.tsx`, `ReadingEditForm.tsx`, `DeliveryEditForm.tsx`, `PhotoEditField.tsx`, `EntrySheet.tsx`.

- [ ] Tests: Antippen öffnet alle Angaben (Zeitpunkt, Stand, Verbrauch, Register, Zählernummer, Ort, Notiz, Ersteller,
  erfasst am, Fotos); Leser ohne Bearbeiten/Löschen; Löschen fragt nach und frischt auf; ab 1200 px stehen Details in der Spalte,
  anfangs der erste Eintrag; verschwundener Eintrag schließt die Details; Serverwarnung beim Bearbeiten steht im Formular mit
  „Trotzdem speichern“.
- [ ] Commit `feat(frontend): Einzelheiten einer Erfassung als Dialog oder Spalte`.

### Aufgabe 5: Bericht

**Dateien:** `ReportsPage.tsx`, neu `ReportFilterPanel.tsx`. Ablauf unverändert; `window.prompt`/`confirm` → `askText`/`askConfirm`.

- [ ] Bestehende Tests auf die Dialoge umstellen, Datei unter 800 Zeilen. Commit `feat(frontend): Bericht fragt mit eigenen Dialogen nach`.

### Aufgabe 6: Dokumentation und Abnahme

- [ ] `docs/ui.md` (Erfassungen, Rückfragen), Gesamtprüfung, Browser 360–1920 px hell/dunkel in drei Rollen, offline, Tastatur.
- [ ] Unabhängiges Review des Branches, Befunde beheben.
