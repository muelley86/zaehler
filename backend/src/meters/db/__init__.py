"""SQLAlchemy-Bootstrap: Engine, Session-Factory und Basis-Klassen.

Setzt beim ersten Verbindungsaufbau die SQLite-Pragmas (WAL-Modus für parallele
Schreibvorgänge, FK-Enforcement) und stellt ``get_session`` als FastAPI-
Dependency bereit. ``Base`` und ``TimestampMixin`` werden von allen Models
verwendet.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    Session,
    mapped_column,
    sessionmaker,
)

from meters.core.config import settings
from meters.core.maintenance import restore_in_progress
from meters.core.problem import ProblemError

# Schwellwert in Sekunden, ab dem eine Query als "langsam" geloggt wird.
# 100 ms ist für ein lokales SQLite ein guter Indikator für problematische
# Queries (fehlender Index, N+1, Volltabellenscan auf großer Tabelle).
_SLOW_QUERY_THRESHOLD_S = 0.1
_logger = logging.getLogger("meters.db.slow_query")


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    pass


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(default=_utcnow, nullable=False)


def _make_engine() -> Engine:
    connect_args: dict[str, Any] = {}
    engine_kwargs: dict[str, Any] = {
        "future": True,
        # Connection-Pool grosszuegig dimensionieren — uvicorn-Default-
        # Threadpool hat 40 Threads, da ist ein 15-Pool (default 5+10)
        # sofort dicht. 20+20 deckt Spitzenlasten ab; pool_timeout 10 s
        # statt default 30 s, damit ein Pool-ausgehungerter Request
        # schneller als 500 zurueckkommt statt minutenlang zu haengen.
        "pool_size": 20,
        "max_overflow": 20,
        "pool_timeout": 10,
        "pool_pre_ping": True,
    }
    if settings.database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    return create_engine(
        settings.database_url,
        connect_args=connect_args,
        **engine_kwargs,
    )


engine: Engine = _make_engine()
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)


@event.listens_for(Engine, "connect")
def _set_sqlite_pragmas(dbapi_connection: Any, _: Any) -> None:
    """WAL-Modus + FK-Enforcement bei jeder neuen SQLite-Verbindung."""
    if not settings.database_url.startswith("sqlite"):
        return
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA synchronous=NORMAL")
        # busy_timeout: bei einem WAL-Schreib-Lock (1 Writer gleichzeitig)
        # wartet SQLite bis zu 5 s, bevor er SQLITE_BUSY wirft. SQLite-
        # Default ist 0, was unter parallelen Reading-POSTs zu sofortigen
        # 500-Fehlern + uvicorn-Threadpool-Stau gefuehrt hat.
        cursor.execute("PRAGMA busy_timeout=5000")
        # Negative Werte = KiB statt Pages. -64000 = 64 MB Page-Cache;
        # bei 4-KB-Pages also ca. 16 000 Pages. Spürbar bei wiederholten
        # Lookups (Session-Validation, Reading-Listen) ohne nennenswerten
        # Speicherbedarf für einen Privathaushalt-Container.
        cursor.execute("PRAGMA cache_size=-64000")
        # mmap_size: 64 MB Memory-Mapped I/O fuer SQLite-Reads. Spart
        # syscalls und memcpy auf den Hot-Read-Paths (Dashboard, Listings).
        # Eine kleine DB (< 64 MB) wird komplett im Memory abgebildet —
        # praktisch wirkt es wie ein zweiter Cache mit Direkt-Zugriff.
        cursor.execute("PRAGMA mmap_size=67108864")
    finally:
        cursor.close()


def _unicode_lower(value: object) -> object:
    return value.lower() if isinstance(value, str) else value


@event.listens_for(Engine, "connect")
def _register_sql_functions(dbapi_connection: Any, _: Any) -> None:
    """``unicode_lower`` fuer Suchen: SQLites ``lower()`` kennt nur ASCII, keine Umlaute."""
    if settings.database_url.startswith("sqlite"):
        dbapi_connection.create_function("unicode_lower", 1, _unicode_lower, deterministic=True)


@event.listens_for(Engine, "before_cursor_execute")
def _record_query_start(
    _conn: Any,
    _cursor: Any,
    _statement: str,
    _parameters: Any,
    context: Any,
    _executemany: bool,
) -> None:
    """Startzeit pro Query merken, damit der After-Hook die Dauer messen kann."""
    context._meters_query_start = time.perf_counter()


@event.listens_for(Engine, "after_cursor_execute")
def _log_slow_query(
    _conn: Any,
    _cursor: Any,
    statement: str,
    _parameters: Any,
    context: Any,
    _executemany: bool,
) -> None:
    """Queries über dem Schwellwert mit WARN loggen.

    Ohne Parameterwerte: darin koennen 2FA-Secrets und Passwort-Hashes stehen.
    Reine Diagnose-Hilfe ohne Auswirkung auf den Hot-Path: ``time.perf_counter``
    ist effektiv kostenlos. Mehrzeilige Statements werden auf eine Zeile
    reduziert, damit das Log-Format pro Eintrag eine Zeile bleibt.
    """
    started: float | None = getattr(context, "_meters_query_start", None)
    if started is None:
        return
    duration = time.perf_counter() - started
    if duration < _SLOW_QUERY_THRESHOLD_S:
        return
    one_line = " ".join(statement.split())
    if len(one_line) > 200:
        one_line = one_line[:197] + "..."
    _logger.warning(
        "slow query duration=%.3fs statement=%s",
        duration,
        one_line,
    )


def get_session() -> Iterator[Session]:
    # Während eines laufenden Backup-Restores darf kein Request mehr an die
    # DB — die Datei wird gerade ersetzt. 503 statt hängender Connections;
    # der Restore-Endpoint selbst nutzt eigene Connections am Gate vorbei.
    if restore_in_progress.is_set():
        raise ProblemError(
            status_code=503,
            title="Wartung",
            detail="Eine Wiederherstellung läuft gerade. Bitte kurz warten.",
        )
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


__all__ = ["Base", "SessionLocal", "TimestampMixin", "engine", "get_session"]
