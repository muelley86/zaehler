from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from meters.db import SessionLocal
from meters.models import AuditAction, AuditEntityType, AuditLog


def _last_log(action: AuditAction) -> AuditLog | None:
    with SessionLocal() as db:
        return (
            db.query(AuditLog)
            .filter(
                AuditLog.action == action,
                AuditLog.entity_type == AuditEntityType.OWNER,
            )
            .order_by(AuditLog.id.desc())
            .first()
        )


def test_create_and_list_owners(admin_client: TestClient) -> None:
    resp = admin_client.post(
        "/api/v1/owners",
        json={
            "name": "Max Mustermann",
            "address_street": "Hauptstr. 1",
            "address_postcode": "12345",
            "address_city": "Beispielstadt",
            "email": "max@example.com",
            "phone": "+49 123 4567",
            "vat_id": "DE123456789",
            "tax_id": "1234567",
            "note": "VIP-Mieter",
        },
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["name"] == "Max Mustermann"
    assert body["vat_id"] == "DE123456789"
    listing = admin_client.get("/api/v1/owners").json()
    assert any(o["name"] == "Max Mustermann" for o in listing)


def test_create_owner_audited(admin_client: TestClient) -> None:
    admin_client.post("/api/v1/owners", json={"name": "Audit-Eigentuemer"})
    log = _last_log(AuditAction.CREATE)
    assert log is not None
    assert log.entity_type == AuditEntityType.OWNER


def test_update_owner_diff(admin_client: TestClient) -> None:
    created = admin_client.post("/api/v1/owners", json={"name": "Eigt-Edit"}).json()
    admin_client.patch(
        f"/api/v1/owners/{created['id']}",
        json={"email": "neu@example.com"},
    )
    log = _last_log(AuditAction.UPDATE)
    assert log is not None
    diff: dict[str, Any] = log.diff or {}
    assert diff["email"]["from"] is None
    assert diff["email"]["to"] == "neu@example.com"


def test_reject_duplicate_owner_name(admin_client: TestClient) -> None:
    admin_client.post("/api/v1/owners", json={"name": "Lager"})
    dup = admin_client.post("/api/v1/owners", json={"name": "Lager"})
    assert dup.status_code == 409


def test_owner_admin_only(admin_client: TestClient, recorder_client: TestClient) -> None:
    # Anlegen (Vorbedingung): existierender Eigentuemer fuer den Detail-Read.
    owner_id = admin_client.post("/api/v1/owners", json={"name": "Muster GmbH"}).json()["id"]
    # Lesen von Liste + Detaildatensatz ist admin-only — Eigentuemer-Stammdaten
    # enthalten PII (Adresse, USt-/Steuer-ID; N-1). Das zugriffsgefilterte
    # ``/{id}/measuring-points`` (nur MP-Daten, keine PII) bleibt bewusst offen
    # (siehe test_master_data_measuring_points).
    assert recorder_client.get("/api/v1/owners").status_code == 403
    assert recorder_client.get(f"/api/v1/owners/{owner_id}").status_code == 403
    # Schreiben bleibt admin-only.
    assert recorder_client.post("/api/v1/owners", json={"name": "Verboten"}).status_code == 403


# ---------------------------------------------------------------------------
# Input-Validierung (PLZ, VAT-ID, Email)
# ---------------------------------------------------------------------------


def test_postcode_must_be_five_digits(admin_client: TestClient) -> None:
    valid = admin_client.post(
        "/api/v1/owners", json={"name": "Eigt-PLZ-OK", "address_postcode": "12345"}
    )
    assert valid.status_code == 201

    invalid = admin_client.post(
        "/api/v1/owners", json={"name": "Eigt-PLZ-BAD", "address_postcode": "abc"}
    )
    assert invalid.status_code == 422

    too_long = admin_client.post(
        "/api/v1/owners", json={"name": "Eigt-PLZ-LONG", "address_postcode": "123456"}
    )
    assert too_long.status_code == 422


def test_vat_id_normalised_uppercase(admin_client: TestClient) -> None:
    resp = admin_client.post("/api/v1/owners", json={"name": "Eigt-VAT", "vat_id": "de123456789"})
    assert resp.status_code == 201
    assert resp.json()["vat_id"] == "DE123456789"


def test_vat_id_invalid_pattern(admin_client: TestClient) -> None:
    resp = admin_client.post("/api/v1/owners", json={"name": "Eigt-VAT-BAD", "vat_id": "abc"})
    assert resp.status_code == 422


def test_email_invalid(admin_client: TestClient) -> None:
    resp = admin_client.post("/api/v1/owners", json={"name": "Eigt-Email-BAD", "email": "kein-at"})
    assert resp.status_code == 422

    ok = admin_client.post(
        "/api/v1/owners", json={"name": "Eigt-Email-OK", "email": "max@example.com"}
    )
    assert ok.status_code == 201


_OPTIONAL_FIELDS = {
    "address_street": "Weg 1",
    "address_postcode": "12345",
    "address_city": "Ort",
    "email": "a@example.org",
    "phone": "0123",
    "vat_id": "DE123456789",
    "tax_id": "12/345",
    "note": "Notiz",
}


def test_patch_null_clears_optional_fields(admin_client: TestClient) -> None:
    created = admin_client.post(
        "/api/v1/owners", json={"name": "Muster", **_OPTIONAL_FIELDS}
    ).json()

    resp = admin_client.patch(
        f"/api/v1/owners/{created['id']}", json=dict.fromkeys(_OPTIONAL_FIELDS)
    )

    assert resp.status_code == 200, resp.text
    assert {f: resp.json()[f] for f in _OPTIONAL_FIELDS} == dict.fromkeys(_OPTIONAL_FIELDS)
    log = _last_log(AuditAction.UPDATE)
    assert log is not None
    assert (log.diff or {})["email"] == {"from": "a@example.org", "to": None}


def test_patch_keeps_omitted_and_required_fields(admin_client: TestClient) -> None:
    created = admin_client.post(
        "/api/v1/owners", json={"name": "Muster", **_OPTIONAL_FIELDS}
    ).json()

    resp = admin_client.patch(
        f"/api/v1/owners/{created['id']}", json={"name": None, "internal_allocation": None}
    )

    assert resp.status_code == 200, resp.text
    assert resp.json() == created
