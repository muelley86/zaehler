"""Änderungsprotokoll: ältere Einträge sind über ``before_id`` erreichbar."""

from __future__ import annotations

from fastapi.testclient import TestClient

B = "/api/v1/audit-log"


def test_blaettern_liefert_jeden_eintrag_genau_einmal(admin_client: TestClient) -> None:
    for index in range(5):
        resp = admin_client.post("/api/v1/owners", json={"name": f"Eigentümer {index}"})
        assert resp.status_code == 201, resp.text
    everything = [e["id"] for e in admin_client.get(B).json()]
    assert len(everything) >= 5

    collected: list[int] = []
    params: dict[str, int] = {"limit": 2}
    for _ in range(len(everything)):
        page = admin_client.get(B, params=params).json()
        if not page:
            break
        collected += [e["id"] for e in page]
        params = {"limit": 2, "before_id": page[-1]["id"]}

    assert collected == everything
    assert collected == sorted(collected, reverse=True)
