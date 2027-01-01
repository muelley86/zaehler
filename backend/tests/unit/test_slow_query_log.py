"""Das Protokoll langsamer Abfragen darf keine Parameterwerte enthalten."""

from __future__ import annotations

import logging

import pytest
from sqlalchemy import text

import meters.db as meters_db


def test_langsame_abfrage_ohne_parameterwerte(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setattr(meters_db, "_SLOW_QUERY_THRESHOLD_S", 0.0)
    monkeypatch.setattr(logging.getLogger("meters"), "propagate", True)
    with (
        caplog.at_level(logging.WARNING, logger="meters.db.slow_query"),
        meters_db.engine.connect() as conn,
    ):
        conn.execute(text("SELECT :wert"), {"wert": "GEHEIMES-TOTP-SECRET"}).all()
    assert "SELECT" in caplog.text
    assert "GEHEIMES-TOTP-SECRET" not in caplog.text
