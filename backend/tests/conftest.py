"""Gemeinsame pytest-Fixtures.

Wichtig: Test-DB wird VOR dem Import von ``meters.*`` konfiguriert,
damit Settings die Test-URL aufnehmen.
"""

from __future__ import annotations

import os
import tempfile
from collections.abc import Iterator
from pathlib import Path

import pytest

_TMP_ROOT = Path(tempfile.mkdtemp(prefix="meters-test-"))
_TMP_DB = _TMP_ROOT / "test.db"
_TMP_MEDIA = _TMP_ROOT / "media" / "photos"
_TMP_MEDIA.mkdir(parents=True, exist_ok=True)
os.environ["METERS_DATABASE_URL"] = f"sqlite:///{_TMP_DB}"
os.environ["METERS_SECRET_KEY"] = "test-secret-do-not-use-in-prod"
os.environ["METERS_BCRYPT_ROUNDS"] = "4"
# Test-Default: debug=True, damit assert_secure_production_config() in der
# Test-Suite nicht greift (sonst muessten wir cookie_secure=True und
# trust_proxy=True setzen, was die Tests nur kompliziert).
os.environ["METERS_DEBUG"] = "True"
os.environ["METERS_MEDIA_DIR"] = str(_TMP_MEDIA)

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from meters.core.security import hash_password  # noqa: E402
from meters.db import Base, SessionLocal, engine  # noqa: E402
from meters.main import app  # noqa: E402
from meters.models import User, UserRole  # noqa: E402
from meters.services.rate_limit import login_limiter, reauth_limiter  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _create_schema() -> Iterator[None]:
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture(autouse=True)
def _clean_tables() -> Iterator[None]:
    yield
    with engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())
    login_limiter._state.clear()
    reauth_limiter._state.clear()


@pytest.fixture
def db() -> Iterator[Session]:
    s = SessionLocal()
    try:
        yield s
    finally:
        s.close()


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


@pytest.fixture
def admin_user(db: Session) -> User:
    user = User(
        username="admin",
        email="admin@example.com",
        password_hash=hash_password("admin-pass-12345"),
        role=UserRole.ADMIN,
        is_active=True,
        force_password_change=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    # Transaktion des refresh() beenden, damit die Fixture nicht für die
    # gesamte Test-Dauer eine Pool-Connection hält (stört z. B. den
    # Pool-Drain des Restore-Tests; Objekt bleibt dank expire_on_commit=False
    # voll geladen).
    db.rollback()
    return user


@pytest.fixture
def recorder_user(db: Session) -> User:
    user = User(
        username="recorder",
        email=None,
        password_hash=hash_password("recorder-pass-1234"),
        role=UserRole.RECORDER,
        is_active=True,
        force_password_change=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    db.rollback()  # Pool-Connection freigeben, s. admin_user
    return user


@pytest.fixture
def reader_user(db: Session) -> User:
    user = User(
        username="reader",
        email=None,
        password_hash=hash_password("reader-pass-12345"),
        role=UserRole.READER,
        is_active=True,
        force_password_change=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    db.rollback()  # Pool-Connection freigeben, s. admin_user
    return user


@pytest.fixture
def admin_client(admin_user: User) -> Iterator[TestClient]:
    del admin_user
    with TestClient(app) as c:
        resp = c.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "admin-pass-12345"},
        )
        assert resp.status_code == 200, resp.text
        yield c


@pytest.fixture
def recorder_client(recorder_user: User) -> Iterator[TestClient]:
    del recorder_user
    with TestClient(app) as c:
        resp = c.post(
            "/api/v1/auth/login",
            json={"username": "recorder", "password": "recorder-pass-1234"},
        )
        assert resp.status_code == 200, resp.text
        yield c


@pytest.fixture
def reader_client(reader_user: User) -> Iterator[TestClient]:
    del reader_user
    with TestClient(app) as c:
        resp = c.post(
            "/api/v1/auth/login",
            json={"username": "reader", "password": "reader-pass-12345"},
        )
        assert resp.status_code == 200, resp.text
        yield c


def reset_totp_replay_counter(username: str = "admin") -> None:
    """Setzt ``User.last_totp_counter`` zurueck.

    Simuliert, dass zwischen zwei TOTP-Einloesungen echte Zeit vergangen
    ist. Seit dem Replay-Schutz gilt jeder 30-Sekunden-Zeitschritt genau
    einmal (``services/totp.consume_totp``) — Tests, die Aktivierung und
    Login (oder Deaktivierung) in derselben Sekunde durchlaufen, wuerden
    sonst am zweiten Code scheitern, obwohl echte Nutzer dazwischen
    zwangslaeufig ein neues Fenster erwischen.

    Nicht zu verwechseln mit dem Secret-Wechsel: dass eine *Neueinrichtung*
    unmittelbar nach dem Deaktivieren funktioniert, stellt der Produktivcode
    selbst sicher (``totp_setup`` setzt den Zaehler zurueck) — dafuer gibt es
    einen eigenen Test ohne diesen Helper.
    """
    from sqlalchemy import select as _select

    from meters.db import SessionLocal
    from meters.models import User as _User

    with SessionLocal() as db:
        user = db.scalar(_select(_User).where(_User.username == username))
        assert user is not None, f"Testbenutzer {username!r} nicht gefunden"
        user.last_totp_counter = None
        db.commit()
