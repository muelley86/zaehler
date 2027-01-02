# Deployment

Die anfängerfreundliche, vollständige Schritt-für-Schritt-Anleitung mit
Container-Erstellung, Updates und Backups steht in:

→ [`deploy/lxc/README.md`](../deploy/lxc/README.md)

Alles läuft über ein zentrales Verwaltungsskript:
**`/opt/zaehler/repo/deploy/lxc/zaehler.sh`**

## Wichtigste Kommandos (im Container, als root)

| Aktion | Befehl |
|---|---|
| Erstinstallation | `bash zaehler.sh install` (whiptail-Wizard: Modus-Wahl, Admin-Daten, optionale Erweitert-Einstellungen, Bestätigung, dann Installation) |
| **Komplett-Update** (System + Tools + App) | `bash zaehler.sh upgrade-all` |
| Nur System (apt) | `bash zaehler.sh upgrade-system` |
| Nur Tools (uv + pnpm) | `bash zaehler.sh upgrade-tools` |
| Nur App-Code | `bash zaehler.sh upgrade-app` |
| Zeitzone setzen | `bash zaehler.sh set-timezone [zone]` (Default Europe/Berlin) |
| Sofort-Backup | `bash zaehler.sh backup` |
| Voll-Backup über die App-UI laden | Verwaltung ▸ **Sicherung ▸ „Backup laden"** (ZIP aus SQLite-Snapshot, Fotos und Manifest, ohne SSH; Einspielen über Verwaltung ▸ Sicherung ▸ Wiederherstellung) — siehe [README](../deploy/lxc/README.md) |
| Backup einspielen | `bash zaehler.sh restore <datei.gz>` (nur die `.db.gz`-Sicherungen von `zaehler.sh backup`, nicht das ZIP aus der App-UI) |
| 00:00-Readings → Vortag 23:59:59 | `sudo zaehler repair-midnight-readings [--apply]` (Default Dry-Run; sichert vor `--apply`) |
| Naiv-UTC-Altdaten korrigieren | `sudo zaehler repair-legacy-timestamps [--apply]` (Default Dry-Run; sichert vor `--apply`) |
| Status-Bericht | `bash zaehler.sh status` |
| Weiteren Admin nachträglich anlegen | `cd /opt/zaehler/repo/backend && uv run python -m meters.cli create-admin --username admin --password '…' --force-change` |

## Datenpfad

- DB-Datei: `/opt/zaehler/data/meters.db`
- Fotos: `/opt/zaehler/repo/data/media/photos/`
- Konfiguration: `/opt/zaehler/data/meters.env`
- Backups: `/opt/zaehler/backups/` (Datenbank und Fotos als getrennte Archive)

Die `data/`- und `backups/`-Verzeichnisse werden vom Skript **nie** gelöscht
oder überschrieben. Verlierst du sie trotzdem (z. B. weil der ganze Container
gelöscht wird), hilft nur ein externes Backup.

## Zeitzone

Der Installer setzt die Container-Zeitzone auf **Europe/Berlin**
(`timedatectl set-timezone Europe/Berlin`, DST automatisch); die systemd-Unit
setzt zusätzlich `TZ=Europe/Berlin` für den App-Prozess. Das betrifft **Logs,
den Backup-Timer und Datei-Zeitstempel** — sie laufen damit in Lokalzeit statt
UTC.

**Wichtig:** Erfassungs-/Verbrauchsdaten werden in der DB bewusst in **UTC**
gespeichert und vom Browser in die lokale Zeit umgerechnet — daran ändert die
Container-Zeitzone nichts.

Auf einem bestehenden Container, der noch auf UTC steht, nachträglich:

```bash
sudo zaehler set-timezone        # Europe/Berlin (idempotent)
```

`upgrade-app`/`upgrade-all` setzen die Zeitzone seit v2.33.1 außerdem bei jedem
Lauf idempotent mit — Bestands-Container konvergieren also automatisch beim
nächsten Update auf Europe/Berlin.

## Update-Strategie

Der `upgrade-all`-Workflow ist konservativ:

1. **System** — `apt update && apt upgrade && apt autoremove`. Gibt Hinweis,
   wenn ein Reboot wegen Kernel-Update nötig ist.
2. **Tools** — `uv self update`, `pnpm self-update`. Hält die Toolchain
   automatisch aktuell.
3. **App** —
   1. Vor jeder Aktion automatisches Backup; scheitert es, bricht das Update ab
      (bewusst ohne Sicherung: `--skip-backup`)
   2. Code-Update via `git pull --ff-only`
   3. Backend-Abhängigkeiten via `uv sync --frozen`
   4. Frontend-Build via `pnpm install --frozen-lockfile && pnpm build`
   5. Datenbank-Migrationen via `uv run alembic upgrade head`
   6. Service-Neustart

Schlägt einer der Schritte 3.2-3.5 fehl, bleibt der alte Service laufen — die
SQLite-Datei wird nicht angefasst, du hast trotzdem ein frisches Backup, und
kannst den Fehler in Ruhe beheben.

**Rollback auf eine Version vor der Rolle `reader`:** Die Rolle brauchte keine
Migration — `user.role` ist ein `VARCHAR(16)` ohne CHECK-Constraint. Eine ältere
App-Version kennt den Wert `reader` aber nicht und scheitert beim Laden eines
solchen Benutzers (SQLAlchemy: `LookupError … is not among the defined enum
values`), also bei dessen Login und überall, wo die Benutzerzeile gelesen wird.
Vor dem Zurückrollen deshalb alle Leser auf eine andere Rolle umstellen
(Admin ▸ Benutzer). Wer den Rollback bereits ohne diesen Schritt gemacht hat,
setzt die Rolle der betroffenen Benutzer direkt in der Datenbank um.

Für regelmäßige automatische Updates (z. B. wöchentlich) kann ein einfacher
Cron-Job eingerichtet werden — siehe README, Abschnitt 6.
