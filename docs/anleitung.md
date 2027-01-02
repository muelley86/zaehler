# Schritt-für-Schritt-Anleitung für Anfänger

Diese Anleitung beschreibt acht Dinge in voller Länge — auch wenn du
Linux, Git oder Container noch nie wirklich benutzt hast:

1. **Teil 1** — Wie du die Zählerstand-App in einen LXC-Container installierst.
2. **Teil 2** — Wie du am Code Änderungen vornimmst und nach GitHub hochlädst.
3. **Teil 3** — Wie der Container die neuen Versionen bekommt.
4. **Teil 4** — Was tun, wenn etwas nicht klappt.
5. **Teil 5** — HTTPS-Reverse-Proxy mit Caddy einrichten.
6. **Teil 6** — Zwei-Faktor-Authentisierung (2FA) aktivieren.
7. **Teil 7** — Versionen taggen und im Notfall zurückrollen.
8. **Teil 8** — Zähler ablesen und Verbräuche ansehen.

Was du **vorab brauchst**:

- Einen Proxmox-Host (oder einen anderen LXC-fähigen Linux-Host).
- Einen GitHub-Account (für Teil 2).
- Auf deinem **eigenen PC**: einen Texteditor (z. B. VS Code) und
  installiertes `git`. Auf macOS reicht `brew install git`, auf Windows
  [git-scm.com](https://git-scm.com/download/win), auf Linux liefert dein
  Paketmanager das Paket.

Alle Befehle in Code-Blöcken sind zum **Kopieren und Einfügen** gedacht. Wenn
in einem Befehl `…` steht, musst du diesen Teil durch deinen eigenen Wert
ersetzen.

---

## Teil 1 — App im Container installieren

### 1.1 Container anlegen

In Proxmox einen neuen Container erstellen mit folgenden Werten:

| Einstellung | Wert |
|---|---|
| Vorlage | `debian-13-standard` |
| Hostname | `zaehler` (oder ein anderer freier Name) |
| RAM | **2048 MB** (1 GB ist zu wenig fürs Frontend-Build) |
| Swap | 1024 MB |
| Festplatte | 4 GB |
| CPU | 1 Core |
| Netzwerk | DHCP oder feste IP |
| Unprivileged | Ja |
| Nesting | Ja |

Wenn du lieber per Shell arbeitest — auf dem Proxmox-**Host**:

```bash
pct create 200 local:vztmpl/debian-13-standard_*.tar.zst \
  --hostname zaehler --cores 1 --memory 2048 --swap 1024 \
  --rootfs local-lvm:4 --net0 name=eth0,bridge=vmbr0,ip=dhcp \
  --unprivileged 1 --features nesting=1 --start 1
```

In den Container einsteigen:

```bash
pct enter 200
```

(Die `200` ist die Container-ID — falls du eine andere gewählt hast, nimm
deine.)

### 1.2 Die Installation in einer Zeile

Im Container — du bist dort automatisch als `root` — fügst du **diese eine
Zeile** ein:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/muelley86/zaehler/main/deploy/lxc/install.sh)"
```

Was passiert:

1. Mindest-Pakete werden installiert (`curl`, `git`, `sudo`, `whiptail`).
2. Ein System-Benutzer `zaehler` wird angelegt.
3. Das Repository wird nach `/opt/zaehler/repo` geklont.
4. Der **Wizard** öffnet sich (blaue Dialog-Boxen).

### 1.3 Den Wizard durchklicken

Mit den **Pfeiltasten** navigierst du, mit **Tab** wechselst du zwischen
Auswahl und „OK"/„Cancel", mit **Enter** bestätigst du.

| Dialog | Was du tust |
|---|---|
| Willkommen | „Ja" wählen — fortfahren |
| Installations-Modus | „Standard" auswählen (Defaults reichen) |
| Admin-Username | Deinen gewünschten Benutzernamen eingeben (z. B. `kmueller`) |
| Admin-Passwort | Mindestens 12 Zeichen — wird beim ersten Login wieder geändert |
| Passwort bestätigen | Gleiches Passwort nochmal |
| Reverse-Proxy-Domain *(optional)* | Domain eintragen, wenn die App **zusätzlich** über einen HTTPS-Proxy (NPM/Caddy/nginx) erreichbar sein soll — sonst leer lassen. **Die App ist unabhängig davon immer per `http://<container-ip>:8000` direkt im LAN erreichbar.** |
| Bereit zur Installation | Werte prüfen — „Ja" |

> **Garantie zum IP-Zugriff**: Egal was du im Wizard wählst — der
> `BIND_HOST` ist nach der Installation immer `0.0.0.0`. Die App
> antwortet immer auf `http://<container-ip>:8000`. Die optionale
> Reverse-Proxy-Domain trägt nur einen zusätzlichen erlaubten Origin
> in `META_ALLOWED_ORIGINS` ein (CSRF-Whitelist), ändert aber nichts
> am Bind. Wenn du später auf strikt HTTPS-only umstellen willst,
> dafür gibt es das `configure-network`-Kommando (siehe Teil 5.3).

> Hinweis zur Zwei-Faktor-Authentisierung: 2FA wird **nicht** im Wizard
> aktiviert. Sie ist optional und kann später pro Benutzer in **Mehr →
> Zwei-Faktor-Authentisierung** eingeschaltet werden. Genaue Anleitung in
> Teil 6 dieser Doku.

Dann läuft die eigentliche Installation 3–8 Minuten durch. Du siehst farbige
`✓`- und `▸`-Zeilen für jeden der 10 Schritte. Am Ende ein Dialog mit der
**App-URL**.

### 1.4 Im Browser öffnen

Beim allerersten Login (frisch nach `install`) reichen Username und
Passwort — die App leitet dich auf den Force-Change-Dialog, du setzt ein
eigenes Passwort, fertig. **Wenn du später 2FA aktivierst** (Teil 6),
kommt nach Username/Passwort ein zusätzlicher Schritt mit einem
6-stelligen Code aus deiner Authenticator-App.

Falls du die URL aus dem Dialog nicht mehr hast, im Container die IP
ermitteln:

```bash
hostname -I
```

Im Browser z. B. `http://10.10.2.38:8000` aufrufen → mit Admin-Username +
Passwort einloggen → Force-Change-Dialog → ein eigenes neues Passwort
setzen → fertig.

---

## Teil 2 — Änderungen machen und auf GitHub pushen

Hier arbeitest du **nicht im Container**, sondern auf deinem eigenen PC.

### 2.1 Repository einmalig auf den eigenen PC klonen

```bash
git clone https://github.com/muelley86/zaehler.git
cd zaehler
```

(Wenn du kein Schreibrecht am Repo hast, brauchst du einen *Fork* — das ist
ein eigener Klon des Repos in deinem GitHub-Account. In dem Fall ersetze
`muelley86` durch deinen GitHub-Namen.)

### 2.2 Änderungen vornehmen

Öffne den Ordner in deinem Editor (`code .` für VS Code) und ändere, was
du ändern willst — z. B. einen Tippfehler in einer Datei oder einen Text in
der Oberfläche.

### 2.3 Aktuellen Stand kontrollieren

```bash
git status
```

Zeigt dir, welche Dateien du geändert hast.

```bash
git diff
```

Zeigt dir **was** sich genau geändert hat (mit `q` schließt du das wieder).

### 2.4 Änderungen einpacken (stagen + committen)

```bash
git add .
```

(Sammelt alle deine Änderungen.)

```bash
git commit -m "fix: Tippfehler in Login-Seite korrigiert"
```

Die Commit-Nachricht ist eine **kurze Beschreibung**, was du gemacht hast.
Konvention im Projekt:

| Präfix | Wofür |
|---|---|
| `feat:` | Neue Funktion |
| `fix:` | Fehlerbehebung |
| `chore:` | Aufräumen, Werkzeug-Updates |
| `refactor:` | Umbau ohne Verhaltensänderung |
| `docs:` | Doku-Änderung |

Beispiele für gute Nachrichten:

- `feat: CSV-Export für Erfassungen ergänzt`
- `fix: Datum wird nicht mehr falsch gerundet`
- `docs: README um Kapitel zur Tankberechnung erweitert`

### 2.5 Hochladen zu GitHub

```bash
git push
```

GitHub verlangt beim ersten Mal eine Authentifizierung (Login per Browser
oder Personal Access Token). Wenn das einmal eingerichtet ist, reicht ab
da `git push` allein.

### 2.6 Nachprüfen, dass es geklappt hat

```bash
git log --oneline -5
```

Der oberste Eintrag muss deine neue Commit-Nachricht sein. Auf
`https://github.com/muelley86/zaehler/commits/main` siehst du dasselbe.

### 2.7 Falls du dir unsicher bist

Du kannst Änderungen **vor** dem `git add` jederzeit verwerfen:

```bash
git restore <datei>      # diese eine Datei zurücksetzen
git restore .            # alle ungestageten Änderungen zurücksetzen
```

**Nach** dem Commit aber **vor** dem Push:

```bash
git reset --soft HEAD~1   # letzten Commit rückgängig, Änderungen bleiben
```

**Nach** dem Push: nicht mehr einfach rückgängig — schreib lieber einen
neuen Commit, der den Fehler korrigiert.

---

## Teil 3 — Container auf den neuen Stand bringen

Nach jedem `git push` muss der Container die Änderungen aktiv abholen. Im
Container — als `root` — ein einziger Befehl:

```bash
sudo bash /opt/zaehler/repo/deploy/lxc/zaehler.sh upgrade-app
```

Der macht der Reihe nach:

1. Ein Backup der aktuellen Datenbank.
2. `git pull` (zieht deine neuen Commits).
3. `uv sync` (Python-Pakete aktualisieren, falls Änderungen).
4. `pnpm install + build` (Frontend neu bauen).
5. `alembic upgrade head` (Datenbank-Migrationen, falls welche neu sind).
6. systemd-Unit synchronisieren, Service neu starten.

Schlägt einer dieser Schritte fehl, bleibt der **alte** Service laufen — die
DB-Datei wird nicht angefasst, du hast trotzdem ein frisches Backup.

Komplett-Update inklusive System-Pakete und Toolchain:

```bash
sudo bash /opt/zaehler/repo/deploy/lxc/zaehler.sh upgrade-all
```

---

## Teil 4 — Wenn etwas nicht klappt

### App nicht erreichbar

1. Service-Status prüfen:

   ```bash
   sudo bash /opt/zaehler/repo/deploy/lxc/zaehler.sh status
   ```

2. Live-Logs anschauen:

   ```bash
   sudo journalctl -u zaehler.service -f
   ```

   Mit `Strg+C` schließt du das wieder.

### QR-Code führt auf `http://` statt `https://`

Die Adresse steht fest im gedruckten QR-Code — ein altes Etikett ändert sich
nicht mehr. Im Container prüfen:

```bash
grep PUBLIC_BASE_URL /opt/zaehler/data/meters.env
curl -sI http://zaehler.example.com/q/TEST | grep -i -E '^(HTTP|location)'
```

- **`METERS_PUBLIC_BASE_URL` leer oder fehlt:** neue Etiketten bekommen
  `http://`. `configure-network` erneut durchlaufen (Teil 5.3) oder
  `METERS_PUBLIC_BASE_URL=https://zaehler.example.com` eintragen und
  `systemctl restart zaehler.service`.
- **`curl` liefert kein `301`/`308` mit `Location: https://…`:** der
  Reverse-Proxy leitet HTTP nicht um. Im Nginx Proxy Manager am Proxy-Host
  **SSL ▸ „Force SSL"** einschalten (Teil 5.2). Danach funktionieren auch die
  alten Etiketten ohne Neudruck.
- **Etikett zeigt `http://<container-ip>:8000/…`:** der Scan geht am Proxy
  vorbei — hier hilft nur Neudruck.

### Login lehnt mein Passwort ab

Mit dem Skript-Wizard zurücksetzen:

```bash
sudo bash /opt/zaehler/repo/deploy/lxc/zaehler.sh reset-password
```

Username eingeben, neues Passwort zweimal eingeben — beim nächsten Login
musst du es nochmal ändern.

### Login zu oft falsch — "Login gesperrt" (HTTP 429)

Schutz vor Brute-Force greift:

- **5 Fehlversuche** in 1 Minute pro IP → 15 min Sperre
- **10 Fehlversuche** in 10 Minuten pro Username → 30 min Sperre
- **10 Fehlversuche** in 10 Minuten beim Ändern des Passworts oder Verwalten
  der 2FA → 30 min Sperre nur für diese Abfragen, die Anmeldung geht weiter

Einfach abwarten, oder als root den Service neu starten — dann ist der
In-Memory-Lockout weg:

```bash
sudo systemctl restart zaehler.service
```

(DB-Stand bleibt unangetastet, nur die Lockout-Zähler werden geleert.)

### 2FA-Code wird nicht akzeptiert

Mögliche Ursachen, in dieser Reihenfolge prüfen:

1. **Uhrzeit driftet**. TOTP funktioniert nur, wenn Server- und
   Smartphone-Uhr maximal 30 Sekunden auseinanderliegen. Container-Uhr
   prüfen:

   ```bash
   date
   sudo systemctl restart systemd-timesyncd
   ```

   Auf dem Smartphone unter *Einstellungen → Datum & Uhrzeit →
   Automatisch* aktivieren.

2. **Falscher Account in der App**. Manche Authenticator-Apps zeigen
   mehrere Einträge — kontrolliere, dass du den Code von "Zählerstand
   · `<dein-username>`" verwendest.

3. **Code abgelaufen**. Der Code wechselt alle 30 Sekunden — nimm den
   nächsten.

4. **Kein Authenticator zur Hand**: einen 16-stelligen Backup-Code
   eingeben (mit oder ohne Bindestrich, Klein-/Großschreibung egal).

### Smartphone UND Backup-Codes verloren

Notausstieg über die Datenbank (siehe auch Teil 6.6) — du brauchst
root-Zugang zum Container:

```bash
sudo sqlite3 /opt/zaehler/data/meters.db \
  "UPDATE user SET totp_enabled = 0, totp_secret = NULL WHERE username = 'kmueller';"
sudo systemctl restart zaehler.service
```

Anschließend ohne 2FA einloggen, in **Mehr → 2FA** neu einrichten,
neue Backup-Codes ausdrucken. Der Vorgang wird automatisch im Audit-Log
mit deiner IP vermerkt.

### Backup einspielen

Wenn die DB beschädigt wurde:

```bash
ls -la /opt/zaehler/backups/
sudo bash /opt/zaehler/repo/deploy/lxc/zaehler.sh restore /opt/zaehler/backups/meters-YYYYMMDD-HHMMSS.db.gz
```

Das gilt für die `.db.gz`-Sicherungen des Skripts. Ein **Voll-Backup aus der App**
(ZIP mit Datenbank und Fotos, geladen über Admin ▸ System & Backup ▸ „Backup laden“)
spielst du in der App wieder ein: Verwaltung ▸ Sicherung ▸ Wiederherstellung, ZIP auswählen,
Vorschau prüfen, bestätigen. Danach neu anmelden — es gelten die Zugangsdaten aus dem Backup.

Meldet der Upload **„Nicht angemeldet oder Sitzung abgelaufen“** (bis v2.93 irreführend
„Anfrage überschreitet das Limit von 64 KiB“), liegt es nicht an der Dateigröße: Die
Sitzung im Browser ist nicht mehr gültig. Seite neu laden, anmelden, Upload wiederholen.
Läuft der Upload über einen Reverse-Proxy, braucht dieser ein ausreichendes Body-Limit
(siehe `deploy/lxc/README.md`).

### Heizung zeigt negative oder viel zu hohe Werte

**Negativer Verbrauch** bei Betriebsstunden oder einem Wärmemengenzähler: Das Register
ist als „Nachfüllbar (Lieferungen)“ eingestellt. Die App rechnet es dann wie einen Tank,
dessen Stand beim Verbrauch sinkt (ab v2.100.0 änderbar):

1. Als Admin Verwaltung ▸ Messstellen ▸ Heizung öffnen.
2. Im Abschnitt „Register“ auf **Bearbeiten** tippen.
3. „Nachfüllbar (Lieferungen)“ bei diesem Register ausschalten. Gespeichert wird sofort,
   die Ablesungen bleiben, der Verbrauch wird neu berechnet.

An bleibt der Schalter nur bei Tankstand oder Vorrat. Sind zum Register schon Lieferungen
erfasst, lehnt die App das Ausschalten ab; erst die Lieferungen löschen.

**Viel zu hoher Verbrauch vor der ersten echten Ablesung:** Die Heizung lief schon, wurde
aber mit dem Anfangsstand 0 angelegt. Die App verteilt dann den ganzen Zählerstand auf die
Zeit seit dem Einbaudatum. Unter „Erfassungen“ die Ablesung mit der Notiz „Anfangsstand“
und dem Wert 0 löschen, dann beginnt die Rechnung mit der ersten echten Ablesung. Beim
Anlegen vermeidest du das, indem du als Anfangsstand den tatsächlichen Stand einträgst
oder das Feld leerst (bei Betriebsstunden ist 0 vorbelegt).

### Container neu aufsetzen

Geht jederzeit gefahrlos, **solange** du die `/opt/zaehler/data/`- und
`/opt/zaehler/backups/`-Verzeichnisse vorher gesichert hast. Anschließend
neuen Container anlegen, Bootstrap-Einzeiler laufen lassen, alte
`data/meters.db` und `data/meters.env` zurückkopieren, Service starten. Die Fotos
liegen getrennt unter `/opt/zaehler/repo/data/media/photos/` bzw. in den Archiven
`photos-….tar.gz` (Zurückholen: `deploy/lxc/README.md`, „Fotos zurückholen“).

---

## Teil 5 — HTTPS-Reverse-Proxy mit Caddy

Solange die App nur im lokalen Heimnetz läuft, ist HTTP ausreichend. Sobald
du sie aber unter einer Domain bereitstellen oder über das Internet
erreichbar machen willst, **muss** ein HTTPS-Reverse-Proxy davor — sonst
wandern Passwort und Session-Cookie unverschlüsselt durchs Netz.

Das Setup folgt einem festen Ablauf:

```
[Internet] --443--> [Caddy auf dem Proxmox-Host] --8000--> [LXC-Container]
```

### 5.1 DNS einrichten

Bei deinem DNS-Anbieter einen A- oder AAAA-Record auf die öffentliche IP
deines Routers setzen, z. B.

```
zaehler.example.com.   A   203.0.113.42
```

Auf dem Router Port 80 und 443 an den Proxmox-Host weiterleiten (TCP).
80 braucht Caddy für die Let's-Encrypt-HTTP-Challenge, 443 ist der
HTTPS-Listener.

### 5.2 Reverse-Proxy einrichten — drei Wege

Such dir den Pfad, der zu deinem Setup passt. Inhaltlich macht jeder
dasselbe: Port 443 mit Let's-Encrypt-Zertifikat → 8000 in deinen
Container.

#### Option A — Caddy

Installation:

```bash
sudo apt update
sudo apt install -y caddy
```

`/etc/caddy/Caddyfile`:

```caddyfile
zaehler.example.com {
    reverse_proxy <container-ip>:8000 {
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}
    }
}
```

```bash
sudo systemctl reload caddy
```

Caddy holt sich beim ersten Aufruf automatisch ein Let's-Encrypt-
Zertifikat — kein manueller Cert-Renewal-Cron nötig.

#### Option B — Nginx Proxy Manager (NPM)

NPM ist die GUI-Variante (Web-Interface), läuft typisch in einem
eigenen Container/VM. Im NPM-Web-UI:

1. **Proxy Hosts → Add Proxy Host**.
2. **Details**:
   - Domain Names: `zaehler.example.com`
   - Scheme: `http`
   - Forward Hostname/IP: `<container-ip>`
   - Forward Port: `8000`
   - Block Common Exploits: ✓
   - Websockets Support: ✓
3. **SSL**:
   - SSL Certificate → Request a new SSL Certificate (Let's Encrypt)
   - Force SSL: ✓
   - HTTP/2 Support: ✓
   - HSTS Enabled: ✓
4. **Advanced** (optional, aber empfohlen — leitet die echte Client-IP
   weiter):

   ```nginx
   proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
   proxy_set_header X-Forwarded-Proto $scheme;
   proxy_set_header Host $host;
   ```

5. Speichern → NPM holt das Zertifikat selbst.

> Wichtig: Wenn NPM auf einem **anderen Host** läuft als die App,
> muss der Container die App auf `0.0.0.0` lauschen lassen (sonst
> kann NPM nicht hin), und im Wizard die Topologie-Option
> "Reverse-Proxy auf anderem Host + IP-Zugriff" wählen.

#### Option C — Vanilla Nginx (selbst gepflegt)

`/etc/nginx/sites-available/zaehler.conf`:

```nginx
server {
    listen 443 ssl http2;
    server_name zaehler.example.com;

    ssl_certificate     /etc/letsencrypt/live/zaehler.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/zaehler.example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    location / {
        proxy_pass http://<container-ip>:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}

server {
    listen 80;
    server_name zaehler.example.com;
    return 301 https://$server_name$request_uri;
}
```

Aktivieren + Cert holen:

```bash
sudo ln -s /etc/nginx/sites-available/zaehler.conf /etc/nginx/sites-enabled/
sudo certbot --nginx -d zaehler.example.com
sudo systemctl reload nginx
```

### 5.3 App im Container auf Reverse-Proxy umstellen — ohne Editor

Du musst **nicht** mehr in `meters.env` rumeditieren. Im Container:

```bash
sudo bash /opt/zaehler/repo/deploy/lxc/zaehler.sh configure-network
```

Wizard fragt dich aus drei Topologien:

| Auswahl | Wann passt das |
|---|---|
| **Nur direkt im LAN per IP (Standard, HTTP)** | kein Reverse-Proxy, App ist nur im Heimnetz nötig |
| **Plus HTTPS via Proxy auf anderem Host** | NPM/Caddy/nginx läuft in einem **anderen** Container/VM. App bleibt parallel per IP erreichbar |
| **Strikt HTTPS via Proxy auf gleichem Host** | Caddy/nginx läuft direkt **neben** der App, keine HTTP-IP-Erreichbarkeit gewünscht |

Bei den Proxy-Optionen fragt der Wizard nach der **Domain**, unter der
die App via Proxy erreichbar ist. Er schreibt dann automatisch die
richtigen Schlüssel in `meters.env` (u. a. `BIND_HOST`,
`COOKIE_SECURE`, `TRUST_PROXY`, `ALLOWED_ORIGINS`, `PUBLIC_BASE_URL`), startet den Service
neu und prüft, ob er antwortet.

**Was die Werte hinter den Kulissen bewirken** (nur zur Info — du
musst sie nicht selbst setzen):

| Schlüssel | Wirkung |
|---|---|
| `METERS_BIND_HOST` | `0.0.0.0` = im LAN erreichbar, `127.0.0.1` = nur lokal hinter Proxy |
| `METERS_COOKIE_SECURE` | `True` = Cookie nur über HTTPS (= reines HTTPS-Setup), `False` = auch HTTP-Login OK |
| `METERS_TRUST_PROXY` | `True` = X-Forwarded-For-Header vom Proxy wird gewertet (echte Client-IP im Audit-Log) |
| `METERS_ALLOWED_ORIGINS` | Komma-getrennte Liste der erlaubten Origins für POST/PATCH/DELETE — verhindert CSRF |
| `METERS_PUBLIC_BASE_URL` | Feste `https://<domain>`-Basis für QR-Etiketten — ohne sie stünde hinter dem Proxy `http://` im QR-Code |

Wenn du die Topologie ändern willst (z. B. später doch nur HTTPS),
ruf einfach erneut `configure-network` auf — der Wizard ist
idempotent und überschreibt die Werte sauber.

### 5.4 Verifizieren

```bash
curl -fsSI https://zaehler.example.com/api/v1/health
```

Erwartet: `HTTP/2 200`. Plus die Header `Strict-Transport-Security` und
`X-Frame-Options: DENY` müssen vorhanden sein — die kommen jetzt vom
Backend, sind ein Indiz für ein korrektes HTTPS-Setup.

Zusätzlich die Weiterleitung von HTTP auf HTTPS prüfen — sonst bleiben alte
QR-Etiketten und eingetippte Adressen ohne `https://` unverschlüsselt hängen:

```bash
curl -sI http://zaehler.example.com/q/TEST | grep -i -E '^(HTTP|location)'
```

Erwartet: `301` (oder `308`) mit `Location: https://zaehler.example.com/q/TEST`.

---

## Teil 6 — Zwei-Faktor-Authentisierung (MFA)

Sobald die App von außen erreichbar ist, ist 2FA Pflicht. Es schützt
deinen Account auch dann, wenn dein Passwort durch ein Datenleck oder
Phishing in falsche Hände gerät.

### 6.1 Was du brauchst

- Eine **Authenticator-App** auf dem Smartphone:
  - Google Authenticator, Authy, Microsoft Authenticator, 1Password,
    Bitwarden, KeePassXC — alle funktionieren.
- 5 Minuten Zeit.

### 6.2 2FA aktivieren

1. In der App einloggen → unten rechts **Mehr**.
2. Section **Zwei-Faktor-Authentisierung** → "**2FA jetzt einrichten**".
3. QR-Code scannen mit der Authenticator-App. Die App zeigt jetzt einen
   6-stelligen Code an, der sich alle 30 Sekunden ändert.
4. Den aktuellen Code im Eingabefeld eintippen → **Aktivieren**.
5. Es erscheinen **10 Backup-Codes**. Diese sind dein Notfall-Schlüssel,
   wenn du das Smartphone verlierst.

### 6.3 Backup-Codes sicher aufbewahren

- "**Drucken**" klicken → ausdrucken und ins Sparbuch oder den Safe legen.
- Oder "**Kopieren**" → in einem Passwort-Manager (1Password, Bitwarden)
  als Anhang speichern.
- **Niemals** ungeschützt in einer Datei auf der Festplatte oder in einer
  E-Mail.

Jeder Code funktioniert genau einmal. Sind alle 10 verbraucht oder
kompromittiert: in **Mehr → 2FA → Backup-Codes neu generieren** klicken,
mit aktuellem Passwort und einem Code aus der Authenticator-App (oder einem
noch gültigen Backup-Code) bestätigen — alte werden sofort ungültig.

> **Backup-Schutz:** Das TOTP-Geheimnis liegt in `meters.db` als
> Klartext-Base32 — wer Zugriff auf eine ungeschützte DB-Datei oder
> einen `*.db.gz`-Snapshot bekommt, kann damit deine Codes generieren.
> Behandle DB-Backups deshalb wie Passwörter (verschlüsselte externe
> Sicherung empfohlen, nicht in unverschlüsselter Cloud).

### 6.4 Login mit 2FA

Beim nächsten Login fragt die App nach dem Schritt 1 (Username + Passwort)
zusätzlich nach einem Sicherheitscode:

1. Authenticator-App öffnen → 6-stelligen Code ablesen → eingeben → fertig.
2. Wenn das Smartphone gerade nicht da ist: einen 16-stelligen Backup-Code
   eingeben (mit oder ohne Bindestrich, Klein-/Großschreibung egal).

### 6.5 2FA wieder ausschalten

**Mehr → 2FA → 2FA deaktivieren** → aktuelles Passwort + ein gültiger
Code (Authenticator oder Backup) → Bestätigen. Die App löscht das Secret
und alle restlichen Backup-Codes.

### 6.6 Was wenn ich Smartphone UND Backup-Codes verloren habe?

Dann brauchst du Container-Zugang als root:

```bash
# DB-Editor öffnen
sudo sqlite3 /opt/zaehler/data/meters.db
```

```sql
UPDATE user SET totp_enabled = 0, totp_secret = NULL WHERE username = 'kmueller';
.quit
```

Service neu starten:

```bash
sudo systemctl restart zaehler.service
```

Anschließend ohne 2FA einloggen, in Mehr → 2FA neu einrichten, neue
Backup-Codes ausdrucken.

> Wichtig: dieser Notausstieg setzt voraus, dass du root-Zugriff auf
> den Container hast. Externer Angreifer ohne diesen Zugang kommt damit
> nicht weiter.

---

## Teil 7 — Versionen taggen und zurückrollen

Git verwaltet automatisch jede Änderung als **Commit** mit eindeutiger ID.
Ein **Tag** ist ein menschen-lesbarer Name für einen Commit, den du als
"funktionierende Version" markierst. Im Notfall kannst du jederzeit auf
einen alten Tag zurückkehren.

### 7.1 Wie das Repo automatisch versioniert (release-please)

Du musst Tags **nicht mehr selbst** setzen. Bei jedem Push auf `main`
läuft die GitHub-Action `release-please` und liest deine
Commit-Nachrichten:

| Commit-Präfix | Wirkung |
|---|---|
| `feat:` | Minor-Bump (z. B. 1.0.0 → 1.1.0) |
| `fix:` | Patch-Bump (z. B. 1.0.0 → 1.0.1) |
| `feat!:` oder Footer `BREAKING CHANGE:` | Major-Bump (1.0.0 → 2.0.0) |
| `perf:` / `refactor:` / `docs:` | Patch-Bump, im Changelog gelistet |
| `chore:` / `test:` / `ci:` / `build:` / `style:` | kein Release, nicht im Changelog |

Der Workflow läuft so ab:

1. Du pushst Commits mit Conventional-Commits-Präfixen.
2. release-please öffnet auf GitHub einen **Release-PR** mit Titel
   `chore(main): release x.y.z` und aktualisiertem `CHANGELOG.md` +
   `.release-please-manifest.json`.
3. Der PR sammelt weitere Commits automatisch — solange du ihn nicht
   mergst, wächst er mit.
4. Wenn du released-bereit bist: PR auf GitHub mergen.
5. release-please pusht den Tag (`v1.1.0`), legt das **GitHub-Release**
   mit Changelog-Auszug und ZIP-Download an, fertig.

**Squash oder Merge-Commit?** Ein Squash ergibt genau einen Changelog-Eintrag (den
PR-Titel). Das passt für einen PR mit einem Thema. Enthält ein PR viele eigenständige
Änderungen, „Create a merge commit“ wählen: Dann steht jeder Commit einzeln im Changelog
(so bei v2.100.0). Der Release-PR selbst wird per Squash gemergt.

So bekommst du **keinen Tag pro Push**, sondern ein sauber gebündeltes
Release wenn du es willst — und das `CHANGELOG.md` schreibt sich selbst.

### 7.2 Manuell taggen (Notfall-Bypass)

Wenn release-please mal hängt (Action down, Token-Problem) oder du
einen Hotfix-Tag außer der Reihe brauchst:

```bash
git pull --tags
git tag -a v1.0.1 -m "hotfix: …"
git push origin v1.0.1
```

`-a` macht einen "annotated tag" — mit Autor, Datum und Nachricht.
Anschließend manuell `CHANGELOG.md` ergänzen (oben unter dem
`## [Unreleased]`-Block).

### 7.3 Versionsschema

[Semantic Versioning](https://semver.org/):

| Beispiel | Wann erhöhen |
|---|---|
| `v1.0.0` → `v1.0.1` | Bugfix (`fix:`-Commits seit letztem Release) |
| `v1.0.1` → `v1.1.0` | Neue Funktion (`feat:`-Commits, abwärtskompatibel) |
| `v1.1.0` → `v2.0.0` | Inkompatible Änderung (`feat!:` oder `BREAKING CHANGE`-Footer) |

Vor 1.0.0 darf alles "Beta" sein — Tags wie `v0.1.0`, `v0.2.0`, etc.

> **Wichtig**: damit release-please korrekt funktioniert, **müssen** alle
> Commit-Messages dem Conventional-Commits-Format folgen. Das war ohnehin
> die Konvention im Projekt (siehe Teil 2.4).

### 7.4 Welche Tags / Releases gibt es?

```bash
git tag                          # lokal
git ls-remote --tags origin      # auf GitHub
```

Auf GitHub: **Code → Branches/Tags-Dropdown → Tags-Tab**.

### 7.5 Im Notfall zurück: Container auf alte Version

Im **Container**:

```bash
sudo bash /opt/zaehler/repo/deploy/lxc/zaehler.sh rollback v1.0.0
```

Was passiert:

1. **Backup** der aktuellen Datenbank (sicher ist sicher).
2. `git checkout v1.0.0` (Repo wechselt auf den Tag).
3. `uv sync` — Backend-Pakete der alten Version.
4. `pnpm install + build` — Frontend wird mit altem Code neu gebaut.
5. systemd-Service neu starten.

> **Wichtiger Hinweis zur Datenbank:** Falls die *neuere* Version eine
> Datenbank-Migration eingeführt hat (neue Spalten, neue Tabellen), läuft
> der alte Code möglicherweise nicht ohne Weiteres mit der neueren DB.
> In dem Fall:
>
> - Entweder ein **Backup** einspielen, das **vor** der Migration
>   entstanden ist (`zaehler.sh restore <ältere-datei.gz>`), und
>   dann den `rollback` ausführen.
> - Oder die DB manuell auf die alte Migration herunterstufen:
>
>   ```bash
>   sudo -u zaehler -H bash -lc \
>     "cd /opt/zaehler/repo/backend && uv run alembic downgrade <revision>"
>   ```
>
> `<revision>` ist die ID der gewünschten älteren Migration (siehe
> `backend/alembic/versions/`-Verzeichnis im Repo).

### 7.6 Zurück zum aktuellen Stand

Nach erfolgreichem Test der alten Version oder nach behobenem Problem:

```bash
sudo bash /opt/zaehler/repo/deploy/lxc/zaehler.sh upgrade-app
```

bringt den Container wieder auf den Stand von `main`.

### 7.7 Lokal auf einen alten Tag schauen

Auf deinem **PC**, ohne den main-Branch zu verlieren:

```bash
git checkout v1.0.0      # repo zeigt den Stand vom Tag
# … Code anschauen, verifizieren …
git checkout main        # zurück auf den aktuellen Branch
```

> Bei `git checkout v1.0.0` warnt Git mit "detached HEAD" — das ist
> normal und nicht gefährlich, solange du danach wieder auf einen Branch
> wechselst.

### 7.8 Wann release-please mergen?

Der Release-PR aktualisiert sich bei jedem weiteren Push automatisch —
du musst ihn nur dann mergen, wenn du **wirklich** ein Release willst.
Sinnvolle Trigger:

- **Nach einem in sich geschlossenen Feature** (mehrere `feat:`-Commits,
  alle getestet).
- **Nach einem Bündel Bugfixes**, die zusammen ausgespielt werden sollen.
- **Vor einer riskanten Änderung** — eine letzte stabile Version, auf
  die du via `rollback` zurückkannst.

Nicht so dringend mergen bei reinen `docs:`/`refactor:`-Commits — am Verhalten
der App ändert sich dadurch nichts.

Solange der Release-PR offen ist, kannst du dir den Diff anschauen
(GitHub → Pull-Requests → "chore(main): release …") — und siehst auf
einen Blick alles, was seit dem letzten Release passiert ist.

---

## Teil 8 — Zähler ablesen und Verbräuche ansehen

Erfassen dürfen Admins und Erfasser. Leser sehen alles an, tragen aber nichts ein.

### 8.1 Sehen, was fällig ist

Nach dem Anmelden bist du auf der **Übersicht**. Oben steht, wie viele Zähler fällig sind
und wo. Am Handy folgt eine Liste, auf Tablet und Rechner eine Tabelle mit den letzten
Monaten. Mit **Filter** (Handy) bzw. den Auswahlfeldern (größerer Bildschirm) zeigst du nur
einen Teil, mit **Nur fällige** (ab Tablet) nur die offenen Zähler.

### 8.2 Einen Zähler ablesen

1. Tippe unten bzw. links auf **Erfassen**. Auf breiten Bildschirmen gibt es den Knopf
   nicht: Dort klickst du in der Übersicht auf den Zähler und trägst rechts daneben ein.
2. Wähle den Zähler: **QR-Code scannen**, **Messstelle suchen** oder aus der Liste.
3. Gib den Stand ein. Über dem Feld steht der letzte Stand, darunter der Verbrauch seitdem.
   Ein leeres Feld wird nicht gespeichert.
4. Bei Bedarf aufklappen:
   - **Zeitpunkt**: **Jetzt** ist vorgegeben. Für früher abgelesene Werte **Datum und
     Uhrzeit**, für im Zähler gespeicherte Monatswerte **Monatsende**.
   - **Foto**: **Foto aufnehmen** oder **Aus Galerie**, bis zu 6 Stück.
   - **Notiz**.
5. Tippe auf **Speichern**.

Fragt die App nach, weil der Wert nicht passt, wähle **Korrigieren** oder, wenn er wirklich
stimmt, **Trotzdem speichern**. Bei Tank oder Vorrat schaltest du für eine Lieferung von
**Stand** auf **Lieferung** um und tippst auf **Lieferung speichern**.

### 8.3 Rundgang

1. Tippe auf der Übersicht auf **Rundgang starten**. Die App führt dich nacheinander zu allen
   fälligen Zählern, geordnet nach Standort. Gesetzte Filter begrenzen den Rundgang.
2. Gib den Stand ein und tippe auf **Speichern und weiter**.
3. Kommst du an einen Zähler nicht heran: **Überspringen**. Mit **Beenden** hörst du auf.
4. Am Ende kannst du mit **Übersprungene nachholen** noch einmal durchgehen.

Unterbrichst du, geht es am selben Tag mit **Rundgang fortsetzen** weiter, **Neu starten**
beginnt von vorn. Auf breiten Bildschirmen braucht es keinen Start: Nach dem Speichern
wählt die App selbst den nächsten fälligen Zähler.

### 8.4 Vertippt?

Nach dem Speichern erscheint 8 Sekunden lang **Rückgängig**. Danach änderst oder löschst du
den Eintrag unter **Erfassungen** (Erfasser nur eigene Einträge der letzten 24 Stunden).
Lieferungen haben kein Rückgängig.

Meldet die App, dass die Verbindung beim Senden abbrach, sieh unter **Erfassungen** nach: Der
Stand kann trotzdem angekommen sein.

### 8.5 Ohne Verbindung

Ablesen geht auch ohne Netz, wenn die App vorher einmal mit Verbindung geöffnet war (zum
Öffnen ohne Netz braucht es HTTPS, Teil 5). Die Werte werden später von selbst übertragen.
Warten noch Einträge, steht am Handy eine Zahl an **Mehr**, sonst **Synchronisierung** mit der
Anzahl in der Leiste links; antippen und nachsehen.

### 8.6 Auswertungen

Unter **Auswertungen** gibt es drei Ansichten:

- **Monate**: der Verbrauch je Zähler und Monat. Die Pfeile blättern. Ein gestricheltes Feld
  bedeutet, dass eine Ablesung fehlt, ein Strich, dass es keine Daten gibt.
- **Verbrauch**: Summen für einen Zeitraum mit Vergleich, Balken je Monat, auffällige
  Abweichungen und die größten Verbraucher.
- **Bericht**: Zeitraum, Gruppierung und Filter wählen, dann **Auswerten**. Das Ergebnis
  lässt sich als CSV- oder Excel-Datei herunterladen; die gewählten Filter kannst du speichern.

---

## Anhang — Mini-Cheatsheet

### Wichtige Pfade im Container

| Pfad | Inhalt |
|---|---|
| `/opt/zaehler/repo/` | Quellcode (per `git pull` aktuell halten) |
| `/opt/zaehler/data/meters.db` | SQLite-Datenbank — **niemals löschen** |
| `/opt/zaehler/data/meters.env` | Konfiguration (Secret-Key, Bind-Host, …) |
| `/opt/zaehler/repo/data/media/photos/` | Fotos zu den Erfassungen — **niemals löschen** |
| `/opt/zaehler/backups/` | Tägliche Sicherungen (Datenbank und Fotos) |

### Häufige Skript-Kommandos (alle als `sudo bash …`)

| Kommando | Zweck |
|---|---|
| `install` | Erstinstallation oder kompletter Re-Bootstrap (idempotent) |
| `upgrade-app` | Code aktualisieren + neu bauen + Service-Neustart |
| `upgrade-all` | System + Tools + App in einem Lauf |
| `backup` | Sofort Datenbank und Fotos sichern |
| `restore <datei.gz>` | Backup einspielen |
| `rollback <tag>` | App auf eine ältere Tag/Commit-Version zurückrollen |
| `reset-password` | Passwort eines Users (z. B. Admin) neu setzen |
| `audit` | Dependency-Audit für Frontend (pnpm) und Backend (pip-audit) |
| `status` | Übersicht: Service, Versionen, DB, Backups, Repo |
| `help` | Komplette Befehlsreferenz |

### Sicherheit

- **HTTPS-Reverse-Proxy** dringend empfohlen, sobald die App von außen
  erreichbar ist (Teil 5). Im Wizard fragt `install` nach einem Proxy und
  setzt bei Ja automatisch `cookie_secure`, `trust_proxy` und HSTS ein.
- **Karten-Tiles für Standorte** kommen direkt vom Browser von
  `tile.openstreetmap.org` (Pflicht-Attribution laut ODbL ist auf der
  Karte sichtbar, kostenfrei). Der OSM-Server sieht IP der Browser-
  Clients beim Tile-Abruf. Die App selbst sendet keine Geo-Koordinaten
  oder andere Daten an Dritte. **Geolocation (GPS)** funktioniert nur
  über HTTPS oder localhost — bei reinem HTTP-IP-Zugriff bleibt der
  Karten-Picker das einzige Eingabe-Tool.
- **Zwei-Faktor-Authentisierung (2FA / TOTP)** pro User aktivierbar in
  **Mehr → Zwei-Faktor-Authentisierung** (Teil 6). Bei externer
  Erreichbarkeit Pflicht; im reinen Heimnetz dringend empfohlen für
  Admin-Accounts. Backup-Codes immer drucken oder in den
  Passwort-Manager packen — das Smartphone kann ausfallen.
- **Regelmäßiger Audit-Lauf**: `sudo bash zaehler.sh audit` listet
  bekannte Schwachstellen in JavaScript- und Python-Abhängigkeiten auf.
  Empfehlung: monatlich oder bei jeder größeren Änderung.
- **Backup-Verzeichnis** liegt unter `0700`-Permissions — nur der App-
  User darf lesen. Zusätzliche Sicherung auf externen Speicher
  empfehlenswert (Hardware-Defekt-Schutz).
- **Login-Lockout**: pro IP nach 5 Fehlversuchen 15 min Sperre, pro
  Username nach 10 Fehlversuchen 30 min Sperre — schützt vor Brute-
  Force auch bei wechselnden IPs.
- **Audit-Log** (für Admins unter *Audit-Log*) zeichnet Logins, fehlende
  TOTP-Codes (`totp_failed`), Aktivierung/Deaktivierung von 2FA
  (`totp_enabled` / `totp_disabled`) und Backup-Code-Verwendung
  (`backup_code_used`) auf — auch der Notausstieg via SQL ist hier
  sichtbar (über das anschließende Login-Event).

### git-Mini-Spickzettel

| Befehl | Zweck |
|---|---|
| `git status` | Was hat sich geändert? |
| `git diff` | Was hat sich genau geändert? |
| `git log --oneline -10` | Letzte 10 Commits |
| `git pull` | Aktuellen Stand vom GitHub holen |
| `git add <datei>` | Datei zum Commit vormerken |
| `git add .` | Alle Änderungen zum Commit vormerken |
| `git commit -m "…"` | Commit erstellen |
| `git push` | Commits zu GitHub hochladen |
| `git restore <datei>` | Änderung rückgängig (vor `git add`) |
| `git tag -a vX.Y.Z -m "…"` | Aktuellen Stand als Version markieren |
| `git push origin vX.Y.Z` | Tag zu GitHub hochladen |
| `git tag` | Alle lokalen Tags |
| `git checkout vX.Y.Z` | Repo lokal auf diesen Tag (detached HEAD) |
| `git checkout main` | Zurück auf Branch main |

---

## Weiterführend

- **`README.md`** im Repo-Root — Funktionsumfang, Tech-Stack, Schnellstart fürs lokale Entwickeln
- **`deploy/lxc/README.md`** — knappe LXC-Referenz
- **`docs/deployment.md`** — Update-Strategie, Datenpfade
- **`docs/architecture.md`**, **`docs/data-model.md`**, **`docs/api.md`**, **`docs/auth.md`** — technische Hintergründe für Code-Änderungen
- **`CLAUDE.md`** — fachliche Spezifikation der App
