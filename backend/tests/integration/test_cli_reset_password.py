"""CLI ``reset-password``: bestehende Anmeldungen werden widerrufen."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from meters.cli import main


def test_reset_password_beendet_bestehende_sitzungen(
    admin_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Die Test-DB entsteht ohne Alembic; die Schema-Pruefung ist hier nicht das Thema.
    monkeypatch.setattr("meters.cli._ensure_schema_initialized", lambda: None)
    assert admin_client.get("/api/v1/auth/me").status_code == 200
    code = main(["reset-password", "--username", "admin", "--password", "neues-passwort-123"])
    assert code == 0
    assert admin_client.get("/api/v1/auth/me").status_code == 401
    login = admin_client.post(
        "/api/v1/auth/login", json={"username": "admin", "password": "neues-passwort-123"}
    )
    assert login.status_code == 200, login.text
