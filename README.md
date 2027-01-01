# Zählerstand-App

Self-hosted Webapp zur Erfassung und Historisierung von Strom-, Wasser- und
Heizungs-Zählerständen für einen Privathaushalt. Läuft als einzelner
Python-Prozess (FastAPI + Uvicorn), Daten in SQLite, Frontend ist eine React-SPA,
die direkt vom Backend ausgeliefert wird. Keine Cloud, keine externen
Abhängigkeiten zur Laufzeit.

Die fachliche Spezifikation steht in [`CLAUDE.md`](./CLAUDE.md).

> Anfänger? In [`docs/anleitung.md`](./docs/anleitung.md) steht eine
> kompakte Schritt-für-Schritt-Anleitung für Container-Installation,
> eigene Code-Änderungen nach GitHub pushen und Container-Updates.

## Funktionsumfang (Stand: aktuell)

- Mehrere Messstellen-Typen: **Strom** (mit HT/NT und bidirektional),
  **Wasser** und **Heizung** (Öl, Gas, Hackschnitzel, Holz, Fernwärme — mit
  frei wählbaren Registern, z. B. Tankstand, Betriebsstunden, Lieferungen).
- Mehrere **Erfassungen pro Tag** mit voller Plausibilitätsprüfung für
  kumulative Zähler (Wert darf nicht zurückgehen, auch bei Rückdatierung).
- **Heizöl-Tank**: Bestand, Lieferungen erfassen, Bestandskorrektur,
  Tankvolumen + Prozent-Anzeige.
- **Standorte** zentral verwalten, **Benutzerverwaltung** mit den Rollen
  Admin, Erfasser und Leser (nur lesend, z. B. für die Buchhaltung) und
  erzwungenem Passwortwechsel beim ersten Login.
- **Zwei-Faktor-Authentisierung (TOTP)** pro Benutzer in den Einstellungen
  aktivierbar — kompatibel mit Google Authenticator / Authy / 1Password /
  Bitwarden, plus 10 single-use Backup-Codes.
- **Audit-Log** über alle Änderungen, inkl. 2FA-Events.
- **Dashboard** in einem Request: Verbrauchs-Kacheln je Zählerart mit
  Veränderung gegenüber dem gleich langen Vorzeitraum, Hinweise (Messstellen,
  die nie oder länger als ihr Ableseintervall nicht abgelesen wurden — je
  Messstelle einstellbar, Standard 35 Tage —, Verbrauch mehr als
  ±30 % vom Vorzeitraum abweichend — mit Direktlink zum Erfassen),
  Top-Verbraucher je Zählerart und Filter nach Hauptstandort, Eigentümer,
  Zählerstandort, Zählerart, Messstelle und verrechneter Messstelle. Auf dem
  Handy liegen die Filter in einem Bottom-Sheet mit entfernbaren Chips, am
  Desktop inline. Verbrauchs-Diagramme gibt es auf dem Dashboard nicht mehr —
  dafür in den Auswertungen.
  Der Zeitraum gilt app-weit (auch für Erfassungen und Auswertungen), startet
  standardmäßig mit dem letzten und dem laufenden Monat, lässt sich mit den
  Pfeilen monatsweise blättern und über „Datum zurücksetzen" jederzeit wieder
  auf den Standard stellen. Zurückblättern zeigt bereits geladene Zeiträume
  sofort aus dem Client-Cache.
- **Auswertungen** mit explizitem „Auswerten"-Button: Gruppierung, Zeitraum,
  Auflösung, Perioden-Vergleich und Filter einstellen (oder eine gespeicherte
  Auswertung anklicken — sie steht immer ganz oben und übernimmt nur die
  Filter), dann auswerten. Das Ergebnis lässt sich als Tabelle oder auf Wunsch
  als Diagramm anzeigen (Balken je Gruppe bei „Gesamt"/Vergleich, Verlauf als
  Linie oder Balken bei Tag/Woche/Monat/Jahr); das Diagramm wird erst beim
  Umschalten geladen. Im Perioden-Vergleich stehen die beiden Zeiträume als
  Spalten nebeneinander, beschriftet mit ihrem Datumsbereich; Periode 2 ist
  wahlweise Vorjahr, Vorperiode oder frei wählbar. Filter nach einzelnen
  Messstellen und „Filter zurücksetzen" für den Standardzustand.
- **CSV-Export** auf der Erfassungs-Seite und in den Auswertungen.
- **Offline-Erfassung (PWA)** — als App installierbar („Zum Home-Bildschirm");
  Zählerstände (inkl. Fotos) lassen sich ohne Serververbindung erfassen und
  synchronisieren automatisch, sobald die App den Server wieder erreicht —
  nach Netzfehlern wiederholt die App den Sync selbsttätig (Backoff bis
  5 min); Konflikte werden unter „Synchronisierung" zur Entscheidung
  angeboten. Noch nicht übertragene Einträge bleiben in der Erfassungsliste
  sichtbar und gelten beim Erfassen als „letzter Stand (ausstehend)". Die
  Sync-Seite zeigt die Speicherbelegung und warnt, wenn Einträge mehrere
  Tage unsynchronisiert liegen; auf iOS empfiehlt die App die Installation
  (schützt vor Safaris 7-Tage-Speicherbereinigung). Historische Daten
  bleiben offline als letzter bekannter Stand sichtbar.
- **Ruhige Oberfläche** in Tannengrün und Weiß, Gelb nur für die wichtigste Handlung.
  Light/Dark-Modus gleichrangig (System-Setting + manueller Toggle), Schrift
  Atkinson Hyperlegible Next mit gut unterscheidbaren Ziffern. Mobil Kopfzeile und
  Tab-Leiste, ab 768 px Leiste links; Zurück führt an die alte Stelle der Liste.

## Repo-Struktur

```
backend/    FastAPI + SQLAlchemy 2 + Alembic, verwaltet mit uv
frontend/   React 19 + Vite 8 + TypeScript + Tailwind 4, gebaut mit pnpm
docs/       Architektur-, Datenmodell-, Auth-, API-, Deployment-Notizen
deploy/     systemd-Unit + Bootstrap-/Update-/Backup-Skripte für LXC
data/       SQLite-DB zur Laufzeit (Inhalte git-ignoriert)
```

## Schnellstart auf dem Entwicklungsrechner

```sh
# Backend
cd backend
uv sync
uv run alembic upgrade head
uv run python -m meters.cli create-admin --username admin --password 'admin-pass-12345'
# optional: synthetische Monatsstände 2025 für den Perioden-Vergleich (rückbaubar mit --remove --apply)
uv run python -m meters.cli seed-readings --year 2025 --apply
uv run uvicorn meters.main:app --reload

# Frontend (zweites Terminal)
cd frontend
pnpm install
pnpm dev
```

→ App auf http://localhost:5173 (Vite proxyt `/api/*` an Port 8000).

## Produktion — LXC-Container

Die ausführliche, anfängerfreundliche Anleitung mit Container-Erstellung,
Backups und Updates steht in **[`deploy/lxc/README.md`](./deploy/lxc/README.md)**.

**Installation in einem Befehl** — im frischen Debian-13-Container als `root`:

```sh
bash -c "$(curl -fsSL https://raw.githubusercontent.com/muelley86/zaehler/main/deploy/lxc/install.sh)"
```

Der Bootstrap zieht das Repo, danach läuft der whiptail-Wizard durch alle
Eingaben (Admin-Username + Passwort, optional Bind-Host/Port, Backup-Zeit).
Am Ende zeigt der Wizard die App-URL.

Spätere Komplett-Updates (System, Tools, App) — **ein Befehl**:

```sh
sudo zaehler upgrade-all
```

Granulare Kommandos: `upgrade-system`, `upgrade-tools`, `upgrade-app`,
`backup`, `restore`, `rollback`, `reset-password`, `configure-network`,
`audit`, `status`, `help`. App-Updates legen automatisch ein DB-Backup
an. `data/meters.db` wird durch das Skript **niemals** verändert oder
überschrieben.

> **Container vor v2.4.0?** Erstes Update braucht einen einmaligen
> Bootstrap aus GitHub — Anleitung in
> [`deploy/lxc/README.md`](./deploy/lxc/README.md#erstes-update-auf-einem-alten-container-vor-v240).
> Danach reicht `sudo zaehler upgrade-all` für alle weiteren Updates.

Nach dem Install ist die App **immer** per `http://<container-ip>:8000`
direkt im LAN erreichbar — kein manuelles Editieren von `meters.env`
nötig. Wer HTTPS via Reverse-Proxy nachschalten will, ruft danach
`zaehler.sh configure-network` auf — geführter Wizard, drei Topologien
(LAN-only / Proxy auf anderem Host / Proxy auf gleichem Host), schreibt
alle nötigen Werte automatisch. Hinweis: Für den **Offline-Kaltstart**
der PWA (App ohne Netz öffnen, s. Funktionsumfang) braucht der Browser
einen Secure Context — wer die Offline-Funktion nutzen will, sollte die
HTTPS-Variante einrichten; bei Direkt-HTTP funktioniert online alles wie
gehabt, und Netzabbrüche in geöffneter App werden ebenfalls abgefangen.

## Backup & Wiederherstellen

Gesichert werden die SQLite-Datenbank `/opt/zaehler/data/meters.db`
(Messstellen, Erfassungen, Lieferungen, Benutzer, Sessions, 2FA-Secrets,
Audit-Log) und die Fotos unter `/opt/zaehler/repo/data/media/photos/` als
eigenes Archiv `photos-….tar.gz`. Die Konfigurationsdatei `meters.env` mit
dem Server-Secret-Key musst du **separat einmalig** sichern (z. B. nach
dem `install`-Wizard).

**Wann ein Backup entsteht:**

| Auslöser                             | Wann                                                       |
| ------------------------------------ | ---------------------------------------------------------- |
| systemd-Timer `zaehler-backup.timer` | täglich um die im Wizard gewählte Uhrzeit (Default 03:30)  |
| Vor jedem `upgrade-app` / `rollback` | automatisch — Sicherheitsnetz vor Code-Änderungen          |
| Manuell                              | `sudo bash /opt/zaehler/repo/deploy/lxc/zaehler.sh backup` |

Snapshots laufen über SQLites Online-`.backup`-Befehl — kein
Service-Stopp, kein Lock. Anschließend `gzip`. Ablage in
`/opt/zaehler/backups/` mit `0700`-Permissions; Retention: die jüngsten
30 Datenbank-Snapshots und 7 Foto-Archive, ältere werden automatisch
gelöscht (`KEEP` bzw. `KEEP_PHOTOS`, siehe `backup.sh`).

**Wiederherstellen:**

```sh
sudo bash /opt/zaehler/repo/deploy/lxc/zaehler.sh restore \
  /opt/zaehler/backups/meters-YYYYMMDD-HHMMSS.db.gz
```

Das Skript prüft zuerst das Archiv, stoppt dann den Service, schiebt die
aktuelle DB als `meters.db.broken-<datum>` beiseite (geht nicht verloren),
spielt das Backup ein, zieht das Schema nach und startet den Service. Hängt der nach 2 Sekunden noch nicht
oder crasht, blockt das Skript — die alte DB liegt unangetastet daneben
und kann zurückgeschoben werden.

**Externe Sicherung** (lokale Backups schützen nicht vor
Storage-Defekt). Auf dem Proxmox-Host:

```sh
pct pull <id> /opt/zaehler/backups/meters-<datum>.db.gz \
  /var/backups/zaehler/meters-<datum>.db.gz
pct pull <id> /opt/zaehler/backups/photos-<datum>.tar.gz \
  /var/backups/zaehler/photos-<datum>.tar.gz
```

Cron-Beispiel und vollständige Anleitung: `docs/anleitung.md` Teil 4
und `deploy/lxc/README.md` "Backups verstehen und einspielen".

## Tests, Lint, Typcheck

```sh
# Backend
cd backend
uv run ruff check .
uv run ruff format --check .
uv run mypy
uv run pytest

# Frontend
cd frontend
pnpm lint
pnpm format:check
pnpm type-check
pnpm test --run
pnpm build
```

## Konfiguration (`meters.env`)

Alle Einstellungen via Umgebungsvariablen (Präfix `METERS_`). Im LXC-Setup
liegen sie in `/opt/zaehler/data/meters.env`. Statt die Datei von Hand zu
editieren, am besten geführt anpassen:

- `sudo zaehler configure` — die meisten der unten gelisteten Werte einzeln, je mit
  kurzer Erklärung (Session, Login-Limits, bcrypt, 2FA-Pflicht, Foto-Limit, …);
  startet den Dienst danach neu.
- `sudo zaehler configure-network` — die **Netzwerk-/Proxy-Topologie** als
  sicheres Bundle (lan-only / proxy-same / proxy-external), siehe
  [`deploy/lxc/README.md`](./deploy/lxc/README.md) Abschnitt 4/6.

**Kern / Secret**

| Variable                        | Default                      | Bedeutung                                                                                           |
| ------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------- |
| `METERS_SECRET_KEY`             | `change-me-in-production`    | Server-Geheimnis für Session-Token-HMAC — **Pflicht in Produktion** (Boot bricht sonst ab)          |
| `METERS_DATABASE_URL`           | `sqlite:///./data/meters.db` | SQLite-Pfad                                                                                         |
| `METERS_DEBUG`                  | `False`                      | Nur Entwicklung. In Produktion `False` lassen (sonst `/docs` + Tracebacks offen)                    |
| `METERS_MEDIA_DIR`              | `…/data/media/photos`        | Ablage der Reading-Fotos                                                                            |
| `METERS_PHOTO_MAX_UPLOAD_BYTES` | `20971520` (20 MB)           | Max. Roh-Upload pro Foto (zusätzlich fest max. 64 Megapixel, geprüft vor dem Decode)               |
| `METERS_REQUEST_MAX_BODY_BYTES` | `26214400` (25 MB)           | Max. Request-Body mit Login (mind. Foto-Limit + 1 MB; Restore hat eigenes Limit). Ohne Login: 64 KB |
| `METERS_BACKUP_MAX_UPLOAD_BYTES` | `1073741824` (1 GB)         | Max. Größe eines Voll-Backups beim Wiederherstellen über die App; der Reverse-Proxy braucht ein passendes Limit |
| `METERS_TIMEZONE`               | `Europe/Berlin`              | Zeitzone für reine Datumsangaben und Exporte (gespeichert wird UTC)                                  |

**Abrechnung**

| Variable                                       | Default | Bedeutung                                                                                          |
| ---------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------- |
| `METERS_BILLING_MAX_READING_GAP_DAYS`          | `3`     | Warnung, wenn der Monatsendstand weiter als so viele Tage von der nächsten Ablesung entfernt ist   |
| `METERS_BILLING_CONSUMPTION_DEVIATION_PERCENT` | `50`    | Hinweis, wenn der Verbrauch einer Zeile um mehr als so viel Prozent vom Vormonat abweicht          |

**Authentifizierung / Session**

| Variable                        | Default | Bedeutung                                                                                           |
| ------------------------------- | ------- | --------------------------------------------------------------------------------------------------- |
| `METERS_SESSION_LIFETIME_DAYS`  | `30`    | Cookie-Lebensdauer ab Anmeldung                                                                     |
| `METERS_BCRYPT_ROUNDS`          | `12`    | Bcrypt-Cost-Faktor                                                                                  |
| `METERS_LOGIN_MAX_ATTEMPTS`     | `5`     | Login-Fehlversuche pro IP im Zeitfenster                                                            |
| `METERS_LOGIN_WINDOW_SECONDS`   | `60`    | Zeitfenster für die Fehlversuch-Zählung                                                             |
| `METERS_LOGIN_LOCKOUT_SECONDS`  | `900`   | Sperrdauer nach Überschreiten                                                                       |
| `METERS_REQUIRE_TOTP_FOR_ADMIN` | `False` | `True` ⇒ Admins müssen 2FA einrichten, bevor sie etwas anderes tun (Opt-in, für Internet empfohlen) |

**Netzwerk & Reverse-Proxy** — i. d. R. via `configure-network` gesetzt

| Variable                 | Default   | Bedeutung                                                                                         |
| ------------------------ | --------- | ------------------------------------------------------------------------------------------------- |
| `METERS_BIND_HOST`       | `0.0.0.0` | Auf `127.0.0.1`, sobald ein Proxy auf demselben Host davor steht                                  |
| `METERS_BIND_PORT`       | `8000`    | TCP-Port                                                                                          |
| `METERS_COOKIE_SECURE`   | `False`   | **`True`, sobald HTTPS davor steht** — sonst geht das Session-Cookie im Klartext                  |
| `METERS_COOKIE_SAMESITE` | `strict`  | `strict` oder `lax`                                                                               |
| `METERS_TRUST_PROXY`     | `False`   | `True` **nur** mit vertrauenswürdigem Proxy davor (wertet `X-Forwarded-For` aus)                  |
| `METERS_ALLOWED_ORIGINS` | (leer)    | Komma-Liste erlaubter Origins für mutierende Requests (CSRF), z. B. `https://zaehler.example.com` |

**Internet-Härtung** — nur bei öffentlicher Erreichbarkeit nötig, alle Opt-in

| Variable                   | Default | Bedeutung                                                                                                                          |
| -------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `METERS_PUBLIC_FACING`     | `False` | `True` ⇒ Boot **bricht ab**, wenn `cookie_secure=False` — verhindert versehentliches Klartext-Cookie online                        |
| `METERS_TRUSTED_PROXY_IPS` | (leer)  | Komma-Liste; `X-Forwarded-For` wird nur akzeptiert, wenn die direkte Verbindung von einer dieser Proxy-IPs kommt (Spoofing-Schutz) |
| `METERS_PUBLIC_BASE_URL`   | (leer)  | Feste `https://…`-Basis für gedruckte QR-Links (sonst evtl. interne `http://`-URL auf den Etiketten)                               |

### Sichere Setups (Kurzrezepte)

- **Nur Heimnetz (Default):** nichts zu tun — `http://<lxc-ip>:8000`.
- **HTTPS, Proxy auf gleichem Host:** `sudo zaehler configure-network → proxy-same`
  (setzt `bind_host=127.0.0.1`, `cookie_secure=True`, `trust_proxy=True`, `public_facing=True`).
- **Internet, Proxy auf anderem Host:** `sudo zaehler configure-network → proxy-external`
  (zusätzlich `trusted_proxy_ips`). **Firewall Pflicht:** aus dem Internet nur den Proxy
  (`:443`), den App-Port `:8000` nie forwarden. Details: `deploy/lxc/README.md` Abschnitt 6.

Für Internet-Betrieb zusätzlich `METERS_REQUIRE_TOTP_FOR_ADMIN=True` und 2FA für alle Accounts.

## Lizenz / Status

Privates Hobby-Projekt, öffentlich gemacht, damit der Bootstrap-Einzeiler
ohne Auth funktioniert. Es gibt keine Veröffentlichungs- oder
Support-Verpflichtung. Konventionen sind in `CLAUDE.md` beschrieben.

**Sicherheits-Hinweis:** Das Repo enthält bewusst **keine** Geheimnisse —
Secrets (Session-Key, DB-Pfad, etc.) liegen in `meters.env` außerhalb des
Repos und werden bei der Erstinstallation zufällig generiert. Wenn du den
Code forkst, prüfe vor jedem Commit, dass keine eigenen Konfig-Daten oder
Backups versehentlich mitcommittet werden (das `.gitignore` blockt
`.env`, `*.db` und `data/` standardmäßig).
