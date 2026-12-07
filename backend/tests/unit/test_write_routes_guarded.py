"""Strukturtest: jede schreibende Route unter /api/v1 braucht eine Schreib-Berechtigung."""

from __future__ import annotations

from collections.abc import Callable, Iterator

from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute

from meters.api.deps import require_admin, require_billing, require_recorder
from meters.main import app

WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
WRITE_GUARDS: set[Callable[..., object]] = {require_admin, require_billing, require_recorder}
# Auth-Routen (eigenes Passwort, 2FA, Logout, Dashboard-Layout) bleiben fuer alle Rollen offen.
OPEN_PREFIX = "/api/v1/auth/"
# Routen mit eigener Zugriffslogik statt Rollen-Dependency; jeweils mit Begruendung.
EXEMPT_ROUTES: dict[str, str] = {}


def _calls(dependant: Dependant) -> Iterator[Callable[..., object] | None]:
    for dep in dependant.dependencies:
        yield dep.call
        yield from _calls(dep)


def _unguarded_routes() -> list[str]:
    found: list[str] = []
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        if not route.path.startswith("/api/v1/") or route.path.startswith(OPEN_PREFIX):
            continue
        for method in sorted(route.methods & WRITE_METHODS):
            label = f"{method} {route.path}"
            if label in EXEMPT_ROUTES:
                continue
            if not WRITE_GUARDS & set(_calls(route.dependant)):
                found.append(label)
    return found


def test_every_write_route_requires_a_write_permission() -> None:
    unguarded = _unguarded_routes()

    assert not unguarded, "Schreibende Routen ohne Rollen-Dependency:\n" + "\n".join(unguarded)
