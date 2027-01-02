# Rundgang-Oberfläche, Etappe 4: Verwaltung, Abrechnung, Mehr, Anmeldung — Umsetzungsplan

> **Für ausführende Agenten:** ERFORDERLICHER SKILL: superpowers:subagent-driven-development oder
> superpowers:executing-plans, Aufgabe für Aufgabe. Schritte sind abhakbar (`- [ ]`).

**Ziel:** Die Verwaltung ist am Handy eine gruppierte Liste, „Anlegen“ steht neben dem Titel, Löschen liegt im
Bearbeiten-Dialog oder auf der Detailseite, und nirgends fragt mehr ein Browserfenster nach.

**Architektur:** `adminNav.ts` bekommt Gruppen und bleibt die einzige Quelle für `/admin` und das Untermenü. Zwei
geteilte Bausteine in `admin/_shared/` (`CreateTitle`, `DeleteAction`) ersetzen die Anlegen-Blöcke und
Papierkörbe. Alle übrigen `window.confirm/alert/prompt` laufen über `components/ui/dialogs.ts` aus Etappe 3.

**Technik:** React 19, react-router 8, Tailwind 4, Vitest/RTL/MSW.

**Spec:** `docs/superpowers/specs/2027-01-01-rundgang-oberflaeche-design.md`, Abschnitte „Verwaltung,
Abrechnung, Mehr, Anmeldung“ und „Rollen“.

## Global Constraints

- Backend, Endpunkte, Rechte, Rechenregeln und die gesendeten Daten bleiben unverändert.
- Inhalt und Ablauf von Detailseiten, Abrechnung, Synchronisierung, Anmeldung, Passwort und 2FA bleiben gleich.
- Neue Dateien höchstens 400 Zeilen; große Dateien nur zerlegen, soweit berührt.
- Gelb nur für die eine Haupthandlung, am Handy Bedienflächen ab 40 px, Tabellen ab `xl`. Regeln in `docs/ui.md`.
- Kein waagerechtes Scrollen von 360 bis 1920 px, hell und dunkel.

## Review Focus

- Löschen scheitert, weil noch Daten daran hängen (409): Der Grund steht im Dialog, der Datensatz bleibt → Aufgabe 2, 3.
- Abmelden mit nicht synchronisierten Erfassungen: erst nach Bestätigung verworfen, offline gar nicht → Aufgabe 2.
- Neues Passwort unter 12 Zeichen: wird nicht gesendet, und der Grund ist sichtbar (bisher stumm) → Aufgabe 2.
- Benutzer mit dem Merkmal „Abrechnung“: sehen nur ihre Gruppe, keine leeren Überschriften → Aufgabe 1.
- Messstelle auf der Detailseite gelöscht: zurück zur Liste, „Zurück“ führt nicht auf die gelöschte Seite → Aufgabe 4.

### Aufgabe 1: Navigation der Verwaltung

**Dateien:** `admin/adminNav.ts`, `AdminLayout.tsx`, `AdminHubPage.tsx` und deren Tests.

**Schnittstelle:** `AdminNavItem.group: 'Haus' | 'Personen und Verträge' | 'Abrechnung' | 'System'`;
`groupsFor(me): { label: string; items: AdminNavItem[] }[]` ohne leere Gruppen. `short` und `color` entfallen.

- [ ] Tests: Gruppen in der Reihenfolge der Spec mit vollen Namen („Änderungsprotokoll“, „Sicherung“); Abrechnungsrecht
  liefert nur die Gruppe *Abrechnung*; `/admin` zeigt je Gruppe eine Überschrift und Zeilen mit Anzahl; keine Reiterleiste.
- [ ] Umsetzen, Seitentitel von `/admin/audit` und `/admin/system` angleichen. Commit `feat(frontend): Verwaltung in Gruppen statt Reiterleiste`.

### Aufgabe 2: Übrige Browser-Rückfragen

**Dateien:** alle Treffer von `grep -rnE "window\.(confirm|alert|prompt)" src`, dazu ihre Tests.

- [ ] Tests auf Dialoge umstellen (Dialog erscheint, ohne Bestätigung kein Aufruf, Fehler steht im Dialog). Neu: Passwort
  zurücksetzen mit 11 Zeichen sendet nichts.
- [ ] Löschen läuft als `run` im Dialog. Danach liefert der `grep` oben nichts mehr.
- [ ] Commit `feat(frontend): alle Rückfragen als Dialog der App`.

### Aufgabe 3: Stammdaten

**Dateien:** neu `admin/_shared/CreateTitle.tsx`, `DeleteAction.tsx` mit Tests; ändern `MasterDataList.tsx`, Eigentümer,
Mieter, Lieferanten, Hauptstandorte, Zählerstandorte, Verrechnete Messstellen.

**Schnittstelle:**
- `CreateTitle({ title, createLabel, dialogTitle?, subtitle?, children: (close: () => void) => ReactNode })` — Titel, Knopf
  (am Handy Plus in der Kopfzeile) und Dialog.
- `DeleteAction({ label, question, text?, path, onDeleted })` — Knopf, Rückfrage und `DELETE`.
- `MasterDataList` ohne `onDelete`; Bearbeiten bleibt in der Zeile.

- [ ] Tests, Umsetzung, Commit `feat(frontend): Stammdaten anlegen neben dem Titel, löschen im Dialog`.

### Aufgabe 4: Messstellen, Benutzer, QR-Codes, Abrechnungskreise

**Dateien:** neu `measuring-points/CreateMeasuringPoint.tsx` (aus der Listenseite), `users/CreateUserForm.tsx`,
`users/useUserActions.ts`; ändern die vier Listenseiten und `MeasuringPointDetailPage.tsx` (Löschen am Ende, nur Admin).

- [ ] Messstellen werden Zeilen in einem Rahmen; Fälligkeit bleibt sichtbar, der Name wird nicht mehr abgeschnitten.
- [ ] Tests, Umsetzung, Commit `feat(frontend): Messstellen als Zeilen, löschen auf der Detailseite`.

### Aufgabe 5: Mehr, Anmeldung, Synchronisierung, Passwort, 2FA

**Dateien:** `more/MorePage.tsx`, `auth/*`, `offline/PendingSyncPage.tsx`.

- [ ] Reihenfolge in „Mehr“ nach der Spec; Aussehen angleichen; Ablauf und Meldungen der Anmeldung unverändert.
- [ ] Skill `ecc-security-review` und ein Sicherheits-Review über die geänderten Anmelde- und Passwortwege.
- [ ] Commit `feat(frontend): Mehr und Anmeldung im neuen Aussehen`.

### Aufgabe 6: Aufräumen, Dokumentation, Abnahme

- [ ] Ungenutzte Bausteine und Farben entfernen, `docs/ui.md` nachführen.
- [ ] Gesamtprüfung, Browser 360–1920 px hell/dunkel in drei Rollen samt Anlegen, Bearbeiten, Löschen in der Testinstanz.
- [ ] Unabhängiges Review des Branches, Befunde beheben.
