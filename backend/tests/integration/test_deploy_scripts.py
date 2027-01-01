"""Führt die Deploy-Skripte in einer Wegwerf-Umgebung wirklich aus.

``sudo``, ``systemctl``, ``id``, ``chown`` und ``uv`` sind durch Attrappen im
``PATH`` ersetzt; Datenbanken, Archive und Verzeichnisse sind echt. So fallen
falsche Pfade und verschluckte Fehler auf, die ein Textvergleich nicht sieht.
"""

from __future__ import annotations

import gzip
import os
import shutil
import sqlite3
import subprocess
import tarfile
from dataclasses import dataclass
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]

STUBS = {
    "id": '[ "$1" = "-u" ] && { echo 0; exit 0; }; exec /usr/bin/id "$@"',
    # sudo -u USER -H [bash -lc] BEFEHL → BEFEHL ohne Login-Shell ausführen,
    # damit die Attrappen vorne im PATH bleiben.
    "sudo": (
        'while [ $# -gt 0 ]; do case "$1" in -u) shift 2 ;; -H) shift ;; *) break ;; esac; done\n'
        'if [ "$1" = "bash" ]; then shift 2; exec bash -c "$1"; fi\nexec "$@"'
    ),
    "systemctl": 'echo "systemctl $*" >> "$CALLS"; exit 0',
    "chown": "exit 0",
    "sleep": "exit 0",
    "uv": (
        'echo "uv $*" >> "$CALLS"\n'
        'case "$*" in *"alembic upgrade head"*) exit "${ALEMBIC_RC:-0}" ;; esac'
    ),
    "git": 'echo "git $*" >> "$CALLS"',
    "pnpm": 'echo "${PNPM_FAKE:-12.0.0}"',
    "node": "echo v24.0.0",
}


def _make_db(path: Path, marker: str) -> None:
    con = sqlite3.connect(path)
    con.execute("CREATE TABLE alembic_version (version_num TEXT)")
    con.execute("CREATE TABLE marker (value TEXT)")
    con.execute("INSERT INTO marker VALUES (?)", (marker,))
    con.commit()
    con.close()


def _marker(path: Path) -> str:
    con = sqlite3.connect(path)
    try:
        return str(con.execute("SELECT value FROM marker").fetchone()[0])
    finally:
        con.close()


@dataclass(frozen=True)
class Box:
    app: Path
    env: dict[str, str]

    @property
    def db(self) -> Path:
        return self.app / "data" / "meters.db"

    @property
    def photos(self) -> Path:
        return self.app / "repo" / "data" / "media" / "photos"

    @property
    def backups(self) -> Path:
        return self.app / "backups"

    @property
    def calls(self) -> str:
        path = Path(self.env["CALLS"])
        return path.read_text(encoding="utf-8") if path.exists() else ""

    def run(self, script: str, *args: str, **env: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            ["bash", str(self.app / "repo" / "deploy" / "lxc" / script), *args],
            env={**self.env, **env},
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )


@pytest.fixture
def box(tmp_path: Path) -> Box:
    app = tmp_path / "zaehler"
    shutil.copytree(REPO / "deploy", app / "repo" / "deploy")
    (app / "repo" / ".git").mkdir()
    (app / "repo" / "backend").mkdir()
    (app / "repo" / "frontend").mkdir()
    (app / "data").mkdir()
    _make_db(app / "data" / "meters.db", "aktuell")
    stub_dir = tmp_path / "bin"
    stub_dir.mkdir()
    for name, body in STUBS.items():
        stub = stub_dir / name
        stub.write_text(f"#!/bin/bash\n{body}\n", encoding="utf-8")
        stub.chmod(0o755)
    env = {
        "PATH": f"{stub_dir}{os.pathsep}{os.environ['PATH']}",
        "HOME": str(tmp_path),
        "CALLS": str(tmp_path / "calls.log"),
        "APP_DIR": str(app),
        "DB_FILE": str(app / "data" / "meters.db"),
        "BACKUP_DIR": str(app / "backups"),
    }
    return Box(app=app, env=env)


def _add_photo(box: Box) -> None:
    box.photos.mkdir(parents=True)
    (box.photos / "1.jpg").write_bytes(b"jpg")


def _archive(tmp_path: Path, marker: str = "gesichert") -> Path:
    raw = tmp_path / "quelle.db"
    _make_db(raw, marker)
    archive = tmp_path / "meters-20260101-000000.db.gz"
    archive.write_bytes(gzip.compress(raw.read_bytes()))
    return archive


# --- backup.sh ---------------------------------------------------------------


def test_backup_enthaelt_die_fotos_aus_dem_repo_datenverzeichnis(box: Box) -> None:
    _add_photo(box)
    result = box.run("backup.sh")
    assert result.returncode == 0, result.stderr
    (archive,) = box.backups.glob("photos-*.tar.gz")
    with tarfile.open(archive) as tar:
        assert "photos/1.jpg" in tar.getnames()
    assert len(list(box.backups.glob("meters-*.db.gz"))) == 1


def test_backup_warnt_wenn_das_fotoverzeichnis_fehlt(box: Box) -> None:
    result = box.run("backup.sh")
    assert result.returncode == 0
    assert "ohne Fotos" in result.stderr
    assert str(box.photos) in result.stderr


def test_backup_behaelt_db_und_fotos_getrennt_begrenzt(box: Box) -> None:
    _add_photo(box)
    box.backups.mkdir()
    for day in range(1, 10):
        (box.backups / f"meters-202601{day:02d}-033000.db.gz").write_bytes(b"x")
        (box.backups / f"photos-202601{day:02d}-033000.tar.gz").write_bytes(b"x")
    result = box.run("backup.sh", KEEP="5", KEEP_PHOTOS="2")
    assert result.returncode == 0, result.stderr
    dbs = sorted(p.name for p in box.backups.glob("meters-*"))
    photos = sorted(p.name for p in box.backups.glob("photos-*"))
    assert len(dbs) == 5
    assert "meters-20260109-033000.db.gz" in dbs
    assert len(photos) == 2
    assert "photos-20260109-033000.tar.gz" in photos


# --- restore -----------------------------------------------------------------


def test_restore_ergaenzt_den_datenbankpfad_einer_alten_env(box: Box, tmp_path: Path) -> None:
    env_file = box.app / "data" / "meters.env"
    env_file.write_text("METERS_DEBUG=false\n", encoding="utf-8")
    result = box.run("zaehler.sh", "restore", str(_archive(tmp_path)))
    assert result.returncode == 0, result.stdout + result.stderr
    assert f"METERS_DATABASE_URL=sqlite:///{box.db}" in env_file.read_text(encoding="utf-8")


def test_restore_spielt_ein_und_zieht_das_schema_nach(box: Box, tmp_path: Path) -> None:
    result = box.run("zaehler.sh", "restore", str(_archive(tmp_path)))
    assert result.returncode == 0, result.stdout + result.stderr
    assert _marker(box.db) == "gesichert"
    calls = box.calls
    order = [
        calls.index("systemctl stop"),
        calls.index("alembic upgrade head"),
        calls.index("recompute-monthly"),
        calls.index("systemctl start"),
    ]
    assert order == sorted(order)


@pytest.mark.parametrize("content", [b"kein gzip", gzip.compress(b"keine Datenbank" * 100)])
def test_restore_prueft_das_archiv_vor_dem_stopp(box: Box, tmp_path: Path, content: bytes) -> None:
    archive = tmp_path / "kaputt.db.gz"
    archive.write_bytes(content)
    result = box.run("zaehler.sh", "restore", str(archive))
    assert result.returncode != 0
    assert "systemctl stop" not in box.calls
    assert _marker(box.db) == "aktuell"
    assert [p.name for p in box.db.parent.iterdir()] == ["meters.db"]


def test_restore_holt_die_alte_db_zurueck_wenn_die_migration_scheitert(
    box: Box, tmp_path: Path
) -> None:
    result = box.run("zaehler.sh", "restore", str(_archive(tmp_path)), ALEMBIC_RC="1")
    assert result.returncode != 0
    assert _marker(box.db) == "aktuell"
    assert "systemctl start" in box.calls


@pytest.mark.parametrize("wal_name", ["meters.db-wal"])
def test_restore_bewahrt_die_wal_datei_der_alten_db(
    box: Box, tmp_path: Path, wal_name: str
) -> None:
    (box.db.parent / wal_name).write_bytes(b"wal")
    result = box.run("zaehler.sh", "restore", str(_archive(tmp_path)))
    assert result.returncode == 0, result.stdout + result.stderr
    (kept,) = box.db.parent.glob("meters.db.broken-*-wal")
    assert kept.read_bytes() == b"wal"
    assert not (box.db.parent / wal_name).exists()


# --- Abbruch ohne Backup -----------------------------------------------------


@pytest.mark.parametrize(
    ("args", "danach"),
    [
        (("upgrade-app",), "reset --hard"),
        (("rollback", "v1.0.0"), "checkout"),
        (("repair-midnight-readings", "--apply"), "repair-midnight-readings"),
    ],
)
def test_ohne_backup_geht_es_nur_mit_schalter_weiter(
    box: Box, args: tuple[str, ...], danach: str
) -> None:
    box.db.write_bytes(b"defekt" * 1000)
    # Die Schritte vor dem Backup schreiben unter /etc — im Test übersprungen.
    script = box.app / "repo" / "deploy" / "lxc" / "zaehler.sh"
    text = script.read_text(encoding="utf-8")
    script.write_text(
        text.replace("/etc/sudoers.d/", f"{box.app}/").replace(
            "/etc/systemd/system/", f"{box.app}/"
        ),
        encoding="utf-8",
    )
    abgebrochen = box.run("zaehler.sh", *args)
    assert abgebrochen.returncode != 0
    assert "--skip-backup" in abgebrochen.stderr
    assert danach not in box.calls

    box.run("zaehler.sh", *args, "--skip-backup")
    assert danach in box.calls


# --- Proxy-IP ----------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "valid"),
    [
        ("192.168.1.5", True),
        ("fd00::5", True),
        ("10.0.0.1,10.0.0.2", True),
        ("", False),
        ("proxy.lan", False),
        ("10.0.0.0/24", False),
    ],
)
def test_proxy_ip_wird_geprueft(value: str, valid: bool) -> None:
    text = (REPO / "deploy" / "lxc" / "zaehler.sh").read_text(encoding="utf-8")
    start = text.index("valid_proxy_ips() {")
    function = text[start : text.index("\n}", start) + 2]
    result = subprocess.run(
        ["bash", "-c", f'PYTHON_BIN=python3\n{function}\nvalid_proxy_ips "$1"', "_", value],
        capture_output=True,
        check=False,
    )
    assert (result.returncode == 0) is valid
