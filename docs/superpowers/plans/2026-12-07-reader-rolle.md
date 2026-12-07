# Rolle `reader` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine dritte Benutzerrolle `reader`, die alle Messstellen lesen, auswerten und als CSV exportieren, aber nichts schreiben kann.

**Architecture:** Neuer Enum-Wert `UserRole.READER`. Zwei zentrale Regeln ersetzen die verstreuten `role is ADMIN`-Prüfungen: `sees_all_measuring_points(user)` (Admin oder Reader) für die Lesesicht in `services/access.py`, und die Dependency `require_recorder` (Admin oder Recorder) an allen Schreib-Routen für Nicht-Admins. Das Frontend spiegelt das mit einem Helfer `canRecord(me)`.

**Tech Stack:** Python 3.13, FastAPI, SQLAlchemy 2.x, pytest + httpx; React 19, TypeScript strict, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-07-reader-rolle-design.md`

## Global Constraints

- Keine Alembic-Migration: `user.role` ist ein String ohne CHECK-Constraint (`native_enum=False, length=16`).
- Recorder-Verhalten bleibt unverändert: nur zugeordnete Messstellen, **404 statt 403** auf fremde. Bestehende Tests in `test_access_permissions.py` und `test_permissions.py` müssen ohne Änderung grün bleiben.
- Reader bekommt an Schreib-Routen **403** mit `detail="Diese Aktion erfordert die Berechtigung zum Erfassen."`.
- `dump.json`, `backup.zip` und alle übrigen Admin-Routen bleiben admin-only.
- `can_billing` wirkt unabhängig von der Rolle, auch für Reader. `can_assign_qr_tokens` wirkt für Reader nicht.
- Python: ruff + `mypy --strict`. TypeScript: kein `any`, kein `as` ohne Begründung.
- Werkzeuge direkt aufrufen (in dieser Shell sind `uv`/`pnpm` nicht auf dem PATH): Backend in `backend/` mit `.venv/bin/python -m pytest`, `.venv/bin/ruff check .`, `.venv/bin/mypy src`; Frontend in `frontend/` mit `node_modules/.bin/vitest run`, `node_modules/.bin/tsc --noEmit -p .`, `node_modules/.bin/eslint .`, `node_modules/.bin/prettier --check .`.
- `tests/integration/test_spa_fallback.py` schlägt ohne Frontend-Build fehl (6 Tests) — hat mit dieser Arbeit nichts zu tun.
- Nie `git add -A` (im Repo-Root können echte Daten in `Backups/` liegen, das Repo ist öffentlich) — immer die Dateien einzeln nennen.
- Commits: Conventional Commits. Vor Task 1: `git switch -c feature/reader-rolle`.
- Anzeigename der Rolle im Frontend: „Leser“.

## Review Focus

1. Reader mit übrig gebliebenen Zeilen in `UserMeasuringPointAccess` (Restore, Altbestand): sieht trotzdem alle Messstellen, nicht nur die zugeordneten. → Test in Task 1.
2. Reader, bei dem `can_assign_qr_tokens=True` noch aus der Recorder-Zeit gesetzt ist: `POST /qr-tokens/{token}/assign` antwortet 403. → Test in Task 2.
3. Reader mit `can_billing=True`: Abrechnungs-Routen funktionieren weiter (kein 403 durch die neue Schreibsperre). → Test in Task 2.
4. Reader öffnet einen QR-Kurzlink `/q/TOKEN` oder `/erfassen` direkt: landet auf dem Dashboard, kein Erfassungsformular und kein Fehlerbildschirm. → Test in Task 4.
5. Benutzer wurde von Recorder auf Reader umgestellt, während auf seinem Gerät noch Offline-Erfassungen warten: `/sync` bleibt erreichbar und der Sync-Eintrag in der Navigation sichtbar, damit er die abgelehnten Einträge sieht. → Test in Task 4.

---

### Task 1: Rolle und vollständige Lesesicht (Backend)

**Files:**
- Modify: `backend/src/meters/models/_enums.py` (`UserRole`)
- Modify: `backend/src/meters/models/user.py` (Modul-Docstring: drei Rollen)
- Modify: `backend/src/meters/services/access.py` (`accessible_mp_ids`, `assert_can_access_mp`, `assert_can_access_register`, `restrict_mp_query`, Modul-Docstring)
- Modify: `backend/src/meters/api/v1/readings.py:207`, `deliveries.py:95`, `exports.py:68`, `dashboard.py:287`, `reports.py:136`, `measuring_points.py:771`
- Modify: `backend/tests/conftest.py` (Fixtures)
- Test: `backend/tests/integration/test_reader_role.py` (neu)

**Interfaces:**
- Produces: `UserRole.READER = "reader"`; `meters.services.access.sees_all_measuring_points(user: User) -> bool`; Fixtures `reader_user(db) -> User` (username `reader`, Passwort `reader-pass-12345`, `role=UserRole.READER`) und `reader_client(reader_user) -> Iterator[TestClient]`, gebaut wie `recorder_user`/`recorder_client`.

- [ ] **Step 1: Fixtures `reader_user` und `reader_client` in `conftest.py` ergänzen** (schlägt beim Import fehl, bis `UserRole.READER` existiert — das ist das RED dieses Tasks).

- [ ] **Step 2: Failing Tests in `test_reader_role.py` schreiben.** Messstellen über den Helfer-Stil aus `test_access_permissions.py` anlegen (`_create_water_mp`, `_grant` dorthin kopieren oder importieren). Zwei Messstellen `A`, `B` per `admin_client`, je ein Reading per Admin.

```python
def test_reader_sees_all_mps_without_grants(admin_client, reader_client): ...
    # GET /api/v1/measuring-points -> 200, beide IDs enthalten

def test_reader_ignores_leftover_grants(db, admin_user, reader_user, admin_client, reader_client): ...
    # _grant(reader_user -> nur A); GET /measuring-points enthaelt trotzdem A und B

def test_reader_gets_mp_detail_state_and_consumption(admin_client, reader_client): ...
    # GET /measuring-points/{id}, /{id}/state, /{id}/consumption -> jeweils 200

def test_reader_lists_all_readings_and_deliveries(admin_client, reader_client): ...
    # GET /readings -> beide Readings; GET /deliveries -> 200

def test_reader_export_csv_contains_all_readings(admin_client, reader_client): ...
    # GET /export/readings.csv -> 200, Zeilenzahl == Admin-Export

def test_reader_report_is_not_partial(admin_client, reader_client): ...
    # GET /reports/aggregate (Parameter wie in test_reports_endpoint.py) -> body["partial"] is False
    # GET /reports/aggregate.csv -> 200

def test_reader_dashboard_is_not_partial(admin_client, reader_client): ...
    # GET /dashboard (Pfad wie in test_dashboard.py) -> partial is False

def test_reader_sees_virtual_measuring_points(admin_client, reader_client): ...
    # VMP aus A und B anlegen (wie test_virtual_measuring_points.py);
    # GET /virtual-measuring-points -> enthaelt sie

def test_reader_cannot_use_admin_exports(reader_client): ...
    # GET /export/dump.json -> 403; GET /export/backup.zip -> 403

def test_mp_users_lists_reader_as_role_access(admin_client, reader_user): ...
    # GET /measuring-points/{id}/users -> Eintrag fuer "reader" mit derselben
    # source wie ein Admin (nicht "grant")
```

- [ ] **Step 3: Tests laufen lassen**

Run (in `backend/`): `.venv/bin/python -m pytest tests/integration/test_reader_role.py -x`
Expected: FAIL (`AttributeError: READER`).

- [ ] **Step 4: Implementieren.**
  - `UserRole.READER = "reader"`.
  - `sees_all_measuring_points(user: User) -> bool` in `access.py`: wahr für `ADMIN` und `READER`. Die vier Funktionen dort nutzen sie statt `user.role is UserRole.ADMIN`.
  - Die sechs oben genannten Stellen in `api/v1/` auf `sees_all_measuring_points(user)` umstellen (`partial=not sees_all_measuring_points(user)`). In `measuring_points.py:771` aktive Reader zusätzlich zu den Admins in die Liste „Zugriff über die Rolle“ aufnehmen.
  - Nicht anfassen: `readings._can_edit`, `measuring_point_notes.py:104`, `qr_tokens.py:91`, `deps.py`, `users.py` — das sind Schreibrechte bzw. Verwaltung (Task 2 und 3).

- [ ] **Step 5: Tests grün, bestehende Rechte-Tests unverändert grün**

Run: `.venv/bin/python -m pytest tests/integration/test_reader_role.py tests/integration/test_access_permissions.py tests/integration/test_permissions.py`
Expected: PASS

- [ ] **Step 6: Lint**

Run: `.venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/mypy src`
Expected: sauber.

- [ ] **Step 7: Commit**

```bash
git add backend/src/meters/models/_enums.py backend/src/meters/models/user.py backend/src/meters/services/access.py backend/src/meters/api/v1/readings.py backend/src/meters/api/v1/deliveries.py backend/src/meters/api/v1/exports.py backend/src/meters/api/v1/dashboard.py backend/src/meters/api/v1/reports.py backend/src/meters/api/v1/measuring_points.py backend/tests/conftest.py backend/tests/integration/test_reader_role.py
git commit -m "feat: Rolle reader mit Lesesicht auf alle Messstellen"
```

---

### Task 2: Schreibsperre für Reader (Backend)

**Files:**
- Modify: `backend/src/meters/api/deps.py` (neue Dependency nach `require_admin`)
- Modify: `backend/src/meters/api/v1/readings.py` (`create_reading`, `update_reading`, `delete_reading`, `bulk_delete_readings`, `add_reading_photo`, `delete_reading_photo`)
- Modify: `backend/src/meters/api/v1/deliveries.py` (`create_delivery`)
- Modify: `backend/src/meters/api/v1/measuring_point_notes.py` (`create_note`, `delete_note`)
- Modify: `backend/src/meters/api/v1/qr_tokens.py` (`assign`, `_can_assign` Zeile 91)
- Test: `backend/tests/integration/test_reader_role.py`, `backend/tests/unit/test_write_routes_guarded.py` (neu)

**Interfaces:**
- Consumes: `UserRole.READER`, `reader_user`, `reader_client` aus Task 1.
- Produces: `meters.api.deps.require_recorder(user: CurrentUser) -> User` und `RecorderUser = Annotated[User, Depends(require_recorder)]`.

- [ ] **Step 1: Failing Tests schreiben.**

In `test_reader_role.py` (Messstelle, Register und ein Reading per Admin anlegen; Token per Admin erzeugen):

```python
FORBIDDEN_DETAIL = "Diese Aktion erfordert die Berechtigung zum Erfassen."

@pytest.mark.parametrize("method,path_template,kwargs", [
    ("post",   "/api/v1/readings", {"json": {...gueltiges Reading...}}),
    ("patch",  "/api/v1/readings/{reading_id}", {"json": {"value": "2"}}),
    ("delete", "/api/v1/readings/{reading_id}", {}),
    ("post",   "/api/v1/readings/bulk-delete", {"json": {"ids": ["{reading_id}"]}}),
    ("post",   "/api/v1/readings/{reading_id}/photos", {"files": {...}}),
    ("delete", "/api/v1/readings/{reading_id}/photos/1", {}),
    ("post",   "/api/v1/registers/{register_id}/deliveries", {"json": {...}}),
    ("post",   "/api/v1/measuring-points/{mp_id}/notes", {"json": {...}}),
    ("delete", "/api/v1/measuring-point-notes/1", {}),
    ("post",   "/api/v1/qr-tokens/{token}/assign", {"json": {...}}),
])
def test_reader_write_routes_return_403(...):
    # status_code == 403 und body["detail"] == FORBIDDEN_DETAIL
    # danach per admin_client pruefen: Reading-Anzahl unveraendert

def test_reader_with_qr_flag_still_cannot_assign(db, reader_user, admin_client, reader_client): ...
    # reader_user.can_assign_qr_tokens = True; assign -> 403

def test_reader_with_billing_flag_can_use_billing(db, reader_user, reader_client): ...
    # reader_user.can_billing = True; GET /api/v1/billing-circles -> 200

def test_reader_can_change_own_password(reader_client): ...
    # POST /auth/change-password -> 200 (Auth-Routen bleiben offen)

def test_recorder_write_still_works(...): ...
    # Recorder mit Zuordnung: POST /readings -> 201
```

In `tests/unit/test_write_routes_guarded.py` — strukturell, fängt künftige Routen ab:

```python
def test_every_write_route_requires_a_write_permission() -> None:
    # Fuer jede APIRoute in app.routes mit Pfad unter "/api/v1/", die nicht mit
    # "/api/v1/auth/" beginnt und eine Methode aus {POST, PUT, PATCH, DELETE} hat:
    # die Menge der `call`-Objekte im rekursiv abgelaufenen route.dependant.dependencies
    # muss mindestens eines von require_admin, require_billing, require_recorder enthalten.
    # Assertion-Message listet alle ungeschuetzten "METHODE pfad" auf.
```

- [ ] **Step 2: Tests laufen lassen**

Run: `.venv/bin/python -m pytest tests/integration/test_reader_role.py tests/unit/test_write_routes_guarded.py -x`
Expected: FAIL — Reader bekommt 2xx/404 statt 403; der Strukturtest nennt die zehn Routen.

- [ ] **Step 3: Implementieren.**
  - `require_recorder` in `deps.py`: `ProblemError(status_code=403, title="Forbidden", detail="Diese Aktion erfordert die Berechtigung zum Erfassen.")`, wenn `user.role is UserRole.READER`.
  - An den zehn Routen `user: CurrentUser` → `user: RecorderUser`.
  - `qr_tokens._can_assign`: für Reader immer `False`.
  - Scheitert der Strukturtest an weiteren Routen (z. B. solchen mit eigener Auth wie Login-freien Endpunkten), nicht den Test aufweichen, sondern jede einzeln prüfen und entweder schützen oder mit Begründung in einer benannten Ausnahmeliste im Test führen.

- [ ] **Step 4: Tests grün**

Run: `.venv/bin/python -m pytest tests/integration/test_reader_role.py tests/unit/test_write_routes_guarded.py tests/integration/test_readings.py tests/integration/test_qr_tokens.py tests/integration/test_measuring_point_notes.py tests/integration/test_billing_permissions.py`
Expected: PASS

- [ ] **Step 5: Lint** (`ruff check`, `ruff format --check`, `mypy src`) — sauber.

- [ ] **Step 6: Commit**

```bash
git add backend/src/meters/api/deps.py backend/src/meters/api/v1/readings.py backend/src/meters/api/v1/deliveries.py backend/src/meters/api/v1/measuring_point_notes.py backend/src/meters/api/v1/qr_tokens.py backend/tests/integration/test_reader_role.py backend/tests/unit/test_write_routes_guarded.py
git commit -m "feat: Schreib-Routen fuer reader sperren"
```

---

### Task 3: Benutzerverwaltung (Backend)

**Files:**
- Modify: `backend/src/meters/api/v1/users.py` (`update_user` ab Zeile ~95, `GET`/`PUT /users/{id}/measuring-points` ab Zeile ~285)
- Test: `backend/tests/integration/test_reader_role.py`

**Interfaces:**
- Consumes: `UserRole.READER`, `sees_all_measuring_points`, Fixtures aus Task 1.
- Produces: Audit-Diff der Rollen-Änderung enthält bei Wechsel auf `reader` zusätzlich `"access_revoked": [<mp_ids sortiert>]`, wenn Zuordnungen gelöscht wurden.

- [ ] **Step 1: Failing Tests schreiben**

```python
def test_admin_creates_reader(admin_client): ...
    # POST /users {"username": "buchhaltung", "role": "reader", ...} -> 201, role == "reader"

def test_last_admin_cannot_be_demoted_to_reader(admin_client, db): ...
    # Aufbau exakt wie der bestehende Test "letzter aktiver Admin wird nicht zu recorder
    # herabgestuft" in test_users_lifecycle.py, nur mit Zielrolle "reader";
    # erwartet denselben Statuscode und Titel wie dort

def test_role_change_to_reader_removes_grants(db, admin_user, recorder_user, admin_client): ...
    # _grant(recorder -> A, B); PATCH /users/{id} {"role": "reader"} -> 200
    # keine UserMeasuringPointAccess-Zeilen mehr fuer den User
    # juengster Audit-Eintrag: diff["role"] == {"from": "recorder", "to": "reader"},
    # diff["access_revoked"] == sorted([A, B])

def test_get_user_access_for_reader_returns_all(admin_client, reader_user): ...
    # GET /users/{id}/measuring-points -> alle MP-IDs

def test_put_user_access_rejects_reader_target(admin_client, reader_user): ...
    # PUT -> 422
```

- [ ] **Step 2: Tests laufen lassen** — Expected: FAIL in den letzten vier.

- [ ] **Step 3: Implementieren.**
  - Last-Admin-Schutz: Bedingung `payload.role is UserRole.RECORDER` → `payload.role is not UserRole.ADMIN`.
  - Bei Wechsel auf `READER`: alle `UserMeasuringPointAccess`-Zeilen des Users löschen, IDs in den Audit-Diff.
  - `GET`/`PUT …/measuring-points`: die beiden `user.role is UserRole.ADMIN`-Zweige auf `sees_all_measuring_points(user)`; Fehlertext des 422 nennt statt „Admin-Benutzer“ „Administratoren und Leser“.

- [ ] **Step 4: Tests grün**

Run: `.venv/bin/python -m pytest tests/integration/test_reader_role.py tests/integration/test_users_lifecycle.py tests/integration/test_access_permissions.py tests/integration/test_audit.py`
Expected: PASS

- [ ] **Step 5: Lint, dann Commit**

```bash
git add backend/src/meters/api/v1/users.py backend/tests/integration/test_reader_role.py
git commit -m "feat: reader in der Benutzerverwaltung (Last-Admin-Schutz, Zuordnungen)"
```

---

### Task 4: Frontend — Erfassen für Reader ausblenden

**Files:**
- Modify: `frontend/src/lib/types.ts:14` (`UserRole`)
- Create: `frontend/src/lib/permissions.ts`, `frontend/src/lib/permissions.test.ts`
- Modify: `frontend/src/components/AppShell.tsx` (Nav-Eintrag `/erfassen` Zeile 53 und Tab-Bar Zeile ~345)
- Modify: `frontend/src/App.tsx` (Routen `/erfassen`, `/q/:token`)
- Modify: `frontend/src/features/readings/ReadingsListPage.tsx` (`canEdit` Zeile ~1508, Zeile 1016)
- Modify: `frontend/src/features/measuring-point-notes/MeasuringPointNotes.tsx` (Anlegen-Formular, `canDelete` Zeile ~98)
- Modify: `frontend/src/features/scanner/TokenAssignSheet.tsx`, `frontend/src/features/_shell/GlobalSearchSheet.tsx` (nur falls dort ein Erfassen-Einstieg für Nicht-Admins angeboten wird)
- Test: `frontend/src/components/AppShell.test.tsx`, je eine bestehende Testdatei neben den geänderten Komponenten

**Interfaces:**
- Produces: `canRecord(me: Me | null): boolean` aus `lib/permissions.ts` — wahr für `admin` und `recorder`.

- [ ] **Step 1: `UserRole = 'admin' | 'recorder' | 'reader'`** in `types.ts`.

- [ ] **Step 2: Failing Tests schreiben.** Render-Helfer und Me-Mocks wie in den bestehenden Tests (`src/tests/render.tsx`).

```ts
// permissions.test.ts
canRecord(null) === false
canRecord({ ...me, role: 'admin' }) === true
canRecord({ ...me, role: 'recorder' }) === true
canRecord({ ...me, role: 'reader' }) === false

// AppShell.test.tsx
it('zeigt einem Leser keinen Erfassen-Eintrag', ...)        // kein Link auf /erfassen in Sidebar und Tab-Bar
it('zeigt einem Leser Erfassungen und Auswertungen', ...)   // Links auf /erfassungen und /auswertungen vorhanden
it('zeigt einem Leser den Sync-Eintrag bei offenen Erfassungen', ...) // pendingCount > 0 -> sidebar-sync sichtbar
it('zeigt einem Erfasser weiterhin Erfassen', ...)

// App-Routing (neben den bestehenden App-/Routing-Tests)
it('leitet einen Leser von /erfassen auf / um', ...)
it('leitet einen Leser von /q/ABC123 auf / um', ...)
it('laesst einen Leser /sync oeffnen', ...)

// ReadingsListPage-Test: Leser sieht bei eigenem wie fremdem Reading keine Bearbeiten-/Loeschen-Aktion
// und keine Mehrfachauswahl zum Loeschen.
// MeasuringPointNotes-Test: Leser sieht Notizen, aber kein Eingabefeld und keinen Loeschen-Knopf.
```

- [ ] **Step 3: Tests laufen lassen**

Run (in `frontend/`): `node_modules/.bin/vitest run src/lib/permissions.test.ts src/components/AppShell.test.tsx`
Expected: FAIL.

- [ ] **Step 4: Implementieren.**
  - `canRecord` in `lib/permissions.ts`.
  - `AppShell`: `/erfassen` in Sidebar und Tab-Bar nur bei `canRecord(me)`. Die Tab-Bar bekommt für Reader an dieser Stelle den Eintrag „Auswertungen“ (`/auswertungen`), damit sie nicht lückenhaft ist.
  - `App.tsx`: Guard `RecorderOnly` nach dem Muster von `AdminOnly` (`<Navigate to="/" replace />`) um `/erfassen` und `/q/:token`. `/sync` bleibt offen.
  - `ReadingsListPage.canEdit` und `itemEditable`: zuerst `if (!canRecord(me)) return false`.
  - `MeasuringPointNotes`: Anlegen-Formular nur bei `canRecord(me)`; `canDelete` zusätzlich `canRecord(me)`.
  - `TokenAssignSheet` / `GlobalSearchSheet`: Erfassen- bzw. Zuweisen-Aktion für Reader nicht anbieten.

- [ ] **Step 5: Tests und Lint grün**

Run: `node_modules/.bin/vitest run && node_modules/.bin/tsc --noEmit -p . && node_modules/.bin/eslint . && node_modules/.bin/prettier --check .`
Expected: PASS / sauber.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/lib/types.ts frontend/src/lib/permissions.ts frontend/src/lib/permissions.test.ts frontend/src/components/AppShell.tsx frontend/src/components/AppShell.test.tsx frontend/src/App.tsx frontend/src/features/readings frontend/src/features/measuring-point-notes frontend/src/features/scanner frontend/src/features/_shell
git commit -m "feat: Erfassen-Elemente fuer reader ausblenden"
```

(Vor dem `git add` der Verzeichnisse mit `git status` prüfen, dass dort nur die eigenen Änderungen liegen.)

---

### Task 5: Frontend — Benutzerverwaltung

**Files:**
- Modify: `frontend/src/features/admin/users/UsersAdminPage.tsx` (Filter Zeile ~32/60/97, Badge ~172, Zugriffs-Knopf 217/346, Anlegen-Formular ~428/483)
- Modify: `frontend/src/features/admin/users/UserEditSheet.tsx` (Rollen-Select Zeile ~150)
- Modify: `frontend/src/features/admin/measuring-points/MpAccessCard.tsx` (nur falls der Text „Administratoren“ für Rollen-Zugriff fest verdrahtet ist → „Administratoren und Leser“)
- Test: `UsersAdminPage.test.tsx`, `UserEditSheet.test.tsx`

**Interfaces:**
- Consumes: `UserRole` mit `'reader'` aus Task 4.

- [ ] **Step 1: Failing Tests schreiben**

```ts
// UsersAdminPage.test.tsx
it('zaehlt und filtert Leser ueber die Pill "Leser · n"', ...)
it('zeigt bei einem Leser keinen Zugriffs-Knopf', ...)
it('legt einen Benutzer mit Rolle reader an', ...)   // POST-Body role === 'reader'

// UserEditSheet.test.tsx
it('bietet reader als Rolle an und sendet sie', ...)  // PATCH-Body { role: 'reader' }
it('zeigt den QR-Schalter bei reader nicht', ...)
it('weist beim Wechsel von recorder auf reader darauf hin, dass Zuordnungen entfallen', ...)
```

- [ ] **Step 2: Tests laufen lassen** — Expected: FAIL.

- [ ] **Step 3: Implementieren.**
  - Filter-Typ und Zähler um `reader` erweitern, Pill „Leser · n“ nach „Erfasser“.
  - `<option value="reader">reader</option>` in beiden Selects (Reihenfolge: recorder, reader, admin).
  - Zugriffs-Knopf und QR-Schalter bleiben an `role === 'recorder'` gebunden.
  - Hinweistext im `UserEditSheet`, wenn gewählte Rolle `reader` und bisherige `recorder`: „Leser sehen alle Messstellen. Die bisherigen Messstellen-Zuordnungen werden entfernt.“

- [ ] **Step 4: Tests und Lint grün** (Befehle wie Task 4, Step 5).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/features/admin/users frontend/src/features/admin/measuring-points/MpAccessCard.tsx
git commit -m "feat: Rolle reader in der Benutzerverwaltung"
```

---

### Task 6: Doku und Gesamtlauf

**Files:**
- Modify: `docs/auth.md` (Abschnitt „Rollen“; Abschnitt „Per-Recorder MP-Zugriff“: Reader sieht alles ohne Tabelle, 403 an Schreib-Routen; `can_billing`-Hinweis gilt auch für Reader)
- Modify: `docs/api.md` (Rollen-Angaben der zehn Schreib-Routen, `PUT /users/{id}/measuring-points` lehnt auch Reader ab)
- Modify: `CLAUDE.md` (Architektur-Satz: „Rollen `admin`, `recorder` und `reader`“)

- [ ] **Step 1: Doku anpassen.** Rollen-Eintrag in `docs/auth.md`:

```
- reader: liest alle Messstellen, Zählerstände, Verbräuche und Auswertungen
  und exportiert sie als CSV (readings.csv, aggregate.csv). Schreibt nichts:
  Schreib-Routen antworten 403. Keine Messstellen-Zuordnung nötig oder möglich.
  Gedacht für die Buchhaltung.
```

- [ ] **Step 2: Gesamtlauf Backend**

Run (in `backend/`): `.venv/bin/python -m pytest && .venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/mypy src`
Expected: PASS (bis auf `test_spa_fallback.py` ohne Frontend-Build).

- [ ] **Step 3: Gesamtlauf Frontend**

Run (in `frontend/`): `node_modules/.bin/vitest run && node_modules/.bin/tsc --noEmit -p . && node_modules/.bin/eslint . && node_modules/.bin/prettier --check .`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add docs/auth.md docs/api.md CLAUDE.md docs/superpowers/specs/2026-12-07-reader-rolle-design.md docs/superpowers/plans/2026-12-07-reader-rolle.md
git commit -m "docs: Rolle reader beschreiben"
```
