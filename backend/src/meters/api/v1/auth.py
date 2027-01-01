"""Authentifizierungs-Routen.

Login, Logout, ``/me``, Passwort-Änderung sowie der zweistufige
TOTP-Flow:

1. ``POST /auth/login`` mit Username/Passwort.
   * User ohne 2FA: setzt direkt ein Session-Cookie und liefert
     ``LoginResponse(requires_2fa=False, me=...)``.
   * User mit 2FA: legt eine ``PendingTotpChallenge`` an und liefert
     ``LoginResponse(requires_2fa=True, challenge_token=...)`` — kein
     Cookie. Der Frontend-Step-2 ruft dann ``POST /auth/2fa/verify``.

Sessions werden weiterhin server-seitig gehalten; rate-limit + audit
greifen unverändert.
"""

from __future__ import annotations

from typing import Literal, NoReturn

from fastapi import APIRouter, Request, Response, status
from sqlalchemy.orm import Session as DbSession

from meters.api.deps import CurrentUser, DbDep, client_ip
from meters.core.config import settings
from meters.core.problem import ProblemError
from meters.core.security import SESSION_COOKIE_NAME, hash_password, verify_password
from meters.models import AuditAction, AuditEntityType, User
from meters.schemas import (
    BackupCodesResponse,
    ChangePasswordRequest,
    DashboardLayout,
    LoginRequest,
    LoginResponse,
    MeResponse,
    TotpActivateRequest,
    TotpActivateResponse,
    TotpDisableRequest,
    TotpReauthRequest,
    TotpSetupResponse,
    TotpStatusResponse,
    TotpVerifyRequest,
)
from meters.schemas.dashboard_layout import normalize_layout
from meters.services import auth as auth_service
from meters.services import totp as totp_service
from meters.services.audit import record
from meters.services.rate_limit import login_limiter, reauth_limiter, username_limiter

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_session_cookie(response: Response, token: str) -> None:
    samesite_value: Literal["lax", "strict", "none"] = (
        "strict" if settings.cookie_samesite == "strict" else "lax"
    )
    response.set_cookie(
        SESSION_COOKIE_NAME,
        token,
        max_age=60 * 60 * 24 * settings.session_lifetime_days,
        httponly=True,
        samesite=samesite_value,
        secure=settings.cookie_secure,
        path="/",
    )


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: DbDep,
) -> LoginResponse:
    ip = client_ip(request) or "unknown"
    username_key = payload.username.strip().lower()
    locked_for = login_limiter.check(ip)
    if locked_for is None:
        locked_for = username_limiter.check(username_key)
    if locked_for is not None:
        raise ProblemError(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            title="Too many attempts",
            detail=f"Login gesperrt. Erneut versuchen in ~{int(locked_for)}s.",
        )

    user = auth_service.authenticate(db, username=payload.username, password=payload.password)
    if user is None:
        login_limiter.record_failure(ip)
        username_limiter.record_failure(username_key)
        record(
            db,
            user_id=None,
            action=AuditAction.LOGIN_FAILED,
            entity_type=AuditEntityType.USER,
            entity_id=None,
            # Sanitiert: nur lowercased + auf 32 Zeichen begrenzt. Schützt
            # vor versehentlich ins Username-Feld getippten Passwörtern,
            # die sonst im Klartext im Audit-Log landen würden.
            diff={"username": username_key[:32]},
            ip_address=ip,
        )
        db.commit()
        raise ProblemError(status_code=401, title="Invalid credentials")

    user_agent = request.headers.get("user-agent")

    if user.totp_enabled and user.totp_secret:
        # Zwischenschritt: TOTP-Code verlangen. Die Fehlversuchs-Buckets
        # bleiben hier bewusst stehen — erst ein vollständig erfolgreicher
        # Login in ``verify_2fa`` leert sie. Sonst könnte ein Angreifer mit
        # bekanntem Passwort sie vor jedem Bündel TOTP-Rateversuche per
        # Re-Login zurücksetzen und die Sperre nie erreichen.
        _challenge, challenge_token = totp_service.create_pending_challenge(
            db, user=user, user_agent=user_agent, ip_address=ip
        )
        db.commit()
        return LoginResponse(requires_2fa=True, challenge_token=challenge_token)

    # Direkter Login (kein 2FA) — final erfolgreich, Buckets leeren.
    login_limiter.record_success(ip)
    username_limiter.record_success(username_key)
    _session, token = auth_service.issue_session(
        db, user=user, user_agent=user_agent, ip_address=ip
    )
    db.commit()
    db.refresh(user)
    _set_session_cookie(response, token)
    return LoginResponse(requires_2fa=False, me=MeResponse.model_validate(user))


@router.post("/2fa/verify", response_model=MeResponse)
def verify_2fa(
    payload: TotpVerifyRequest,
    request: Request,
    response: Response,
    db: DbDep,
) -> MeResponse:
    ip = client_ip(request) or "unknown"
    # IP-basierte Sperre (gleiche wie beim 1FA-Login). Schützt gegen
    # 2FA-Code-Brute-Force, wenn ein Angreifer einen Pending-Challenge-
    # Token hat und schnell durch die 6-stelligen Codes iteriert.
    locked_for = login_limiter.check(ip)
    if locked_for is not None:
        raise ProblemError(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            title="Too many attempts",
            detail=f"2FA-Versuche gesperrt. Erneut versuchen in ~{int(locked_for)}s.",
        )
    user_agent = request.headers.get("user-agent")
    resolved = totp_service.resolve_pending_challenge(
        db,
        token=payload.challenge_token,
        user_agent=user_agent,
        ip_address=ip,
    )
    if resolved is None:
        raise ProblemError(status_code=401, title="Challenge expired or unknown")
    user, challenge = resolved

    # Zusätzlich zum IP-Limiter den Username-Bucket prüfen: schützt gegen
    # 2FA-Code-Brute-Force, wenn ein Angreifer per IP-Rotation (Botnet, IPv6)
    # den IP-Limiter umgeht. Der User ist über die Challenge bekannt. Ein
    # legitimer Nutzer mit korrektem Code akkumuliert keine Fehlversuche und
    # ist von dieser Sperre nicht betroffen.
    username_locked = username_limiter.check(user.username.lower())
    if username_locked is not None:
        raise ProblemError(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            title="Too many attempts",
            detail=f"2FA-Versuche gesperrt. Erneut versuchen in ~{int(username_locked)}s.",
        )

    if not user.totp_secret or not user.totp_enabled:
        # Sicherheits-Failsafe: User hat 2FA in der Zwischenzeit deaktiviert.
        totp_service.consume_pending_challenge(db, challenge=challenge)
        db.commit()
        raise ProblemError(status_code=400, title="TOTP not enabled")

    code = payload.code.strip()
    success = totp_service.consume_totp(db, user=user, code=code)
    audit_action = AuditAction.LOGIN
    diff: dict[str, object] | None = None
    # Backup-Code-Variante (16 Hex-Zeichen, optional mit Trennstrich).
    if not success and totp_service.consume_backup_code(db, user=user, code=code):
        success = True
        audit_action = AuditAction.BACKUP_CODE_USED
        diff = {"remaining": totp_service.remaining_backup_codes(db, user=user)}

    if not success:
        login_limiter.record_failure(ip)
        username_limiter.record_failure(user.username.lower())
        record(
            db,
            user_id=user.id,
            action=AuditAction.TOTP_FAILED,
            entity_type=AuditEntityType.USER,
            entity_id=user.id,
            ip_address=ip,
        )
        db.commit()
        raise ProblemError(status_code=401, title="Invalid TOTP code")

    totp_service.consume_pending_challenge(db, challenge=challenge)
    # Login final erfolgreich: beide Buckets leeren, sodass die Failure-Counter
    # vom 1FA-Step nicht in eine spätere Sperre umschlagen.
    login_limiter.record_success(ip)
    username_limiter.record_success(user.username.lower())
    _session, token = auth_service.issue_session(
        db, user=user, user_agent=user_agent, ip_address=ip
    )
    if audit_action == AuditAction.BACKUP_CODE_USED:
        record(
            db,
            user_id=user.id,
            action=audit_action,
            entity_type=AuditEntityType.USER,
            entity_id=user.id,
            diff=diff,
            ip_address=ip,
        )
    db.commit()
    db.refresh(user)
    _set_session_cookie(response, token)
    return MeResponse.model_validate(user)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: DbDep, user: CurrentUser) -> Response:
    session = getattr(request.state, "session", None)
    if session is not None:
        auth_service.revoke_session(db, session=session, ip_address=client_ip(request))
        db.commit()
    response.delete_cookie(SESSION_COOKIE_NAME, path="/")
    response.status_code = 204
    return response


@router.get("/me", response_model=MeResponse)
def me(user: CurrentUser) -> MeResponse:
    return MeResponse.model_validate(user)


# Dashboard-Layout des angemeldeten Users. Reine UI-Praeferenz: kein Audit,
# keine fremden User adressierbar (keine ID im Pfad).
@router.get("/me/dashboard-layout", response_model=DashboardLayout)
def get_dashboard_layout(user: CurrentUser) -> DashboardLayout:
    return normalize_layout(user.dashboard_layout)


@router.put("/me/dashboard-layout", response_model=DashboardLayout)
def put_dashboard_layout(payload: DashboardLayout, db: DbDep, user: CurrentUser) -> DashboardLayout:
    layout = normalize_layout(payload.model_dump())
    user.dashboard_layout = layout.model_dump()
    db.commit()
    return layout


def _reject_reauth(
    db: DbSession, *, user: User, action: AuditAction, title: str, request: Request
) -> NoReturn:
    """Zählt und protokolliert einen Fehlversuch innerhalb einer Sitzung."""
    reauth_limiter.record_failure(str(user.id))
    record(
        db,
        user_id=user.id,
        action=action,
        entity_type=AuditEntityType.USER,
        entity_id=user.id,
        diff={"path": request.url.path},
        ip_address=client_ip(request),
    )
    db.commit()
    raise ProblemError(status_code=400, title=title)


def _verify_current_password(db: DbSession, *, user: User, password: str, request: Request) -> None:
    locked_for = reauth_limiter.check(str(user.id))
    if locked_for is not None:
        raise ProblemError(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            title="Too many attempts",
            detail=f"Zu viele Fehlversuche. Erneut versuchen in ~{int(locked_for)}s.",
        )
    if not verify_password(password, user.password_hash):
        _reject_reauth(
            db,
            user=user,
            action=AuditAction.LOGIN_FAILED,
            title="Current password incorrect",
            request=request,
        )


@router.post("/change-password", response_model=MeResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    db: DbDep,
    user: CurrentUser,
) -> MeResponse:
    _verify_current_password(db, user=user, password=payload.current_password, request=request)
    if payload.current_password == payload.new_password:
        raise ProblemError(status_code=400, title="New password must differ")

    user.password_hash = hash_password(payload.new_password)
    user.force_password_change = False
    # Ein Passwortwechsel ist haeufig die Reaktion auf ein abhanden
    # gekommenes Geraet oder einen Cookie-Diebstahl. Bliebe eine fremde
    # Session bestehen, liefe die Schutzreaktion ins Leere: Sessions sind
    # 30 Tage gueltig.
    #
    # Darum *rotieren* statt ausnehmen: alle Sessions fallen, auch die
    # eigene, und der Nutzer bekommt sofort eine neue. Wuerden wir die
    # aktuelle verschonen, ueberlebte ausgerechnet ein gestohlenes Cookie
    # den Wechsel — es ist ja derselbe Token wie der des Opfers. Nebenbei
    # ist das die uebliche Regel "Session-ID bei Credential-Wechsel
    # rotieren" (Session-Fixation).
    auth_service.revoke_all_for_user(
        db,
        user_id=user.id,
        ip_address=client_ip(request),
    )
    _session, new_token = auth_service.issue_session(
        db,
        user=user,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    _set_session_cookie(response, new_token)
    record(
        db,
        user_id=user.id,
        action=AuditAction.PASSWORD_CHANGED,
        entity_type=AuditEntityType.USER,
        entity_id=user.id,
        ip_address=client_ip(request),
    )
    db.commit()
    db.refresh(user)
    return MeResponse.model_validate(user)


# ---------------------------------------------------------------------------
# 2FA-Self-Service-Endpoints
# ---------------------------------------------------------------------------


@router.get("/2fa/status", response_model=TotpStatusResponse)
def totp_status(db: DbDep, user: CurrentUser) -> TotpStatusResponse:
    return TotpStatusResponse(
        enabled=user.totp_enabled,
        backup_codes_remaining=totp_service.remaining_backup_codes(db, user=user),
    )


@router.post("/2fa/setup", response_model=TotpSetupResponse)
def totp_setup(db: DbDep, user: CurrentUser) -> TotpSetupResponse:
    """Erzeugt ein neues, **nicht aktiviertes** Secret und gibt QR + URI zurück.

    Das Secret wird sofort an ``user.totp_secret`` geschrieben (so muss
    der Frontend nichts speichern), aber ``totp_enabled`` bleibt False —
    erst ``/2fa/activate`` mit gültigem Code aktiviert es.
    """
    if user.totp_enabled:
        raise ProblemError(
            status_code=400,
            title="TOTP already enabled",
            detail="Erst deaktivieren, dann neu einrichten.",
        )
    secret = totp_service.generate_secret()
    user.totp_secret = secret
    # Der Replay-Zaehler ist reine Zeit und damit secret-uebergreifend.
    # Ohne Reset schlaegt die Neueinrichtung fehl, wenn sie im selben
    # 30-Sekunden-Schritt passiert wie die vorangegangene Deaktivierung:
    # der Aktivierungscode waere "schon verbraucht", mit der irrefuehrenden
    # Meldung "Invalid TOTP code". Gefahrlos, weil ``/2fa/setup``
    # ``totp_enabled=False`` voraussetzt — es gibt hier keinen TOTP-Login,
    # der sich wiederholen liesse.
    user.last_totp_counter = None
    db.commit()
    uri = totp_service.provisioning_uri(secret=secret, username=user.username)
    return TotpSetupResponse(
        secret=secret,
        provisioning_uri=uri,
        qr_png_base64=totp_service.qr_png_base64(uri),
    )


@router.post("/2fa/activate", response_model=TotpActivateResponse)
def totp_activate(
    payload: TotpActivateRequest,
    request: Request,
    db: DbDep,
    user: CurrentUser,
) -> TotpActivateResponse:
    if user.totp_enabled:
        raise ProblemError(status_code=400, title="TOTP already enabled")
    if not user.totp_secret:
        raise ProblemError(
            status_code=400,
            title="No TOTP setup pending",
            detail="Vorher /2fa/setup aufrufen.",
        )
    # Auch hier ueber consume_totp: sonst liesse sich der Code, mit dem
    # 2FA gerade aktiviert wurde, direkt danach fuer den Login wiederverwenden.
    if not totp_service.consume_totp(db, user=user, code=payload.code):
        raise ProblemError(status_code=400, title="Invalid TOTP code")
    user.totp_enabled = True
    backup_codes = totp_service.issue_backup_codes(db, user=user)
    record(
        db,
        user_id=user.id,
        action=AuditAction.TOTP_ENABLED,
        entity_type=AuditEntityType.USER,
        entity_id=user.id,
        ip_address=client_ip(request),
    )
    db.commit()
    return TotpActivateResponse(backup_codes=backup_codes)


def _require_reauth(
    db: DbSession, *, user: User, payload: TotpReauthRequest, request: Request
) -> None:
    """Verlangt aktuelles Passwort und — bei aktivem 2FA — einen gültigen
    TOTP- oder Backup-Code. Schützt sicherheitskritische 2FA-Aktionen davor,
    allein mit einem entwendeten Session-Cookie ausgelöst zu werden."""
    _verify_current_password(db, user=user, password=payload.current_password, request=request)
    if not user.totp_enabled:
        return
    if not payload.code:
        raise ProblemError(status_code=400, title="TOTP code required")
    code = payload.code.strip()
    ok = totp_service.consume_totp(db, user=user, code=code)
    if not ok and not totp_service.consume_backup_code(db, user=user, code=code):
        _reject_reauth(
            db,
            user=user,
            action=AuditAction.TOTP_FAILED,
            title="Invalid TOTP / backup code",
            request=request,
        )


@router.post("/2fa/disable", response_model=MeResponse)
def totp_disable(
    payload: TotpDisableRequest,
    request: Request,
    db: DbDep,
    user: CurrentUser,
) -> MeResponse:
    _require_reauth(db, user=user, payload=payload, request=request)

    user.totp_enabled = False
    user.totp_secret = None
    user.last_totp_counter = None
    for bc in list(user.backup_codes):
        db.delete(bc)
    record(
        db,
        user_id=user.id,
        action=AuditAction.TOTP_DISABLED,
        entity_type=AuditEntityType.USER,
        entity_id=user.id,
        ip_address=client_ip(request),
    )
    db.commit()
    db.refresh(user)
    return MeResponse.model_validate(user)


@router.post("/2fa/backup-codes/regenerate", response_model=BackupCodesResponse)
def regenerate_backup_codes(
    payload: TotpReauthRequest,
    request: Request,
    db: DbDep,
    user: CurrentUser,
) -> BackupCodesResponse:
    if not user.totp_enabled:
        raise ProblemError(status_code=400, title="TOTP not enabled")
    _require_reauth(db, user=user, payload=payload, request=request)
    codes = totp_service.issue_backup_codes(db, user=user)
    record(
        db,
        user_id=user.id,
        action=AuditAction.BACKUP_CODES_REGENERATED,
        entity_type=AuditEntityType.USER,
        entity_id=user.id,
        ip_address=client_ip(request),
    )
    db.commit()
    return BackupCodesResponse(backup_codes=codes)
