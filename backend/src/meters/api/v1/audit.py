"""Audit-Log (admin-only).

Read-only-Endpoint zum Anzeigen aller protokollierten Änderungen. Einträge
werden von den anderen Routen über ``services.audit.record`` geschrieben —
hier nur Auflistung.
"""

from __future__ import annotations

from fastapi import APIRouter, Query
from sqlalchemy import select

from meters.api.deps import AdminUser, DbDep
from meters.models import AuditLog
from meters.schemas import AuditLogRead

router = APIRouter(prefix="/audit-log", tags=["audit"])

# Größte Ganzzahl in SQLite; darüber scheitert die Abfrage statt leer zu bleiben.
MAX_SQLITE_INTEGER = 2**63 - 1


@router.get("", response_model=list[AuditLogRead])
def list_audit_log(
    db: DbDep,
    _admin: AdminUser,
    limit: int = Query(200, ge=1, le=1000),
    before_id: int | None = Query(None, ge=1, le=MAX_SQLITE_INTEGER),
) -> list[AuditLogRead]:
    """Neueste zuerst; ``before_id`` (letzte ID der vorigen Seite) liefert ältere."""
    query = select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)
    if before_id is not None:
        query = query.where(AuditLog.id < before_id)
    return [AuditLogRead.model_validate(r) for r in db.scalars(query)]
