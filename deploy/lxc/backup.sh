#!/usr/bin/env bash
# Konsistentes Backup der Zählerstand-Datenbank samt Fotos.
#
# Nutzt den ".backup"-Befehl von SQLite, der einen Snapshot zieht, ohne
# laufende Schreibvorgänge zu blockieren — dadurch können Backups laufen,
# während die App weiterhin Lese- und Schreibzugriffe verarbeitet.
#
# Aufruf:
#   ./backup.sh                     # einzelnes Backup nach /opt/zaehler/backups
#   BACKUP_DIR=/anderswo ./backup.sh
#   KEEP=14 ./backup.sh             # nur die letzten 14 DB-Snapshots behalten
#   KEEP_PHOTOS=3 ./backup.sh       # nur die letzten 3 Foto-Archive behalten

set -euo pipefail

# Backup-Files dürfen nur vom Owner gelesen werden — sie enthalten
# bcrypt-Hashes und (Klartext-)TOTP-Secrets. Default-umask 022 würde
# 0644 erzeugen → world-readable.
umask 0077

DB_FILE="${DB_FILE:-/opt/zaehler/data/meters.db}"
BACKUP_DIR="${BACKUP_DIR:-/opt/zaehler/backups}"
# Die App legt Fotos unter <repo>/data ab (DATA_DIR in core/config.py), nicht
# neben der Datenbank unter /opt/zaehler/data.
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PHOTO_DIR="${PHOTO_DIR:-$REPO_DIR/data/media/photos}"
KEEP="${KEEP:-30}"
# Jedes Foto-Archiv ist vollständig. Weniger Stände als bei der Datenbank, damit
# die Backups die Platte nicht füllen.
KEEP_PHOTOS="${KEEP_PHOTOS:-7}"

if [ ! -f "$DB_FILE" ]; then
    echo "Keine Datenbank unter $DB_FILE — Backup übersprungen (Container vermutlich frisch installiert)." >&2
    exit 0
fi

mkdir -p "$BACKUP_DIR"

stamp="$(date +%Y%m%d-%H%M%S)"
target="$BACKUP_DIR/meters-$stamp.db"

# Konsistenter Snapshot via .backup (SQLite kümmert sich um WAL-Synchronisation)
sqlite3 "$DB_FILE" ".backup '$target'"

# Direkt komprimieren — spart auf Dauer einiges an Plattenplatz
gzip "$target"
# umask greift bei `gzip` nicht in allen Setups; explizit absichern.
chmod 0600 "${target}.gz"
echo "Backup erstellt: ${target}.gz"

# Foto-Verzeichnis mitsichern, falls vorhanden. Eigenes Archiv — vereinfacht
# selektives Restore (DB-only oder Photos-only).
photo_failed=0
if [ -d "$PHOTO_DIR" ]; then
    photo_target="$BACKUP_DIR/photos-$stamp.tar.gz"
    tar_rc=0
    tar -C "$(dirname "$PHOTO_DIR")" -czf "$photo_target" "$(basename "$PHOTO_DIR")" || tar_rc=$?
    # GNU tar meldet 1, wenn während des Packens ein Foto dazukam — das Archiv
    # ist dann brauchbar. Erst ab 2 ist es ein echter Fehler.
    if [ "$tar_rc" -gt 1 ]; then
        rm -f -- "$photo_target"
        echo "FEHLER: Foto-Backup gescheitert (tar: $tar_rc)." >&2
        photo_failed=1
    else
        chmod 0600 "$photo_target"
        echo "Foto-Backup erstellt: $photo_target"
    fi
else
    echo "WARNUNG: $PHOTO_DIR nicht gefunden — Backup ohne Fotos." >&2
fi

# Aufräumen: alte Backups nach Anzahl behalten — pro Pattern separat,
# damit Foto- und DB-Backups unabhängig altern.
prune_pattern() {
    local pattern="$1" keep="$2"
    # Der Zeitstempel im Namen sortiert chronologisch.
    find "$BACKUP_DIR" -maxdepth 1 -name "$pattern" -type f \
        | sort -r \
        | tail -n +"$((keep + 1))" \
        | while read -r old; do
            echo "Lösche altes Backup: $old"
            rm -f -- "$old"
          done
}

prune_pattern 'meters-*.db.gz' "$KEEP"
prune_pattern 'photos-*.tar.gz' "$KEEP_PHOTOS"

exit "$photo_failed"
