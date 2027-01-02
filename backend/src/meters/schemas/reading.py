from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from pydantic import BaseModel, Field, field_validator

from meters.core.config import settings
from meters.core.timeutil import shift_local_midnight, to_naive_utc
from meters.schemas.common import (
    EARLIEST_DATE,
    LATEST_DATE,
    APIModel,
    DecimalStr,
    MeterValue,
    UtcDateTime,
)

# Toleranz für Client-Server-Clock-Skew — Smartphones im Feld können
# leicht falsch laufen; 5 Min Puffer verhindert sinnlose 422er bei
# legitimer Erfassung "jetzt".
_FUTURE_TOLERANCE = timedelta(minutes=5)


def _assert_plausible_year(value: datetime, field: str) -> None:
    """Vor jeder Umrechnung: am Rand des Kalenders laeuft sie sonst ueber."""
    if not EARLIEST_DATE.year <= value.year <= LATEST_DATE.year:
        raise ValueError(f"{field} hat kein plausibles Jahr: {value.year}.")


def past_naive_utc(value: datetime, field: str) -> datetime:
    """Zeitpunkt als naives UTC (wie in der DB); lehnt Zeitpunkte in der Zukunft ab."""
    _assert_plausible_year(value, field)
    utc = to_naive_utc(value)
    if utc > to_naive_utc(datetime.now(UTC)) + _FUTURE_TOLERANCE:
        raise ValueError(f"{field} darf nicht in der Zukunft liegen.")
    return utc


def _normalize_reading_at(value: datetime | None) -> datetime | None:
    """Periodengrenzen-Normalisierung + Zukunfts-Check. Eine Erfassung exakt um
    lokale Mitternacht gehoert fachlich ans Ende des Vortags und wird auf
    ``Vortag 23:59:59`` (lokal) verschoben — damit der Verbrauch vollstaendig
    der vorhergehenden Periode zugeordnet wird."""
    if value is None:
        return value
    _assert_plausible_year(value, "reading_at")
    shifted = shift_local_midnight(value, settings.timezone)
    return past_naive_utc(shifted, "reading_at")


class ReadingCreate(BaseModel):
    register_id: int
    value: MeterValue
    reading_at: datetime
    note: str | None = Field(default=None, max_length=500)
    acknowledge_warnings: bool = Field(
        default=False,
        description=(
            "Wenn true, wird ein vorhandener Plausibilitätsverstoß "
            "(Wert kleiner als Vorgänger / größer als Nachfolger) akzeptiert. "
            "Der Frontend-Confirm-Dialog setzt das Flag bei der zweiten Übermittlung."
        ),
    )

    @field_validator("reading_at")
    @classmethod
    def _normalize_and_check(cls, value: datetime) -> datetime:
        result = _normalize_reading_at(value)
        assert result is not None
        return result


class ReadingUpdate(BaseModel):
    value: MeterValue | None = None
    reading_at: datetime | None = None
    note: str | None = Field(default=None, max_length=500)
    acknowledge_warnings: bool = False

    @field_validator("reading_at")
    @classmethod
    def _normalize_and_check(cls, value: datetime | None) -> datetime | None:
        return _normalize_reading_at(value)


class ReadingPhotoRead(APIModel):
    id: int
    photo_lat: float | None = None
    photo_lon: float | None = None


class ReadingRead(APIModel):
    id: int
    register_id: int
    value: DecimalStr
    reading_at: UtcDateTime
    note: str | None
    created_at: UtcDateTime
    created_by_user_id: int | None
    created_by_username: str | None = None
    has_photo: bool = False
    photos: list[ReadingPhotoRead] = Field(default_factory=list)


class ConsumptionPoint(APIModel):
    period_start: date
    period_end: date
    register_id: int
    obis_code: str
    consumption: DecimalStr
    unit: str
