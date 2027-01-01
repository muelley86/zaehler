# Rundgang-Oberfläche, Etappe 1: Aussehen und Rahmen — Umsetzungsplan

> **Für ausführende Agenten:** ERFORDERLICHER SKILL: superpowers:subagent-driven-development oder
> superpowers:executing-plans, Aufgabe für Aufgabe. Schritte sind abhakbar (`- [ ]`).

**Ziel:** Die App bekommt das neue Aussehen (Tannengrün/Weiß/Gelb, neue Schrift) und einen Rahmen, der
sich wie eine installierte App verhält. Die Seiteninhalte bleiben die heutigen.

**Architektur:** Farben und Schriftgrößen ändern sich an einer Stelle (`index.css`), die vorhandenen
Token-Namen bleiben. Der Rahmen `AppShell` wird in kleine Dateien unter `components/shell/` zerlegt.
`LargeTitle` bleibt die einzige Quelle des Seitentitels und zeichnet ihn am Handy per Portal in die
Kopfzeile. Scrollen, Tastatur und Zurück sind eigene Hooks im Rahmen.

**Technik:** React 19, react-router 8 (`BrowserRouter`), Tailwind 4, Vitest/RTL, vite-plugin-pwa.

**Spec:** `docs/superpowers/specs/2027-01-01-rundgang-oberflaeche-design.md` (gilt vor dem Modell daneben)

## Global Constraints

- Backend, Endpunkte, Rechte und Rechenregeln bleiben unverändert.
- Text mindestens 4,5:1, hell und dunkel. Keine festen Farben in Komponenten; Ausnahmen: Kamera- und
  Fotoansicht, Druckbögen (`QrTokensPrintSheet`, `BillingAttachmentPage`), weißer Grund unter QR-Codes.
- Gelb (`bg-action`) nur: Hauptknopf (`variant="filled"`) und „Erfassen“ in Tab-Leiste und Leiste.
- Bedienflächen am Handy mindestens 40 px. Übergänge höchstens 200 ms; „Bewegung reduzieren“ schaltet ab.
- Einheiten nie in Großbuchstaben. Texte deutsch mit Umlauten. Keine Platzhalter für Künftiges.
- Breiten: unter 768 Kopfzeile und Tab-Leiste, ab 768 Leiste links (104 px).
- Kein `any`, kein `as` ohne Begründung, neue Dateien höchstens 400 Zeilen, Testabdeckung mindestens 80 %.
- Tests zu Offline, Rechten und Plausibilität behalten ihre Aussage.
- Commits nach Conventional Commits, Autor ist der Nutzer, kein Hinweis auf Claude.
- Vor jeder Oberflächenänderung `~/.claude/skills/impeccable/reference/craft-floor.md` lesen.

Alle Befehle in `frontend/`. `pnpm` ist lokal nicht installiert, daher `node_modules/.bin/…` und für
Pakete `npx --yes pnpm@12.28.0`. **Gesamtprüfung** (vor jedem Commit, erwartet: alles ohne Fehler;
Ausgangslage 113 Dateien, 841 Tests grün):

```bash
TZ=Europe/Berlin node_modules/.bin/vitest run && node_modules/.bin/tsc -b --noEmit && \
node_modules/.bin/eslint . && node_modules/.bin/prettier "src/**/*.{ts,tsx,css}" "*.{ts,js}" --check
```

## Bewusst nicht in dieser Etappe

- **Anzahl Fälliger in der Leiste:** braucht die neue Datenquelle der Übersicht, kommt in Etappe 2.
- **„Erfassen“ entfällt ab 1200 px:** erst mit der rechten Spalte in Etappe 2. Bis dahin steht es auch dort.
- **Platzhalter statt „Lade…“ je Seite:** hier Baustein und Routen-Ladezustand, die Seiten folgen in ihrer Etappe.
- **Reiterleiste der Verwaltung:** bleibt am Handy bis Etappe 4, klebt aber unter der neuen Kopfzeile.
- **„Auswertungen“ unter Mehr** entfällt schon jetzt, weil die Tab-Leiste den Eintrag bekommt.

## Review Focus

1. Unterseite direkt geöffnet (Lesezeichen, QR-Code), dann „Zurück“: zur übergeordneten Seite, nie aus der App (Aufgabe 5).
2. Filter geändert, während die Seite gescrollt ist (`replace` auf derselben Adresse): Die Seite springt nicht (Aufgabe 7).
3. Nutzer scrollt selbst, während die alte Position noch wiederhergestellt wird: Der Nutzer gewinnt (Aufgabe 7).
4. Anderer Benutzer meldet sich am selben Gerät an: Die gemerkte Erfassungsliste ist leer (Aufgabe 8).
5. Seite mit zwei Fingern vergrößert: Die Tab-Leiste verschwindet nicht, als wäre die Tastatur offen (Aufgabe 9).

## Dateien

| Datei | Aufgabe |
|---|---|
| `src/styles/index.css`, `src/styles/fonts.css`, `vite.config.ts`, `src/main.tsx` | Farben, Maße, Schrift |
| `src/styles/theme.test.ts` (neu) | prüft Kontraste und verbotene Altlasten |
| `src/components/ui/*` | Grundbausteine; neu: `Skeleton.tsx` |
| `src/components/shell/navItems.ts` (neu) | Einträge je Rolle, übergeordnete Seite |
| `src/components/shell/{MobileHeader,TabBar,NavRail}.tsx` (neu) | Teile des Rahmens |
| `src/components/shell/page-header-context.ts` (neu) | Ziele der Portale in der Kopfzeile |
| `src/components/shell/{useGoBack,useScrollRestoration,usePageTransition,useKeyboardInset}.ts` (neu) | Verhalten |
| `src/components/AppShell.tsx` | setzt die Teile zusammen, unter 200 Zeilen |
| `src/features/readings/readingsListCache.ts` (neu) | gemerkte Erfassungsliste |
| `src/components/PageGlows.tsx` | wird gelöscht |

---

### Task 1: Farben, Maße und Schrift

**Files:** Modify `src/styles/index.css`, `src/styles/fonts.css`, `vite.config.ts`, `src/main.tsx` (Kommentar),
`src/lib/useChartTheme.ts`, `src/features/auth/TwoFactorSection.tsx:243`, `package.json`, `pnpm-lock.yaml`.
Create/Test `src/styles/theme.test.ts`.

**Interfaces:** Produces die Klassen `bg-brand`, `text-on-brand`, `text-brand-muted`, `bg-action`,
`text-on-action` sowie alle bisherigen Farbklassen mit neuen Werten. `--font-mono` entfällt.

- [ ] **Step 1: Fehlschlagenden Test schreiben.** `theme.test.ts` liest `index.css` mit `node:fs`, holt die
  Hex-Werte aus den Blöcken `:root, .light` und `.dark` (Hilfsfunktionen `readTokens(css, 'light' | 'dark')`
  und `contrast(a, b)` nach WCAG im Test) und prüft je Thema:

```ts
const TEXT = ['label', 'secondary', 'tertiary', 'primary-deep', 'success', 'warning', 'danger'];
const GROUNDS = ['bg', 'bg-wash', 'surface-solid', 'fill', 'fill-strong', 'primary-soft'];
const MEDIA = ['electricity', 'water', 'oil', 'gas']; // stehen nie auf fill-strong
const WHITE_ON = ['primary-fill', 'success-fill', 'warning-fill', 'danger-fill'];
it.each(pairs(TEXT, GROUNDS))('%s auf %s ≥ 4,5', (fg, bg) => expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5));
it.each(MEDIA)('%s auf 15 %% eigener Tönung ≥ 4,5', …); // über bg und surface-solid gemischt (sRGB)
it.each(WHITE_ON)('Weiß auf %s ≥ 4,5', …);
it('Gelb trägt dunkle Schrift', () => expect(contrast(t['on-action'], t['action'])).toBeGreaterThanOrEqual(4.5));
it('Rahmen trägt helle Schrift', …); // on-brand und brand-muted auf brand
```

- [ ] **Step 2:** `node_modules/.bin/vitest run src/styles/theme.test.ts` → FAIL (Werte sind `oklch`, Token fehlen).

- [ ] **Step 3: Token setzen.** Alles Hex. Der Block `@media (prefers-color-scheme: dark)` entfällt:
  `theme-bootstrap.js` setzt immer `.light` oder `.dark`.

| Token | hell | dunkel |
|---|---|---|
| bg | `#ffffff` | `#0e1713` |
| bg-wash | `#eef3ef` | `#18251f` |
| surface, surface-solid, surface-high | `#ffffff` | `#18251f` |
| border, separator | `#d3ddd6` | `#2a3a32` |
| border-strong | `#a9b8af` | `#466053` |
| label | `#13211a` | `#eef4f0` |
| secondary | `#3d4a44` | `#c3cfc8` |
| tertiary | `#52605a` | `#a6b6ad` |
| quaternary | `#a9b8af` | `#466053` |
| fill | `#e6ede8` | `#22322a` |
| fill-strong | `#d3ddd6` | `#2f4238` |
| primary, primary-deep | `#14532f` | `#9fdcb5` |
| primary-soft, accent-tint | `#dcebe1` | `#1f3d2d` |
| primary-fill | `#14532f` | `#2b6b4b` |
| success / success-fill | `#1b6e3c` / `#1b6e3c` | `#7fd49c` / `#1f6b3e` |
| warning / warning-fill | `#8a4b00` / `#8a4b00` | `#ffc46b` / `#8a4b00` |
| danger / danger-fill | `#b3201f` / `#b3201f` | `#ff9c92` / `#b3322f` |
| electricity | `#855e00` | `#f3c74b` |
| water | `#0a5bb8` | `#82b9ff` |
| oil (Heizung) | `#b0331c` | `#ff9c86` |
| gas | `#6b4aa0` | `#c9a8f5` |
| brand | `#14382b` | `#0a2319` |
| on-brand / brand-muted | `#ffffff` / `#b9cfc4` | `#ffffff` / `#b9cfc4` |
| action / on-action | `#ffd21f` / `#1d1a05` | `#ffd21f` / `#1d1a05` |

  `--green` bleibt als eigener Wert für Diagramme (`#1b6e3c` / `#7fd49c`), `--yellow`, `--red` und
  `--primary-fill-end` entfallen, falls `grep` keine Nutzung mehr findet. Ersatzwerte in `useChartTheme.ts`
  auf die hellen Werte umstellen.

- [ ] **Step 4: Maße.** `--radius-card: 14px`, `--radius-sheet: 20px`, `--radius-pill: 10px`, `--radius-badge: 6px`.
  Schriftgrößen: body 1rem/1.375rem, ab 768 px .9375rem/1.375rem (über `--fs-body` in `:root`; unter 16 px
  zoomt iOS beim Antippen von Feldern), body-sm .875rem/1.25rem, caption .8125rem/1.125rem, micro .75rem/1rem,
  title-1 1.75rem/2.125rem. Laufweite von `caption-bold` und `micro` auf 0, übrige Größen bleiben.
  Rahmenmaße in `:root`:

```css
--app-header: calc(3.5rem + env(safe-area-inset-top));
--app-tabbar: calc(3.75rem + env(safe-area-inset-bottom));
--app-bottom: var(--app-tabbar); /* Unterkante des nutzbaren Bereichs */
--keyboard-inset: 0px;
/* ab 768 px: --app-header: 0px; --app-tabbar: 0px; --app-bottom: 0px */
```

- [ ] **Step 5: Schrift.** `npx --yes pnpm@12.28.0 remove @fontsource/inter-tight @fontsource/jetbrains-mono` und
  `… add @fontsource/atkinson-hyperlegible-next@~6.0.1`. `fonts.css`: vier `@font-face` (400, 500, 600, 700) für
  `'Atkinson Hyperlegible Next'` aus `files/atkinson-hyperlegible-next-latin-<w>-normal.woff2`, weiter
  `font-display: optional`. Vorladen in `vite.config.ts` auf 400 und 600 der neuen Schrift. `.num` behält
  Tabellenziffern, verliert die eigene Schriftfamilie. `TwoFactorSection.tsx:243`: `ui-monospace, monospace`.

- [ ] **Step 6:** Test aus Step 1 → PASS. `node_modules/.bin/vite build --outDir "$TMPDIR/zaehler-build"` → ohne Fehler;
  `grep -c 'rel="preload" as="font"' "$TMPDIR/zaehler-build/index.html"` → `2`; `git grep -nE 'inter-tight|jetbrains-mono' -- .`
  → kein Treffer.
- [ ] **Step 7:** Gesamtprüfung, dann `git commit -m "feat(frontend): neue Farben und Schrift"`.

---

### Task 2: Grundbausteine ohne Glas, Glanz und Versalien

**Files:** Delete `src/components/PageGlows.tsx`. Modify `src/components/ui/{Button,Pill,Switch,Card,Section,Dropdown,TextField,Select,SingleSelectDropdown,EmptyState,TypeBadge,Sheet,LargeTitle}.tsx`,
`src/styles/index.css`, `src/App.tsx` (`RouteFallback`) und alle Fundstellen aus Step 3. Create `src/components/ui/Skeleton.tsx`.
Test: `theme.test.ts`, `TypeBadge.test.tsx`, `MultiSelectDropdown.test.tsx`, neu `Button.test.tsx`, `Skeleton.test.tsx`.

**Interfaces:** Produces `Skeleton({ className }: { className?: string })` (ein Block) und
`PageSkeleton()` (Titelzeile und sechs Zeilen, `role="status"`, `aria-label="Wird geladen"`), beide aus `@/components/ui`.

- [ ] **Step 1: Fehlschlagende Tests.**

```ts
// theme.test.ts – durchsucht src/**/*.{tsx,css} ohne *.test.*
it.each([/PageGlows/, /shadow-glow/, /(?<![\w-])(md:)?glass(?![\w-])/, /shadow-(glass|card)/, /backdrop-blur/,
  /bg-gradient-(primary|brand)/, /bg-type-/, /(?<![\w-])uppercase(?![\w-])/])('kein %s im Code', …);
// Ausnahme backdrop-blur: scanner/QrScanSheet.tsx, readings/PhotoLightbox.tsx
// Button.test.tsx
expect(screen.getByRole('button', { name: 'Speichern' })).toHaveClass('bg-action', 'text-on-action'); // filled
expect(screen.getByRole('button', { name: 'Filter' })).toHaveClass('bg-fill', 'text-label'); // tinted
// TypeBadge.test.tsx: Strom zeigt svg.lucide-zap statt ⚡, Klassen 'bg-electricity/15 text-electricity' usw.
// Skeleton.test.tsx
expect(screen.getByRole('status', { name: 'Wird geladen' })).toBeInTheDocument();
```

- [ ] **Step 2:** Tests laufen lassen → FAIL.
- [ ] **Step 3: Umsetzen.**
  - `Button`: `filled` = `bg-action text-on-action`, `tinted` und `bordered` = `bg-fill text-label` (Hover `bg-fill-strong`,
    `bordered` mit Rahmen), `plain` = `text-primary-deep hover:bg-fill`, `destructive` = `bg-danger-fill text-white`.
    Größe `sm` am Handy `h-10`, ab `md` `h-8`. Gedrückt `active:scale-[.98]`.
  - `Pill`, `Switch`, Avatare, Auswahlhaken: `bg-gradient-primary` → `bg-primary-fill`. `Pill` am Handy mindestens 40 px hoch.
  - Logoflächen (Anmeldung, Passwort, 2FA): `bg-gradient-brand` → `bg-brand`.
  - `Card`, `Section`, `EmptyState`: `bg-surface`, Rahmen, kein Schatten. Schwebendes (`Dropdown`, `Sheet`, gezogene
    Position in `PositionsList`): neues `shadow-float` (`0 12px 32px rgb(0 0 0 / .18)`, als Token in `@theme`).
  - `Section`-Überschrift: `text-headline text-label`. Übrige Versal-Stellen: nur `uppercase` streichen;
    wirkungslos gewordenes `normal-case` bleibt (Test in `RecordReadingPage.test.tsx:204`).
  - Seiten-Container `relative min-h-full overflow-hidden bg-bg md:overflow-clip` → `min-h-full bg-bg`; das nur wegen
    der Schleier nötige innere `relative z-10` entfällt.
  - `LargeTitle` ab `md`: `md:bg-bg` deckend, `md:text-title-1`.
  - `style={{ borderColor: 'var(--gas)' }}` an den drei Warnkästen streichen (`border-warning/40` steht schon da).
  - `MultiSelectDropdown.test.tsx:73`: Panel über neues `data-testid="dropdown-panel"` suchen.
  - Hilfsklassen `glass`, `bg-type-*`, `bg-gradient-*`, `shadow-glow-*`, `--shadow-glass*` aus `index.css` löschen.
  - `RouteFallback` rendert `<PageSkeleton />`.
- [ ] **Step 4:** Tests → PASS, Gesamtprüfung, `git commit -m "feat(frontend): schlichte Grundbausteine ohne Glas und Glanz"`.

---

### Task 3: Logo, App-Symbole, Manifest

**Files:** Modify `public/icons/{favicon.svg,icon-192.png,icon-512.png}`, `public/manifest.webmanifest`, `index.html`.
Create `public/icons/apple-touch-icon.png` (180 × 180). Test: `src/tests/manifest.test.ts`.

- [ ] **Step 1: Fehlschlagender Test** (liest die Dateien mit `node:fs`):

```ts
expect(manifest.theme_color).toBe('#14382b');
expect(manifest.background_color).toBe('#14382b');
expect(manifest).not.toHaveProperty('orientation');
expect(html).toContain('media="(prefers-color-scheme: light)" content="#14382b"');
expect(html).toContain('media="(prefers-color-scheme: dark)" content="#0a2319"');
expect(html).toContain('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />');
expect(pngSize('icon-192.png')).toEqual([192, 192]); // Breite/Höhe aus Byte 16–23
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Symbol: Lucide `Gauge`, Strich `#ffd21f`, auf `#14382b`; als Pfade, nicht als Text. `favicon.svg` mit `rx="96"`,
  PNGs randlos ohne Rundung, Zeichen innerhalb der mittleren 60 % (maskierbar). PNGs aus dem SVG mit der lokal
  vorhandenen Headless-Chrome-Shell rendern, keine neue Abhängigkeit. Ergebnis ansehen.
- [ ] **Step 4:** → PASS, Gesamtprüfung, `git commit -m "feat(frontend): App-Symbole und Startbildschirm in Tannengrün"`.

---

### Task 4: Zeitraum auf die Seiten

**Files:** Modify `src/components/GlobalDateRange.tsx` (+ Test), `src/components/AppShell.tsx`,
`src/features/dashboard/DashboardPage.tsx`, `src/features/readings/ReadingsListPage.tsx`, `src/features/reports/ReportsPage.tsx`,
`src/features/admin/measuring-points/MeasuringPointDetailPage.tsx`. Test: die vier Seitentests.

**Interfaces:** Produces `GlobalDateRange()` ohne `variant`, `data-testid="global-date-range"`.

- [ ] **Step 1: Fehlschlagende Tests.** In `GlobalDateRange.test.tsx` die Variante entfernen; die Tests zu Sprüngen, Popover und
  Zurücksetzen bleiben. Statt der zwei Größentests: Pfeile haben `h-11`, der Auslöser `text-body`. Je Seitentest:

```ts
expect(await screen.findByTestId('global-date-range')).toBeInTheDocument();
// ReportsPage zusätzlich: bei Zeitraum „fixed“ ist es nicht da
// AppShell.test: expect(screen.queryByTestId('global-date-range')).not.toBeInTheDocument();
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Übersicht: direkt unter dem Titel, auch ohne Daten sichtbar. Erfassungen: erste Zeile im Filterbereich.
  Auswertungen: unter der Auswahl „Zeitraum“, nur bei `shared_range`. Messstellen-Detailseite: über der Verbrauchskurve, auch wenn
  sie leer ist, denn sie folgt demselben Zeitraum und hätte sonst kein Bedienfeld mehr. Aus `AppShell` samt `DATE_ROUTES` entfernen.
- [ ] **Step 4:** → PASS, Gesamtprüfung, `git commit -m "feat(frontend): Zeitraum steht bei den Filtern der Seiten"`.

---

### Task 5: Navigationsmodell, Zurück und Titel in der Kopfzeile

**Files:** Create `src/components/shell/{navItems.ts,useGoBack.ts,page-header-context.ts}`. Modify `src/components/ui/LargeTitle.tsx`,
`src/features/readings/RecordReadingPage.tsx`, Zurück-Links in `MasterDataDetailPage.tsx`, `MeasuringPointDetailPage.tsx`,
`Billing{RunDetail,Assistant,Compare,CircleDetail,Attachment}Page.tsx`, `VirtualPointDetailPage.tsx`.
Test: `navItems.test.ts`, `useGoBack.test.tsx`, `LargeTitle.test.tsx`.

**Interfaces:**

```ts
// navItems.ts
export interface ShellNavItem { to: string; label: string; icon: LucideIcon; end?: true }
export function tabItems(me: Me | null): ShellNavItem[];
export function railItems(me: Me | null): ShellNavItem[];
export function parentPath(pathname: string, me: Me | null): string | null; // null = Hauptseite, kein „Zurück“
// useGoBack.ts
export function useGoBack(): { canGoBack: boolean; goBack: () => void };
// page-header-context.ts
export interface PageHeaderSlots { title: HTMLElement | null; action: HTMLElement | null }
export const PageHeaderContext: Context<PageHeaderSlots | null>;
// LargeTitle: zusätzliche Eigenschaft
headerAction?: ReactNode; // nur am Handy, rechts in der Kopfzeile
```

- [ ] **Step 1: Fehlschlagende Tests.**

```ts
labels(tabItems(admin)) → ['Übersicht', 'Erfassungen', 'Erfassen', 'Auswertungen', 'Mehr']
labels(tabItems(reader)) → ['Übersicht', 'Erfassungen', 'Auswertungen', 'Mehr']
labels(railItems(admin)) → ['Übersicht', 'Erfassen', 'Erfassungen', 'Auswertungen', 'Verwaltung']
railItems(readerMitAbrechnung).at(-1) → { to: '/admin/abrechnungskreise', label: 'Abrechnung' }
parentPath:
  '/', '/erfassen', '/erfassungen', '/auswertungen', '/mehr' → null
  '/admin', '/sync', '/passwort-aendern', '/2fa-einrichten' → '/mehr'
  '/admin/messstellen' → '/admin';  '/admin/messstellen/7' → '/admin/messstellen'
  '/admin/abrechnungskreise' → Admin '/admin', sonst '/mehr'
  '/admin/abrechnungskreise/3' → '/admin/abrechnungskreise'
  '/admin/abrechnungskreise/3/assistent' und '…/vergleich' → '/admin/abrechnungskreise/3'
  '/admin/abrechnungskreise/3/laeufe/9' → '/admin/abrechnungskreise/3'
  '/admin/abrechnungskreise/3/laeufe/9/anhang' → '/admin/abrechnungskreise/3/laeufe/9'
  '/verrechnung/4' → '/'
useGoBack:
  'geht einen Schritt zurück, wenn history.state.idx > 0'
  'geht direkt geöffnet zur übergeordneten Seite und ersetzt den Eintrag' // idx 0 oder fehlend
LargeTitle:
  'zeichnet den Titel am Handy als h1 in die Kopfzeile' // genau ein h1, innerhalb des Ziels
  'zeichnet den Titel ab 768 px auf der Seite'
  'zeichnet ihn ohne Rahmen auf der Seite'              // Kontext null
  'zeigt headerAction nur am Handy in der Kopfzeile'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** `react-router` führt in `window.history.state.idx` die Stelle im Verlauf; mit `typeof` prüfen, nicht umdeuten.
  `LargeTitle` nutzt `useIsDesktop()` und `createPortal`. `trailing` und `subtitle` bleiben auf der Seite; ohne beides bleibt dort am Handy
  kein leerer Abstand. `/erfassen`: QR-Knopf als `headerAction`, der bisherige Knopf neben der Auswahl bleibt nur ab `md`.
  Zurück-Links der Seiten nur noch ab `md` (`hidden md:inline-flex`).
- [ ] **Step 4:** → PASS, Gesamtprüfung, `git commit -m "feat(frontend): Seitentitel und Zurück für die Kopfzeile"`.

---

### Task 6: Neuer Rahmen

**Files:** Create `src/components/shell/{MobileHeader,TabBar,NavRail}.tsx`. Modify `src/components/AppShell.tsx` (+ Test),
`src/features/admin/AdminLayout.tsx`, `src/features/more/MorePage.tsx`, `src/features/dashboard/DashboardPage.tsx` (Titel „Übersicht“),
`src/features/readings/{RecordReadingPage,ReadingsListPage}.tsx` (Klebepositionen).

**Interfaces:** Consumes Task 5. Produces `MobileHeader({ onSearch, slotsRef })`, `TabBar({ pendingCount, pendingBadge })`,
`NavRail({ onSearch, onLogout, pendingCount, pendingBadge })`; `data-testid`: `app-mobile-header`, `app-tabbar`, `app-sidebar`,
`sidebar-nav`, `sidebar-footer`, `sidebar-profile`, `sidebar-logout`, `sidebar-search`, `sidebar-sync`, `sidebar-billing`,
`mobile-search`, `tabbar-sync-badge` bleiben, neu `header-back`.

- [ ] **Step 1: Tests anpassen und ergänzen.** Alle Rollen-, Abrechnungs-, Abmelde- und Sync-Tests bleiben inhaltlich. Die drei Tests zu Logo
  und Version entfallen zugunsten von: Version steht weder in Kopfzeile noch Leiste (`more-version` bleibt). Neu:

```ts
'zeigt fünf Reiter, einem Leser vier'
'öffnet die Suche mit ⌘K und Strg+K und verhindert die Browser-Funktion'
'öffnet mit ⌘K keine zweite Ebene, solange ein Dialog offen ist'
'zeigt Zurück auf Unterseiten, nicht auf Hauptseiten'
'zeigt auf /erfassen keine Suche in der Kopfzeile' // dort steht der QR-Knopf
'sperrt Abmelden offline'
'färbt den Reiter Mehr auf /admin und /sync als aktiv'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.**
  - **Kopfzeile** (`md:hidden`, klebend, `h-[var(--app-header)]`, `pt-safe-top`, `bg-brand text-on-brand`): Zurück 44 px | Titel
    (`text-title-3`, einzeilig gekürzt) | Aktionsziel | Suche 44 px.
  - **Tab-Leiste** (`h-[var(--app-tabbar)]`, `bg-bg`, Trennlinie): Symbol 22 px, Text 11 px ohne Umbruch bei 360 px; „Erfassen“ mit gelber Fläche
    hinter dem Symbol und `aria-label="Neue Erfassung"`; aktiv `text-primary-deep`.
  - **Leiste links** (`w-[104px]`, klebend, `h-dvh`, `bg-brand`): Logo, Einträge mit Symbol über Text (mindestens 60 px hoch, 13 px,
    `text-brand-muted`, aktiv `bg-white/15 text-on-brand`), Suchen, bei Bedarf „Synchroni­sierung“ mit weichem Trennzeichen und Anzahl,
    unten Profil und Abmelden. Oberer Abstand `max(1rem, env(safe-area-inset-top))`, damit das Logo nicht mehr angeschnitten ist. Die Mitte
    scrollt bei niedrigem Fenster in sich.
  - **`<main>`**: `overflow-x-clip`, nie eigener Scroll-Container, unten `pb-[calc(var(--app-bottom)+1rem)]`. `OfflineBanner` direkt unter der Kopfzeile.
  - Klebepositionen: Reiterleiste der Verwaltung `top-[var(--app-header)]`; Auswahlleiste der Erfassungen `top-[calc(var(--app-header)+.5rem)] md:top-[4.5rem]`;
    Speicherleiste im Erfassen `bottom-[var(--app-bottom)]`.
  - `MorePage`: Abschnitt „Auswertungen“ entfällt.
  - Fokusrahmen auf `bg-brand` in `on-brand`, sonst ist er dort unsichtbar.
- [ ] **Step 4:** → PASS, `wc -l src/components/AppShell.tsx` unter 200, Gesamtprüfung,
  `git commit -m "feat(frontend): neuer Rahmen mit Kopfzeile, Tab-Leiste und Seitenleiste"`.

---

### Task 7: Scrollposition und Seitenwechsel

**Files:** Create `src/components/shell/{useScrollRestoration,usePageTransition}.ts` (+ Tests). Modify `AppShell.tsx`, `TabBar.tsx`, `NavRail.tsx`.

**Interfaces:** Produces `useScrollRestoration(): void`, `usePageTransition(ref: RefObject<HTMLElement | null>): void`,
`useTabTap(): (to: string, e: MouseEvent) => void` (in `useScrollRestoration.ts`).

- [ ] **Step 1: Fehlschlagende Tests** (`window.scrollTo` als Spion, `document.documentElement.scrollHeight` gesteuert):

```ts
'beginnt eine neue Seite oben'                              // PUSH → scrollTo(0, 0)
'stellt nach Zurück die gemerkte Position wieder her'       // POP → scrollTo(0, 900)
'wartet, bis die Seite hoch genug ist'                      // Höhe wächst später → erst dann 900
'gibt auf, sobald der Nutzer selbst scrollt'                // wheel, touchstart oder keydown während des Wartens
'überschreibt die gemerkte Position beim Warten nicht'      // zwischenzeitliches scroll-Ereignis mit 0
'springt bei geänderten Filtern nicht'                      // REPLACE auf gleichem Pfad → kein scrollTo
'beginnt nach einer Umleitung auf einen anderen Pfad oben'  // REPLACE, anderer Pfad
'scrollt beim Antippen des aktiven Reiters nach oben'       // gleicher Pfad ohne Suchteil → kein neuer Verlaufseintrag
'navigiert normal, wenn der aktive Reiter einen Suchteil hat'  // /erfassen?mp=2 → /erfassen
'blendet beim Seitenwechsel ein, nicht bei Filterwechsel'
'blendet nicht ein bei „Bewegung reduzieren“'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** `history.scrollRestoration = 'manual'`. Positionen je `location.key` in einer `Map`, bei `pagehide` in `sessionStorage`
  (`app.scroll`, höchstens 50 Einträge), damit auch ein Neuladen die Stelle behält. Der aktuelle Schlüssel wechselt in `useLayoutEffect`. Warten mit
  `ResizeObserver` auf `document.body`, Abbruch nach 5 s. Übergang: `element.animate` nur auf `opacity` (0.3 → 1, 180 ms, `ease-out`), kein
  `transform`, weil das die feste Speicherleiste verschöbe; fehlt `animate`, entfällt er.
- [ ] **Step 4:** → PASS, Gesamtprüfung, `git commit -m "feat(frontend): Scrollposition bleibt beim Zurückgehen erhalten"`.

---

### Task 8: Erfassungsliste behält ihren Stand

**Files:** Create `src/features/readings/readingsListCache.ts` (+ Test). Modify `ReadingsListPage.tsx` (+ Test), `src/features/auth/AuthProvider.tsx` (+ Test).

**Interfaces:**

```ts
export interface ReadingsListSnapshot {
  query: string; // buildEntriesQuery(null, PAGE_SIZE)
  entries: EntryRead[]; total: number; nextCursor: string | null;
  servedAt: Date | null; fromCache: boolean;
  points: MeasuringPointRead[];
  filters: { location: Set<number | null>; type: Set<MeterType>; mp: Set<number>; obis: Set<string>; kind: Set<ItemKind>; search: string };
}
export function readReadingsListSnapshot(): ReadingsListSnapshot | null;
export function saveReadingsListSnapshot(s: ReadingsListSnapshot): void;
export function clearReadingsListCache(): void;
```

- [ ] **Step 1: Fehlschlagende Tests.**

```ts
'zeigt nach Zurück sofort alle nachgeladenen Einträge'      // 100 Einträge, kein „Lade…“
'aktualisiert nach Zurück im Umfang der geladenen Einträge' // Anfrage mit limit=100, danach weiter 100 sichtbar
'stellt nach Zurück die Filter wieder her, auch ohne „Filter merken“'
'öffnet über die Navigation frisch'                         // PUSH → limit=50, keine alten Filter
'verwirft gemerkte Einträge bei geändertem Zeitraum'        // Filter bleiben, Liste lädt neu
'ein Link mit ?mp= geht vor den gemerkten Filtern'
// AuthProvider.test: clearReadingsListCache wird bei Abmelden, 401 und Benutzerwechsel gerufen, wie clearDashboardCache
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Ein Modulspeicher mit genau einem Eintrag, gelesen nur bei `useNavigationType() === 'POP'`, einmalig im
  `useState`-Startwert. `ItemKind` zieht nach `readingsListCache.ts` um. `debouncedSearch` startet mit dem gemerkten Suchtext, sonst lädt die Liste
  doppelt. Die erste Anfrage nach Zurück nutzt `limit = min(max(PAGE_SIZE, entries.length), MAX_LIMIT)`; jede Filteränderung wieder `PAGE_SIZE`.
  Gespeichert wird nach jedem erfolgreichen Laden. Leeren in `purgeUserCaches()`.
- [ ] **Step 4:** → PASS, Gesamtprüfung, `git commit -m "feat(frontend): Erfassungsliste bleibt beim Zurückgehen stehen"`.

---

### Task 9: Bildschirmtastatur

**Files:** Create `src/components/shell/useKeyboardInset.ts` (+ Test). Modify `AppShell.tsx`, `src/styles/index.css`.

**Interfaces:** Produces `useKeyboardInset(): void`; setzt an `<html>` `data-keyboard="open"` und `--keyboard-inset` in px.

- [ ] **Step 1: Fehlschlagende Tests** (`window.visualViewport` als Attrappe mit `height`, `offsetTop`, `scale`; `innerHeight` 844):

```ts
'erkennt die Tastatur'                    // Feld im Fokus, height 500 → open, --keyboard-inset: 344px
'rechnet den verschobenen Ausschnitt ab'  // height 500, offsetTop 100 → 244px
'ignoriert die Adressleiste'              // height 780 → nicht offen (Schwelle 150 px)
'ignoriert Zoom mit zwei Fingern'         // height 422, scale 2 → nicht offen
'ignoriert verkleinerten Ausschnitt ohne Eingabefeld im Fokus'
'räumt beim Schließen und beim Verlassen auf'
'tut nichts ohne visualViewport'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Auf `resize` und `scroll` des `visualViewport` sowie `focusin`/`focusout` hören, in `requestAnimationFrame` gebündelt.
  CSS nur unter 768 px: `[data-keyboard='open'] { --app-bottom: var(--keyboard-inset) }` und Tab-Leiste `display: none`. „Speichern“ sitzt damit
  über der Tastatur, weil die Leiste seit Aufgabe 6 `--app-bottom` nutzt.
- [ ] **Step 4:** → PASS, Gesamtprüfung, `git commit -m "feat(frontend): Speichern sitzt über der Bildschirmtastatur"`.

---

### Task 10: Dialoge zum Wegziehen

**Files:** Modify `src/components/ui/Sheet.tsx` (+ Test), `src/styles/index.css`. Create `src/components/ui/useSheetDrag.ts`.

**Interfaces:** Produces `useSheetDrag(panelRef: RefObject<HTMLElement | null>, onClose: () => void)` → Zeiger-Handler für den Griffbereich.
`Sheet` behält seine Eigenschaften.

- [ ] **Step 1: Fehlschlagende Tests** (bestehende Sheet-Tests bleiben unverändert grün):

```ts
'schließt, wenn der Griff weit nach unten gezogen wird'         // 130 px → onClose einmal
'schließt bei schnellem Wischen auch auf kurzem Weg'            // 50 px in 50 ms
'federt bei kurzem Zug zurück'                                  // 40 px langsam → kein onClose, transform leer
'folgt nicht nach oben'                                         // −60 px → transform leer
'steht wieder an seinem Platz, wenn der Aufrufer offen lässt'   // onClose ändert open nicht
'bricht bei pointercancel ohne Schließen ab'
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Umsetzen.** Schwellen `CLOSE_DISTANCE_PX = 120`, `CLOSE_VELOCITY = 0.5` (px/ms) und dabei mindestens 30 px Weg. Griffbereich ist die
  Kopfzeile des Dialogs unter 768 px (`touch-action: none`), Zug auf dem Schließen-Knopf zählt nicht. Öffnen: unten einfahren (200 ms,
  `cubic-bezier(.2,.8,.2,1)`), ab 768 px nur einblenden. Schließen-Knopf am Handy 44 px.
- [ ] **Step 4:** → PASS, Gesamtprüfung, `git commit -m "feat(frontend): Dialoge lassen sich nach unten wegziehen"`.

---

### Task 11: Ansehen, nachmessen, dokumentieren

**Files:** Modify `docs/ui.md` (App-Shell, Seitenüberschrift, Datumsbereich, Leser-Navigation, Designregeln), `README.md:70`.

- [ ] **Step 1:** App gegen die isolierte Testdatenbank starten (erfundene Daten; eigene Ports, die laufenden Server und die Ports 8000, 5173, 8001
  und 5174 nicht anfassen). Alle Hauptseiten, Verwaltung, eine Detailseite, eine Abrechnung und die Anmeldung bei 375, 390, 768, 1200 und 1440 px
  hell und dunkel fotografieren und ansehen. Befunde in einem Durchgang beheben.
- [ ] **Step 2: Messen.** Erwartet:
  - 360 bis 1920 px: `document.documentElement.scrollWidth` höchstens gleich der Fensterbreite, auf jeder Seite aus Step 1.
  - Erfassungen nach „Weitere 50“ auf 900 px gescrollt, Messstelle geöffnet, Zurück: 900 ± 5 px. Neue Seite: 0.
  - Kontrast jedes sichtbaren Texts mindestens 4,5:1, hell und dunkel.
  - Genau ein `h1` je Seite, am Handy in der Kopfzeile.
  - Druckansicht des Rechnungsanhangs und der QR-Bögen unverändert ohne Rahmen.
- [ ] **Step 3:** Einen Stand offline erfassen und übertragen; die App einmal nur mit der Tastatur durchgehen (Leiste, ⌘K, Dialog, Zurück).
- [ ] **Step 4:** Abdeckung messen. `@vitest/coverage-v8` gehört nicht zum Projekt, deshalb in einer Kopie von `frontend/` unter `$TMPDIR`
  ergänzen und dort `vitest run --coverage` ausführen; `package.json` im Repo bleibt unberührt. Erwartet: jede neue Datei mindestens 80 %.
- [ ] **Step 5:** Doku nachführen: neue Farben und ihre Regeln (Gelb, `bg-brand`, Medienfarben nie auf `fill-strong`), Kopfzeile, Tab-Leiste, Leiste,
  Zeitraum bei den Filtern, Scrollverhalten, „nie `transform` um feste Leisten“. Gesamtprüfung, `git commit -m "docs: neue Oberfläche, Etappe 1"`.
- [ ] **Step 6:** Review des ganzen Branches. Danach fragen, ob hochgeladen und der Pull Request angelegt werden soll; Testplan enthält die Prüfung auf
  dem echten Handy (Tastatur, Wegziehen, Startbildschirm, Kopfzeile unter der Statusleiste). **Etappe 2 beginnt erst nach dieser Prüfung.**
