"""Zählertausch-Workflow.

``install_first_meter`` wird sowohl beim Anlegen einer Messstelle als auch
beim Tausch genutzt — es legt PhysicalMeter, Register und (optional)
Anfangs-Readings an. ``replace_meter`` orchestriert den Tausch atomar:
Endstände am alten Gerät, alte Register deaktivieren, neues Gerät mit
Anfangsständen anlegen — alles in einer Transaktion.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal, InvalidOperation
from typing import cast
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from meters.core.config import settings
from meters.core.obis import RegisterDef, registers_for
from meters.core.problem import ProblemError
from meters.core.timeutil import to_local
from meters.models import (
    AuditAction,
    AuditEntityType,
    MeasuringPoint,
    MeterType,
    PhysicalMeter,
    Reading,
    Register,
)
from meters.services.audit import record
from meters.services.reading_plausibility import (
    STATUS_PLAUSIBILITY_WARNING,
    check_value_in_series,
)

UNVERAENDERT = (
    object()
)  # Zaehlertausch ohne Angabe: neues Geraet uebernimmt den Wandlerfaktor des alten


def _local_combine(d: date, t: time) -> datetime:
    """Kombiniert Datum + Uhrzeit in der konfigurierten lokalen Zeitzone und
    gibt den UTC-Zeitpunkt zurueck. So zeigt ein aus einem reinen Datum
    erzeugter Zeitstempel (Erst-/Tausch-Erfassung) lokal die erwartete
    Wanduhrzeit (z. B. 00:00) statt UTC-Mitternacht + Offset.
    """
    return datetime.combine(d, t, ZoneInfo(settings.timezone)).astimezone(UTC)


def _coerce_readings(values: dict[str, Decimal | str]) -> dict[str, Decimal]:
    readings = _coerce_decimal_map(values)
    for key, value in readings.items():
        if value < 0:
            raise ProblemError(
                status_code=400,
                title="Ungültiger Zählerstand",
                detail=f"Der Stand für '{key}' darf nicht negativ sein.",
            )
    return readings


def _coerce_decimal_map(values: dict[str, Decimal | str]) -> dict[str, Decimal]:
    out: dict[str, Decimal] = {}
    for key, value in values.items():
        if isinstance(value, Decimal):
            out[key] = value
            continue
        try:
            out[key] = Decimal(str(value))
        except (InvalidOperation, ValueError) as exc:
            raise ProblemError(
                status_code=400,
                title="Ungültiger Zahlenwert",
                detail=f"Wert für '{key}' ist keine gültige Zahl: {value!r}",
            ) from exc
    return out


def install_first_meter(
    db: DbSession,
    *,
    measuring_point: MeasuringPoint,
    serial_number: str,
    installed_at: date,
    initial_values: dict[str, Decimal | str],
    user_id: int | None,
    ip_address: str | None,
    register_defs: list[RegisterDef] | None = None,
    transformer_factor: int | None = None,
) -> PhysicalMeter:
    """Legt den ersten PhysicalMeter einer MeasuringPoint an.

    ``register_defs`` ist nur für ``MeterType.HEATING`` Pflicht (User-
    konfigurierte Liste); für andere Typen werden OBIS-Defaults aus
    ``registers_for`` benutzt, sofern ``register_defs`` nicht gesetzt ist.
    """
    initial = _coerce_readings(initial_values)
    if register_defs is not None:
        defs = list(register_defs)
    else:
        defs = registers_for(
            measuring_point.type,
            is_bidirectional=measuring_point.is_bidirectional,
            has_dual_tariff=measuring_point.has_dual_tariff,
        )
    meter = PhysicalMeter(
        serial_number=serial_number,
        installed_at=installed_at,
        initial_values={k: format(v, "f") for k, v in initial.items()},
        transformer_factor=transformer_factor,
    )
    measuring_point.physical_meters.append(meter)
    db.flush()

    for d in defs:
        register = Register(
            physical_meter_id=meter.id,
            obis_code=d.obis_code,
            label=d.label,
            unit=d.unit,
            is_active=True,
            accepts_deliveries=d.accepts_deliveries,
        )
        db.add(register)
        db.flush()
        if d.obis_code in initial:
            db.add(
                Reading(
                    register_id=register.id,
                    value=initial[d.obis_code],
                    reading_at=_local_combine(installed_at, time(0, 0, 1)),
                    note="Anfangsstand",
                    created_by_user_id=user_id,
                )
            )
    record(
        db,
        user_id=user_id,
        action=AuditAction.CREATE,
        entity_type=AuditEntityType.PHYSICAL_METER,
        entity_id=meter.id,
        diff={
            "serial_number": serial_number,
            "initial_values": meter.initial_values,
            "transformer_factor": transformer_factor,
        },
        ip_address=ip_address,
    )
    return meter


def _final_reading_at(removed_at: date) -> datetime:
    return _local_combine(removed_at, time(23, 59, 0))


def _check_final_readings(
    db: DbSession, *, meter: PhysicalMeter, finals: dict[str, Decimal], removed_at: date
) -> None:
    """Warnt vor Endständen, die nicht zur Zeitreihe passen (bestätigbar wie beim Erfassen).

    Die Auffälligkeiten aller Register werden gesammelt, weil eine Bestätigung für alle gilt.
    """
    final_at = _final_reading_at(removed_at)
    # Monatswerte liegen auf 23:59:59: erst der Folgetag zählt als „nach dem Ausbau“.
    next_day = _local_combine(removed_at + timedelta(days=1), time(0))
    warnings: list[str] = []
    for register in meter.registers:
        if not register.is_active:
            continue
        prefix = f"{register.label} ({register.obis_code}): "
        later = db.scalar(
            select(Reading)
            .where(Reading.register_id == register.id, Reading.reading_at >= next_day)
            .order_by(Reading.reading_at.desc())
            .limit(1)
        )
        if later is not None:
            later_day = to_local(later.reading_at, settings.timezone).strftime("%d.%m.%Y")
            warnings.append(
                f"{prefix}Es gibt Erfassungen nach dem Ausbau (zuletzt am {later_day})."
            )
            continue
        try:
            check_value_in_series(
                db, register=register, reading_at=final_at, value=finals[register.obis_code]
            )
        except ProblemError as exc:
            warnings.append(f"{prefix}{exc.detail or exc.title}")
    if warnings:
        raise ProblemError(
            status_code=STATUS_PLAUSIBILITY_WARNING,
            title="Endstand passt nicht zu den Erfassungen",
            detail="\n".join(warnings),
            extra={
                "warning": "final_reading_implausible",
                "acknowledge_field": "acknowledge_warnings",
            },
        )


def _check_initial_readings(
    measuring_point: MeasuringPoint,
    inherited_defs: list[RegisterDef] | None,
    initial_readings: dict[str, Decimal | str],
) -> None:
    """Anfangsstaende nur fuer Register des neuen Zaehlers. Nach einem Wechsel auf
    Doppeltarif hat er andere als der alte; der Stand ginge sonst still verloren."""
    # Eine leere Liste (Heizung ohne aktives Register) ist eine Angabe, kein Fehlen.
    defs = (
        inherited_defs
        if inherited_defs is not None
        else registers_for(
            measuring_point.type,
            is_bidirectional=measuring_point.is_bidirectional,
            has_dual_tariff=measuring_point.has_dual_tariff,
        )
    )
    expected = {d.obis_code for d in defs}
    unknown = set(initial_readings) - expected
    if unknown:
        raise ProblemError(
            status_code=400,
            title="Anfangsstand passt nicht zum neuen Zähler",
            detail=(
                f"Der neue Zähler hat die Register {', '.join(sorted(expected))}, "
                f"angegeben ist ein Anfangsstand für {', '.join(sorted(unknown))}."
            ),
        )


def replace_meter(
    db: DbSession,
    *,
    measuring_point: MeasuringPoint,
    final_readings: dict[str, Decimal | str],
    removed_at: date,
    new_serial_number: str,
    installed_at: date,
    initial_readings: dict[str, Decimal | str],
    user_id: int | None,
    ip_address: str | None,
    new_transformer_factor: object = UNVERAENDERT,
    acknowledge_warnings: bool = False,
) -> PhysicalMeter:
    """``new_transformer_factor``: Faktor des neuen Geraets.

    Ohne Angabe (``UNVERAENDERT``) uebernimmt es den
    Faktor des alten Geraets, ``None`` entfernt ihn."""
    if installed_at < removed_at:
        raise ProblemError(
            status_code=400,
            title="Invalid replacement",
            detail="installed_at darf nicht vor removed_at liegen.",
        )

    active_meter = next(
        (m for m in measuring_point.physical_meters if m.removed_at is None),
        None,
    )
    if active_meter is None:
        raise ProblemError(
            status_code=409,
            title="No active meter",
            detail="Es ist kein aktiver Zähler installiert, der getauscht werden könnte.",
        )

    if removed_at < active_meter.installed_at:
        raise ProblemError(
            status_code=400,
            title="Invalid replacement",
            detail=(
                "Das Ausbaudatum darf nicht vor dem Einbau des alten Zählers "
                f"({active_meter.installed_at.strftime('%d.%m.%Y')}) liegen."
            ),
        )

    finals = _coerce_readings(final_readings)
    expected = {r.obis_code for r in active_meter.registers if r.is_active}
    missing = expected - set(finals)
    if missing:
        raise ProblemError(
            status_code=400,
            title="Missing final readings",
            detail=f"Endstände fehlen: {sorted(missing)}",
        )
    final_at = _final_reading_at(removed_at)
    taken = db.scalar(
        select(Register.obis_code)
        .join(Reading, Reading.register_id == Register.id)
        .where(Register.physical_meter_id == active_meter.id, Reading.reading_at == final_at)
        .limit(1)
    )
    if taken is not None:
        raise ProblemError(
            status_code=409,
            title="Reading already exists at this timestamp",
            detail=(
                f"Für {taken} ist am {removed_at.strftime('%d.%m.%Y')} um 23:59 Uhr bereits ein "
                "Stand erfasst. Dort wird der Endstand gespeichert — bitte den vorhandenen "
                "Eintrag löschen oder verschieben."
            ),
        )
    if not acknowledge_warnings:
        _check_final_readings(db, meter=active_meter, finals=finals, removed_at=removed_at)

    taken_over = [r for r in active_meter.registers if r.is_active]
    for register in active_meter.registers:
        if register.obis_code in finals and register.is_active:
            db.add(
                Reading(
                    register_id=register.id,
                    value=finals[register.obis_code],
                    reading_at=final_at,
                    note="Endstand vor Tausch",
                    created_by_user_id=user_id,
                )
            )
        register.is_active = False
    active_meter.removed_at = removed_at

    # Heating: die aktiven, User-konfigurierten Register wandern vom alten
    # Meter zum neuen mit (Strom/Wasser nehmen weiter die OBIS-Defaults).
    inherited_defs: list[RegisterDef] | None = None
    if measuring_point.type is MeterType.HEATING:
        inherited_defs = [
            RegisterDef(
                obis_code=r.obis_code,
                label=r.label,
                unit=r.unit,
                accepts_deliveries=r.accepts_deliveries,
            )
            for r in taken_over
        ]
    _check_initial_readings(measuring_point, inherited_defs, initial_readings)
    new_meter = install_first_meter(
        db,
        measuring_point=measuring_point,
        serial_number=new_serial_number,
        installed_at=installed_at,
        initial_values=initial_readings,
        user_id=user_id,
        ip_address=ip_address,
        register_defs=inherited_defs,
        transformer_factor=(
            active_meter.transformer_factor
            if new_transformer_factor is UNVERAENDERT
            else cast("int | None", new_transformer_factor)
        ),
    )
    max_values = {r.obis_code: r.max_value for r in taken_over}
    for register in new_meter.registers:
        register.max_value = max_values.get(register.obis_code, register.max_value)

    record(
        db,
        user_id=user_id,
        action=AuditAction.METER_REPLACED,
        entity_type=AuditEntityType.MEASURING_POINT,
        entity_id=measuring_point.id,
        diff={
            "old_meter_id": active_meter.id,
            "new_meter_id": new_meter.id,
            "removed_at": removed_at.isoformat(),
            "installed_at": installed_at.isoformat(),
        },
        ip_address=ip_address,
    )
    return new_meter
