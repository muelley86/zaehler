from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

from meters.schemas.common import APIModel, DecimalStr, UtcDateTime
from meters.schemas.reading import past_naive_utc


class DeliveryCreate(BaseModel):
    delivery_at: datetime
    amount: Decimal = Field(gt=Decimal("0"))
    note: str | None = Field(default=None, max_length=500)

    @field_validator("delivery_at")
    @classmethod
    def _normalize_delivery_at(cls, value: datetime) -> datetime:
        return past_naive_utc(value, "delivery_at")


class DeliveryUpdate(BaseModel):
    delivery_at: datetime | None = None
    amount: Decimal | None = Field(default=None, gt=Decimal("0"))
    note: str | None = Field(default=None, max_length=500)

    @field_validator("delivery_at")
    @classmethod
    def _normalize_delivery_at(cls, value: datetime | None) -> datetime | None:
        return value if value is None else past_naive_utc(value, "delivery_at")


class DeliveryRead(APIModel):
    id: int
    register_id: int
    delivery_at: UtcDateTime
    amount: DecimalStr
    note: str | None
    created_at: UtcDateTime
    created_by_user_id: int | None
    created_by_username: str | None = None
