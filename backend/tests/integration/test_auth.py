from __future__ import annotations

import pyotp
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from tests.conftest import reset_totp_replay_counter

from meters.db import SessionLocal
from meters.models import User


def test_login_sets_cookie(client: TestClient, admin_user: User) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["requires_2fa"] is False
    assert body["me"]["username"] == "admin"
    assert "meters_session" in resp.cookies


def test_login_rejects_wrong_password(client: TestClient, admin_user: User) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "wrong-password-123"},
    )
    assert resp.status_code == 401
    assert resp.headers["content-type"].startswith("application/problem+json")


def test_me_requires_auth(client: TestClient) -> None:
    resp = client.get("/api/v1/auth/me")
    assert resp.status_code == 401


def test_me_returns_self(admin_client: TestClient) -> None:
    resp = admin_client.get("/api/v1/auth/me")
    assert resp.status_code == 200
    assert resp.json()["role"] == "admin"


def test_logout_clears_session(admin_client: TestClient) -> None:
    resp = admin_client.post("/api/v1/auth/logout")
    assert resp.status_code == 204
    follow_up = admin_client.get("/api/v1/auth/me")
    assert follow_up.status_code == 401


def test_rate_limit_locks_after_repeated_failures(client: TestClient, admin_user: User) -> None:
    for _ in range(5):
        client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "wrong"},
        )
    resp = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    assert resp.status_code == 429


def test_change_password(admin_client: TestClient) -> None:
    resp = admin_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "admin-pass-12345", "new_password": "neues-passwort-1234"},
    )
    assert resp.status_code == 200
    relogin = admin_client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "neues-passwort-1234"},
    )
    assert relogin.status_code == 200


def test_2fa_setup_activate_and_login_flow(admin_client: TestClient) -> None:
    import pyotp

    setup = admin_client.post("/api/v1/auth/2fa/setup")
    assert setup.status_code == 200
    secret = setup.json()["secret"]
    assert len(secret) >= 16

    bad = admin_client.post("/api/v1/auth/2fa/activate", json={"code": "000000"})
    assert bad.status_code == 400

    valid_code = pyotp.TOTP(secret).now()
    activated = admin_client.post("/api/v1/auth/2fa/activate", json={"code": valid_code})
    assert activated.status_code == 200
    backup_codes = activated.json()["backup_codes"]
    assert len(backup_codes) == 10

    status = admin_client.get("/api/v1/auth/2fa/status")
    assert status.status_code == 200
    assert status.json()["enabled"] is True
    assert status.json()["backup_codes_remaining"] == 10

    # Login Step 1: Username/Passwort → fordert 2FA
    fresh = TestClient(admin_client.app)
    step1 = fresh.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    assert step1.status_code == 200
    body = step1.json()
    assert body["requires_2fa"] is True
    assert body["me"] is None
    challenge = body["challenge_token"]
    assert "meters_session" not in fresh.cookies

    # Login Step 2: TOTP-Code
    reset_totp_replay_counter()
    step2 = fresh.post(
        "/api/v1/auth/2fa/verify",
        json={"challenge_token": challenge, "code": pyotp.TOTP(secret).now()},
    )
    assert step2.status_code == 200
    assert step2.json()["username"] == "admin"
    assert "meters_session" in fresh.cookies

    # Backup-Code-Login funktioniert
    fresh2 = TestClient(admin_client.app)
    s1 = fresh2.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    s2 = fresh2.post(
        "/api/v1/auth/2fa/verify",
        json={"challenge_token": s1.json()["challenge_token"], "code": backup_codes[0]},
    )
    assert s2.status_code == 200
    # Verbrauchter Code geht nicht zweimal
    fresh3 = TestClient(admin_client.app)
    s3 = fresh3.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    s4 = fresh3.post(
        "/api/v1/auth/2fa/verify",
        json={"challenge_token": s3.json()["challenge_token"], "code": backup_codes[0]},
    )
    assert s4.status_code == 401


def test_2fa_disable_requires_password_and_code(admin_client: TestClient) -> None:
    import pyotp

    setup = admin_client.post("/api/v1/auth/2fa/setup")
    secret = setup.json()["secret"]
    admin_client.post(
        "/api/v1/auth/2fa/activate",
        json={"code": pyotp.TOTP(secret).now()},
    )

    bad_pw = admin_client.post(
        "/api/v1/auth/2fa/disable",
        json={"current_password": "wrong-pw-1234", "code": pyotp.TOTP(secret).now()},
    )
    assert bad_pw.status_code == 400

    no_code = admin_client.post(
        "/api/v1/auth/2fa/disable",
        json={"current_password": "admin-pass-12345"},
    )
    assert no_code.status_code == 400

    reset_totp_replay_counter()
    ok = admin_client.post(
        "/api/v1/auth/2fa/disable",
        json={
            "current_password": "admin-pass-12345",
            "code": pyotp.TOTP(secret).now(),
        },
    )
    assert ok.status_code == 200
    assert ok.json()["totp_enabled"] is False


def test_regenerate_backup_codes_requires_password_and_code(
    admin_client: TestClient, db: Session
) -> None:
    """Neue Backup-Codes nur mit Passwort + zweitem Faktor.

    Sonst macht ein entwendetes Session-Cookie den Angreifer dauerhaft zum
    Besitzer eines zweiten Faktors (frische Backup-Codes → 2FA abschaltbar).
    """
    import pyotp
    from sqlalchemy import select

    from meters.models import AuditAction, AuditLog

    secret = admin_client.post("/api/v1/auth/2fa/setup").json()["secret"]
    totp = pyotp.TOTP(secret)
    activated = admin_client.post("/api/v1/auth/2fa/activate", json={"code": totp.now()})
    old_codes = activated.json()["backup_codes"]
    reset_totp_replay_counter()

    url = "/api/v1/auth/2fa/backup-codes/regenerate"
    assert admin_client.post(url).status_code == 422
    no_code = admin_client.post(url, json={"current_password": "admin-pass-12345"})
    assert no_code.status_code == 400
    bad_pw = admin_client.post(url, json={"current_password": "falsch-1234", "code": totp.now()})
    assert bad_pw.status_code == 400
    bad_code = admin_client.post(
        url, json={"current_password": "admin-pass-12345", "code": "000000"}
    )
    assert bad_code.status_code == 400

    ok = admin_client.post(url, json={"current_password": "admin-pass-12345", "code": old_codes[0]})
    assert ok.status_code == 200, ok.text
    assert len(ok.json()["backup_codes"]) == 10
    assert set(ok.json()["backup_codes"]).isdisjoint(old_codes)

    actions = db.scalars(select(AuditLog.action)).all()
    assert AuditAction.BACKUP_CODES_REGENERATED in actions


def test_2fa_challenge_expires_after_ttl(admin_client: TestClient) -> None:
    """Audit 5.4: Pending-Challenge wird nach 5 Min abgelehnt.

    Der Datenbank-Zeitstempel wird künstlich in die Vergangenheit gesetzt;
    danach muss ``/2fa/verify`` mit 401 ablehnen, auch wenn der TOTP-Code
    formal gültig wäre.
    """
    from datetime import UTC, datetime, timedelta

    import pyotp

    from meters.db import SessionLocal
    from meters.models import PendingTotpChallenge

    setup = admin_client.post("/api/v1/auth/2fa/setup")
    secret = setup.json()["secret"]
    admin_client.post(
        "/api/v1/auth/2fa/activate",
        json={"code": pyotp.TOTP(secret).now()},
    )

    fresh = TestClient(admin_client.app)
    step1 = fresh.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    challenge_token = step1.json()["challenge_token"]
    assert challenge_token

    # Künstlich altern lassen: setze expires_at 1 Sekunde in die Vergangenheit
    with SessionLocal() as db:
        ch = db.query(PendingTotpChallenge).first()
        assert ch is not None
        ch.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()

    expired = fresh.post(
        "/api/v1/auth/2fa/verify",
        json={"challenge_token": challenge_token, "code": pyotp.TOTP(secret).now()},
    )
    assert expired.status_code == 401


def test_2fa_drift_tolerance(admin_client: TestClient) -> None:
    """Audit 5.4: pyotp.verify mit ``valid_window=1`` toleriert ±30 s Drift."""
    import pyotp

    setup = admin_client.post("/api/v1/auth/2fa/setup")
    secret = setup.json()["secret"]
    admin_client.post(
        "/api/v1/auth/2fa/activate",
        json={"code": pyotp.TOTP(secret).now()},
    )

    fresh = TestClient(admin_client.app)
    step1 = fresh.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    challenge = step1.json()["challenge_token"]

    # Der Zaehler steht nach dem Aktivieren auf dem aktuellen Schritt; er ist
    # monoton, wuerde den aelteren Code also ablehnen. Hier geht es um die
    # Drift-Toleranz, nicht um den Replay-Schutz (der hat einen eigenen Test).
    reset_totp_replay_counter()

    # Code aus dem vorherigen 30-Sekunden-Fenster (-1 Step) sollte akzeptiert sein
    totp = pyotp.TOTP(secret)
    now_t = int(__import__("time").time())
    prev_code = totp.at(now_t - 30)
    resp = fresh.post(
        "/api/v1/auth/2fa/verify",
        json={"challenge_token": challenge, "code": prev_code},
    )
    assert resp.status_code == 200, resp.text


def test_force_password_change_blocks_other_endpoints(client: TestClient, admin_user: User) -> None:
    """Audit 5.10: User mit ``force_password_change=true`` darf keine anderen
    Endpoints aufrufen — er muss erst ``/auth/change-password`` durchlaufen."""
    from meters.db import SessionLocal

    # Flag setzen
    with SessionLocal() as db:
        u = db.query(User).filter(User.username == "admin").first()
        assert u is not None
        u.force_password_change = True
        db.commit()

    login = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    assert login.status_code == 200
    assert login.json()["me"]["force_password_change"] is True

    # Aufruf eines normalen Endpoints sollte abgewiesen werden
    blocked = client.get("/api/v1/measuring-points")
    assert blocked.status_code in (401, 403)

    # /auth/change-password muss durchgehen
    change = client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": "admin-pass-12345",
            "new_password": "neues-passwort-1234",
        },
    )
    assert change.status_code == 200
    assert change.json()["force_password_change"] is False

    # Jetzt funktioniert auch der Listen-Endpoint
    after = client.get("/api/v1/measuring-points")
    assert after.status_code == 200


def test_2fa_challenge_bound_to_user_agent(admin_client: TestClient) -> None:
    """Pending-Challenge wird beim Erzeugen mit UA gespeichert; eine
    Verify-Request mit anderer UA muss abgelehnt werden, sonst wäre der
    abgegriffene Challenge-Token wiederverwendbar."""
    import pyotp

    # Setup: 2FA aktivieren
    setup = admin_client.post("/api/v1/auth/2fa/setup")
    secret = setup.json()["secret"]
    admin_client.post(
        "/api/v1/auth/2fa/activate",
        json={"code": pyotp.TOTP(secret).now()},
    )

    # Login Step 1 in einem neuen Client (UA = "test-agent-A")
    a = TestClient(admin_client.app, headers={"user-agent": "test-agent-A"})
    step1 = a.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    assert step1.status_code == 200
    challenge_token = step1.json()["challenge_token"]
    assert challenge_token

    # Step 2 in einem anderen Client (UA = "test-agent-B") — gleicher
    # Challenge-Token, aber andere UA → muss 401 sein.
    import time

    time.sleep(1)  # neuer TOTP-Counter, damit Code nicht aus Step 1 wirkt
    b = TestClient(admin_client.app, headers={"user-agent": "test-agent-B"})
    bad = b.post(
        "/api/v1/auth/2fa/verify",
        json={"challenge_token": challenge_token, "code": pyotp.TOTP(secret).now()},
    )
    assert bad.status_code == 401, bad.text


def test_datetimes_serialized_as_utc_with_z_suffix(
    admin_client: TestClient, admin_user: User
) -> None:
    """Server-erzeugte Zeitstempel müssen mit ``Z`` enden, sonst interpretiert
    der Browser sie als lokale Zeit (ES2017) und die Anzeige ist um den UTC-
    Offset verschoben."""
    me = admin_client.get("/api/v1/auth/me")
    assert me.status_code == 200
    last_login = me.json()["last_login_at"]
    assert isinstance(last_login, str)
    assert last_login.endswith("Z"), last_login

    users = admin_client.get("/api/v1/users")
    assert users.status_code == 200
    rows = users.json()
    assert rows
    for row in rows:
        assert row["created_at"].endswith("Z"), row
        if row["last_login_at"] is not None:
            assert row["last_login_at"].endswith("Z"), row


def test_login_blocked_for_inactive_user(client: TestClient, db: Session) -> None:
    """Deaktivierter User (is_active=False) darf nicht einloggen — auch nicht
    mit korrektem Passwort."""
    from meters.core.security import hash_password
    from meters.models import User, UserRole

    db.add(
        User(
            username="deactivated",
            email=None,
            password_hash=hash_password("ungelogen-1234"),
            role=UserRole.RECORDER,
            is_active=False,
            force_password_change=False,
        )
    )
    db.commit()

    resp = client.post(
        "/api/v1/auth/login",
        json={"username": "deactivated", "password": "ungelogen-1234"},
    )
    assert resp.status_code == 401, resp.text


# ---------------------------------------------------------------------------
# Admin-2FA-Pflicht (METERS_REQUIRE_TOTP_FOR_ADMIN) — Opt-in, Default aus
# ---------------------------------------------------------------------------


def test_admin_without_totp_is_blocked_when_required(
    admin_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Flag an: Admin ohne aktives TOTP wird auf nicht-allowlisteten Endpoints
    mit 403 + ``require_totp_setup`` geblockt."""
    from meters.core import config as cfg

    monkeypatch.setattr(cfg.settings, "require_totp_for_admin", True)
    resp = admin_client.get("/api/v1/measuring-points")
    assert resp.status_code == 403, resp.text
    assert resp.json().get("require_totp_setup") is True


def test_admin_without_totp_can_reach_2fa_setup_when_required(
    admin_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Die Einrichtungs-Endpoints bleiben erreichbar — sonst könnte der Admin
    die erzwungene 2FA nie aktivieren."""
    from meters.core import config as cfg

    monkeypatch.setattr(cfg.settings, "require_totp_for_admin", True)
    assert admin_client.get("/api/v1/auth/me").status_code == 200
    assert admin_client.post("/api/v1/auth/2fa/setup").status_code == 200


def test_admin_with_totp_not_blocked_when_required(
    admin_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Admin MIT aktivem TOTP wird nicht geblockt."""
    import pyotp

    from meters.core import config as cfg

    setup = admin_client.post("/api/v1/auth/2fa/setup")
    secret = setup.json()["secret"]
    activated = admin_client.post(
        "/api/v1/auth/2fa/activate", json={"code": pyotp.TOTP(secret).now()}
    )
    assert activated.status_code == 200, activated.text

    monkeypatch.setattr(cfg.settings, "require_totp_for_admin", True)
    assert admin_client.get("/api/v1/measuring-points").status_code == 200


def test_recorder_not_blocked_by_admin_totp_requirement(
    recorder_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Die Pflicht gilt nur für Admins — Recorder (auch im LAN) unterliegen
    nie einem MFA-Zwang."""
    from meters.core import config as cfg

    monkeypatch.setattr(cfg.settings, "require_totp_for_admin", True)
    assert recorder_client.get("/api/v1/measuring-points").status_code == 200


def test_me_exposes_must_setup_totp_flag(
    admin_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """``MeResponse.must_setup_totp`` steuert den Frontend-Guard. Default
    (Flag aus) ist es False, mit Flag an für einen Admin ohne TOTP True."""
    from meters.core import config as cfg

    assert admin_client.get("/api/v1/auth/me").json()["must_setup_totp"] is False
    monkeypatch.setattr(cfg.settings, "require_totp_for_admin", True)
    assert admin_client.get("/api/v1/auth/me").json()["must_setup_totp"] is True


def test_2fa_verify_throttled_per_username(admin_client: TestClient, client: TestClient) -> None:
    """Tier-1-Härtung: ``/2fa/verify`` drosselt zusätzlich pro Username.

    Schützt gegen 2FA-Code-Brute-Force, wenn ein Angreifer per IP-Rotation den
    IP-Limiter umgeht. Ein legitimer Nutzer mit korrektem Code ist nicht
    betroffen — geprüft wird die Sperre, nicht der Code.
    """
    import pyotp

    from meters.services.rate_limit import username_limiter

    setup = admin_client.post("/api/v1/auth/2fa/setup")
    secret = setup.json()["secret"]
    activated = admin_client.post(
        "/api/v1/auth/2fa/activate", json={"code": pyotp.TOTP(secret).now()}
    )
    assert activated.status_code == 200, activated.text

    login = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    assert login.json()["requires_2fa"] is True
    challenge = login.json()["challenge_token"]

    # Username-Bucket hart sperren, ohne den IP-Limiter zu triggern.
    username_limiter._state.clear()
    for _ in range(username_limiter._max):
        username_limiter.record_failure("admin")

    try:
        resp = client.post(
            "/api/v1/auth/2fa/verify",
            json={"challenge_token": challenge, "code": pyotp.TOTP(secret).now()},
        )
        assert resp.status_code == 429, resp.text
        assert "2FA" in resp.json()["detail"]
    finally:
        # username_limiter wird (anders als login_limiter) vom conftest-
        # Cleanup nicht zurückgesetzt — hier selbst aufräumen.
        username_limiter._state.clear()


def test_2fa_bruteforce_not_reset_by_password_step(
    admin_client: TestClient, client: TestClient
) -> None:
    """Ein korrektes Passwort darf die 2FA-Fehlversuchs-Zähler nicht leeren.

    Sonst kann ein Angreifer mit bekanntem Passwort vor jedem Bündel
    TOTP-Rateversuche neu einloggen und die Sperre nie erreichen
    (unbegrenzter Brute-Force auf den 6-stelligen Code). Erst ein
    vollständig erfolgreicher Login (inkl. 2FA) setzt die Buckets zurück.
    """
    import time

    import pyotp

    from meters.services.rate_limit import username_limiter

    secret = admin_client.post("/api/v1/auth/2fa/setup").json()["secret"]
    totp = pyotp.TOTP(secret)
    activated = admin_client.post("/api/v1/auth/2fa/activate", json={"code": totp.now()})
    assert activated.status_code == 200, activated.text
    username_limiter._state.clear()

    counter = int(time.time()) // 30
    valid = {totp.generate_otp(counter + offset) for offset in range(-2, 3)}
    invalid_codes = iter(f"{i:06d}" for i in range(100) if f"{i:06d}" not in valid)

    try:
        statuses: list[int] = []
        for _ in range(4):
            login = client.post(
                "/api/v1/auth/login",
                json={"username": "admin", "password": "admin-pass-12345"},
            )
            statuses.append(login.status_code)
            if login.status_code != 200:
                break
            challenge = login.json()["challenge_token"]
            for _ in range(4):
                resp = client.post(
                    "/api/v1/auth/2fa/verify",
                    json={"challenge_token": challenge, "code": next(invalid_codes)},
                )
                statuses.append(resp.status_code)
        assert 429 in statuses, statuses
        # Spätestens nach dem 5. Fehlversuch (IP-Limiter) ist Schluss.
        assert statuses.count(401) <= 5, statuses
    finally:
        username_limiter._state.clear()


def test_full_2fa_login_resets_failure_buckets(
    admin_client: TestClient, client: TestClient
) -> None:
    """Gegenprobe: Nach erfolgreichem 2FA-Login sind frühere Fehlversuche vergessen."""
    import pyotp

    from meters.services.rate_limit import login_limiter, username_limiter

    secret = admin_client.post("/api/v1/auth/2fa/setup").json()["secret"]
    totp = pyotp.TOTP(secret)
    admin_client.post("/api/v1/auth/2fa/activate", json={"code": totp.now()})
    reset_totp_replay_counter()
    username_limiter._state.clear()
    login_limiter._state.clear()

    try:
        for _ in range(3):
            client.post("/api/v1/auth/login", json={"username": "admin", "password": "falsch"})
        login = client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "admin-pass-12345"},
        )
        assert login.status_code == 200, login.text
        verified = client.post(
            "/api/v1/auth/2fa/verify",
            json={"challenge_token": login.json()["challenge_token"], "code": totp.now()},
        )
        assert verified.status_code == 200, verified.text
        assert "admin" not in username_limiter._state
        assert not login_limiter._state
    finally:
        username_limiter._state.clear()


def test_2fa_code_cannot_be_replayed(admin_client: TestClient) -> None:
    """Ein einmal eingeloester TOTP-Code ist verbraucht.

    Ohne Replay-Schutz blieb ein abgefangener 6-stelliger Code im gesamten
    Toleranzfenster (bis zu 90 s) gueltig — genug fuer einen Phishing-Proxy
    oder einen Blick ueber die Schulter. Auch der *vorherige* Zeitschritt
    darf danach nicht mehr durchgehen, der Zaehler ist monoton.
    """
    import pyotp

    setup = admin_client.post("/api/v1/auth/2fa/setup")
    secret = setup.json()["secret"]
    admin_client.post("/api/v1/auth/2fa/activate", json={"code": pyotp.TOTP(secret).now()})
    reset_totp_replay_counter()

    fresh = TestClient(admin_client.app)
    login = fresh.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    challenge = login.json()["challenge_token"]
    code = pyotp.TOTP(secret).now()

    first = fresh.post(
        "/api/v1/auth/2fa/verify",
        json={"challenge_token": challenge, "code": code},
    )
    assert first.status_code == 200, first.text

    # Zweiter Anmeldeversuch mit demselben Code muss scheitern.
    again = TestClient(admin_client.app)
    login2 = again.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    replay = again.post(
        "/api/v1/auth/2fa/verify",
        json={"challenge_token": login2.json()["challenge_token"], "code": code},
    )
    assert replay.status_code == 401, replay.text
    assert "meters_session" not in again.cookies


def test_2fa_can_be_reconfigured_within_same_time_step(admin_client: TestClient) -> None:
    """Deaktivieren und sofort neu einrichten muss im selben Zeitfenster gehen.

    Der Replay-Zaehler ist reine Zeit und gilt secret-uebergreifend. Ohne
    Reset in ``/2fa/setup`` haette das Deaktivieren den aktuellen Zeitschritt
    verbraucht, und die anschliessende Aktivierung waere mit der
    irrefuehrenden Meldung "Invalid TOTP code" gescheitert — bei voellig
    korrektem Code. Bewusst OHNE ``reset_totp_replay_counter``: genau das
    soll der Produktivcode leisten.
    """
    import pyotp

    setup = admin_client.post("/api/v1/auth/2fa/setup")
    secret = setup.json()["secret"]
    admin_client.post("/api/v1/auth/2fa/activate", json={"code": pyotp.TOTP(secret).now()})
    reset_totp_replay_counter()

    disabled = admin_client.post(
        "/api/v1/auth/2fa/disable",
        json={"current_password": "admin-pass-12345", "code": pyotp.TOTP(secret).now()},
    )
    assert disabled.status_code == 200, disabled.text

    # Neueinrichtung unmittelbar danach — selber Zeitschritt, neues Secret.
    setup2 = admin_client.post("/api/v1/auth/2fa/setup")
    assert setup2.status_code == 200, setup2.text
    secret2 = setup2.json()["secret"]
    activated = admin_client.post(
        "/api/v1/auth/2fa/activate", json={"code": pyotp.TOTP(secret2).now()}
    )
    assert activated.status_code == 200, activated.text
    assert admin_client.get("/api/v1/auth/2fa/status").json()["enabled"] is True


def test_change_password_rotates_all_sessions(admin_client: TestClient) -> None:
    """Passwortwechsel meldet alle anderen Geraete ab und rotiert die eigene Session.

    Ein Passwortwechsel ist oft die Reaktion auf ein verlorenes Geraet oder
    ein gestohlenes Cookie. Ohne Rotation ueberlebte ausgerechnet der
    Diebstahl den Wechsel: das gestohlene Cookie ist derselbe Token wie der
    des Opfers, eine blosse "alle ausser meiner"-Regel wuerde ihn verschonen.
    """
    # Zweites Geraet: eigener Client, eigener Login, eigener Token.
    zweites_geraet = TestClient(admin_client.app)
    login = zweites_geraet.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": "admin-pass-12345"},
    )
    assert login.status_code == 200, login.text
    assert zweites_geraet.get("/api/v1/auth/me").status_code == 200

    altes_cookie = admin_client.cookies.get("meters_session")
    wechsel = admin_client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": "admin-pass-12345",
            "new_password": "neues-pass-45678",
        },
    )
    assert wechsel.status_code == 200, wechsel.text

    # Das zweite Geraet ist abgemeldet.
    assert zweites_geraet.get("/api/v1/auth/me").status_code == 401

    # Der wechselnde Browser bleibt angemeldet — aber mit *neuem* Token.
    neues_cookie = admin_client.cookies.get("meters_session")
    assert neues_cookie is not None
    assert neues_cookie != altes_cookie, "Session wurde nicht rotiert"
    assert admin_client.get("/api/v1/auth/me").status_code == 200

    # Und der alte Token ist tot.
    mit_altem_token = TestClient(admin_client.app)
    mit_altem_token.cookies.set("meters_session", altes_cookie or "")
    assert mit_altem_token.get("/api/v1/auth/me").status_code == 401


@pytest.mark.parametrize(
    ("passwort", "erwartet"),
    [
        ("x" * 72, 200),
        ("x" * 73, 422),
        ("ü" * 36, 200),  # 72 Bytes in UTF-8
        ("ü" * 37, 422),  # 74 Bytes — Umlaute zaehlen doppelt
    ],
)
def test_change_password_enforces_bcrypt_byte_limit(
    admin_client: TestClient, passwort: str, erwartet: int
) -> None:
    """bcrypt wirft ab 73 Bytes — ohne Validierung waere das ein HTTP 500.

    Gezaehlt wird in Bytes, nicht in Zeichen: ausgerechnet lange Passphrasen
    und Umlaute haetten die App sonst zum Fehler gebracht.
    """
    resp = admin_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "admin-pass-12345", "new_password": passwort},
    )
    assert resp.status_code == erwartet, resp.text


def test_session_expiry_is_fixed_from_login(admin_client: TestClient) -> None:
    """Schreibende Anfragen verlängern die Sitzung nicht (docs/auth.md)."""
    from datetime import UTC, datetime, timedelta

    from meters.models import Session as SessionModel

    with SessionLocal() as db:
        session = db.query(SessionModel).one()
        session.expires_at = datetime.now(UTC) + timedelta(days=1)
        db.commit()
        db.refresh(session)
        before = session.expires_at

    layout = admin_client.get("/api/v1/auth/me/dashboard-layout").json()
    assert admin_client.put("/api/v1/auth/me/dashboard-layout", json=layout).status_code == 200

    with SessionLocal() as db:
        assert db.query(SessionModel).one().expires_at == before


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/api/v1/auth/change-password", {"new_password": "ein-neues-passwort-123"}),
        ("/api/v1/auth/2fa/disable", {}),
    ],
)
def test_wrong_current_password_is_throttled_and_audited(
    admin_client: TestClient, path: str, body: dict[str, str]
) -> None:
    from meters.models import AuditAction, AuditLog
    from meters.services.rate_limit import reauth_limiter, username_limiter

    wrong = {**body, "current_password": "falsch"}
    for _ in range(reauth_limiter._max):
        assert admin_client.post(path, json=wrong).status_code == 400
    locked = admin_client.post(path, json=wrong)
    assert locked.status_code == 429
    assert "Erneut versuchen" in locked.json()["detail"]

    # Eigener Zähler: Ein gestohlenes Cookie darf die Anmeldung nicht sperren.
    assert username_limiter.check("admin") is None
    with SessionLocal() as db:
        entries = db.query(AuditLog).filter_by(action=AuditAction.LOGIN_FAILED).all()
        assert len(entries) == reauth_limiter._max
        assert all(e.user_id is not None for e in entries)
        assert "falsch" not in str([e.diff for e in entries])


def test_wrong_reauth_code_is_throttled_and_audited(admin_client: TestClient) -> None:
    from meters.models import AuditAction, AuditLog
    from meters.services.rate_limit import reauth_limiter

    secret = admin_client.post("/api/v1/auth/2fa/setup").json()["secret"]
    code = pyotp.TOTP(secret).now()
    assert admin_client.post("/api/v1/auth/2fa/activate", json={"code": code}).status_code == 200

    body = {"current_password": "admin-pass-12345", "code": "abcdef"}
    for _ in range(reauth_limiter._max):
        assert admin_client.post("/api/v1/auth/2fa/disable", json=body).status_code == 400
    path = "/api/v1/auth/2fa/backup-codes/regenerate"
    assert admin_client.post(path, json=body).status_code == 429

    with SessionLocal() as db:
        failed = db.query(AuditLog).filter_by(action=AuditAction.TOTP_FAILED).count()
        assert failed == reauth_limiter._max
