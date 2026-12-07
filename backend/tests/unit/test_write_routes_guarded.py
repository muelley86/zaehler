"""Strukturtest: jede schreibende Route der App braucht eine Schreib-Berechtigung."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any

from fastapi.dependencies.models import Dependant

from meters.api.deps import require_admin, require_billing, require_recorder
from meters.main import app

WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
WRITE_GUARDS: set[Callable[..., object]] = {require_admin, require_billing, require_recorder}
# Auth-Routen (Login, eigenes Passwort, 2FA, Logout, Dashboard-Layout) bleiben fuer alle
# Rollen offen. Explizit gelistet: eine neue Auth-Schreibroute faellt durch, bis sie hier steht.
OPEN_AUTH_ROUTES: frozenset[str] = frozenset(
    {
        "POST /api/v1/auth/login",
        "POST /api/v1/auth/logout",
        "POST /api/v1/auth/change-password",
        "POST /api/v1/auth/2fa/verify",
        "POST /api/v1/auth/2fa/setup",
        "POST /api/v1/auth/2fa/activate",
        "POST /api/v1/auth/2fa/disable",
        "POST /api/v1/auth/2fa/backup-codes/regenerate",
        "PUT /api/v1/auth/me/dashboard-layout",
    }
)
# Routen mit eigener Zugriffslogik statt Rollen-Dependency; jeweils mit Begruendung.
EXEMPT_ROUTES: dict[str, str] = {}
# Untergrenze (Ist: 104 schreibende Routen, Puffer 5), damit eine leere oder halbe
# Route-Enumeration nie als "alles geschuetzt" durchgeht.
MIN_EXPECTED_WRITE_ROUTES = 99


def _calls(dependant: Dependant) -> Iterator[Callable[..., object] | None]:
    for dep in dependant.dependencies:
        yield dep.call
        yield from _calls(dep)


def _iter_routes(routes: list[Any]) -> Iterator[Any]:
    """Alle echten Routen mit voller Pfadangabe und Dependency-Baum.

    FastAPI >= 0.16x haengt ``include_router`` lazy ein (``_IncludedRouter``); erst
    ``effective_route_contexts()`` liefert Pfade inkl. Prefix und Router-Dependencies.
    """
    for route in routes:
        contexts = getattr(route, "effective_route_contexts", None)
        if contexts is not None:
            yield from contexts()
        else:
            yield route


def _write_routes() -> list[tuple[str, Dependant]]:
    found: list[tuple[str, Dependant]] = []
    for route in _iter_routes(list(app.routes)):
        dependant = getattr(route, "dependant", None)
        path = getattr(route, "path", "")
        methods: set[str] = set(getattr(route, "methods", None) or ())
        if dependant is None:
            continue
        for method in sorted(methods & WRITE_METHODS):
            found.append((f"{method} {path}", dependant))
    return found


def _unguarded(routes: list[tuple[str, Dependant]]) -> list[str]:
    return [
        label
        for label, dependant in routes
        if label not in OPEN_AUTH_ROUTES
        and label not in EXEMPT_ROUTES
        and not WRITE_GUARDS & set(_calls(dependant))
    ]


def test_route_enumeration_finds_the_real_write_routes() -> None:
    labels = {label for label, _ in _write_routes()}

    assert len(labels) >= MIN_EXPECTED_WRITE_ROUTES
    assert "POST /api/v1/readings" in labels
    assert "POST /api/v1/auth/change-password" in labels
    assert labels >= OPEN_AUTH_ROUTES
    assert "PUT /api/v1/users/{user_id}/measuring-points" in labels
    assert "POST /api/v1/billing-circles" in labels


def test_every_write_route_requires_a_write_permission() -> None:
    unguarded = _unguarded(_write_routes())

    assert not unguarded, "Schreibende Routen ohne Rollen-Dependency:\n" + "\n".join(unguarded)


def test_new_auth_write_route_is_not_exempt() -> None:
    auth_route = next(dep for label, dep in _write_routes() if label in OPEN_AUTH_ROUTES)

    assert _unguarded([("POST /api/v1/auth/neu", auth_route)]) == ["POST /api/v1/auth/neu"]


def test_guard_check_reports_a_current_user_only_write_route() -> None:
    """Beweis, dass der Pruefer anschlaegt: auth-Routen haengen nur an CurrentUser."""
    auth_routes = [
        (label, dep)
        for label, dep in _write_routes()
        if label == "POST /api/v1/auth/change-password"
    ]
    assert auth_routes

    disguised = [("POST /api/v1/ungeschuetzt", auth_routes[0][1])]

    assert _unguarded(disguised) == ["POST /api/v1/ungeschuetzt"]
