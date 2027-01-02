"""Plausibilitätsprüfung von Zählerständen gegen ihre Nachbarn in der Zeitreihe.

Genutzt beim Erfassen/Ändern von Readings und für die Endstände beim Zählertausch.
"""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from meters.core.config import settings
from meters.core.problem import ProblemError
from meters.core.timeutil import to_local
from meters.models import Reading, Register
from meters.schemas.common import to_utc_iso

# Plausibilitätswarnung: 400 mit ``extra.acknowledge_field``. Pragmatischer
# Pattern, in dem das Frontend die Warnung dem User zeigt und mit
# ``acknowledge_warnings=True`` erneut postet. 422 wäre semantisch
# ebenso, aber 400 ist hier konsistent mit der Frontend-Logik.
STATUS_PLAUSIBILITY_WARNING = 400


def _local_text(value: datetime) -> str:
    return to_local(value, settings.timezone).strftime("%d.%m.%Y %H:%M")


def check_value_in_series(
    db: Session,
    *,
    register: Register,
    reading_at: datetime,
    value: Decimal,
    exclude_id: int | None = None,
    acknowledge_warnings: bool = False,
) -> None:
    """Plausibilitätsprüfung für kumulative Register.

    CLAUDE.md verlangt eine Warnung, keinen harten Block. Im ersten POST/PATCH
    ohne ``acknowledge_warnings`` wirft die Funktion 400 mit ``previous``/``next``
    in ``extra`` — das Frontend zeigt darauf einen Confirm-Dialog und sendet
    die zweite Anfrage mit ``acknowledge_warnings=True``, wodurch der Block
    übersprungen wird. Tank-Register (accepts_deliveries) sind grundsätzlich
    ausgenommen.
    """
    if register.accepts_deliveries:
        return
    if acknowledge_warnings:
        return

    before_stmt = (
        select(Reading)
        .where(Reading.register_id == register.id)
        .where(Reading.reading_at < reading_at)
        .order_by(Reading.reading_at.desc())
        .limit(1)
    )
    after_stmt = (
        select(Reading)
        .where(Reading.register_id == register.id)
        .where(Reading.reading_at > reading_at)
        .order_by(Reading.reading_at.asc())
        .limit(1)
    )
    if exclude_id is not None:
        before_stmt = before_stmt.where(Reading.id != exclude_id)
        after_stmt = after_stmt.where(Reading.id != exclude_id)

    before = db.scalar(before_stmt)
    after = db.scalar(after_stmt)

    if before is not None and value < before.value:
        before_str = _local_text(before.reading_at)
        raise ProblemError(
            status_code=STATUS_PLAUSIBILITY_WARNING,
            title="Wert kleiner als vorheriger Stand",
            detail=(
                f"Vorheriger Stand am {before_str}: "
                f"{format(before.value, 'f')}. Bei Strom-, Gas-, Wasserzählern und "
                "Betriebsstunden darf der Wert normalerweise nicht zurückgehen. "
                "Wenn das beabsichtigt ist (Rollover, Korrektur), bestätige die Warnung."
            ),
            extra={
                "warning": "value_below_previous",
                "acknowledge_field": "acknowledge_warnings",
                "previous": {
                    "id": before.id,
                    "reading_at": to_utc_iso(before.reading_at),
                    "value": format(before.value, "f"),
                },
            },
        )
    if after is not None and value > after.value:
        after_str = _local_text(after.reading_at)
        raise ProblemError(
            status_code=STATUS_PLAUSIBILITY_WARNING,
            title="Wert größer als nachfolgender Stand",
            detail=(
                f"Nachfolgender Stand am {after_str}: {format(after.value, 'f')}. "
                "Der nachgetragene Wert würde die Zeitreihe brechen. "
                "Wenn das beabsichtigt ist, bestätige die Warnung."
            ),
            extra={
                "warning": "value_above_next",
                "acknowledge_field": "acknowledge_warnings",
                "next": {
                    "id": after.id,
                    "reading_at": to_utc_iso(after.reading_at),
                    "value": format(after.value, "f"),
                },
            },
        )
