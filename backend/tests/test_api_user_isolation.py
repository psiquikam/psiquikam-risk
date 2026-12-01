from __future__ import annotations

import uuid
from decimal import Decimal
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app import create_app
from app.config import Settings
from app.models import AuthSession, ConsentEvent, RiskCalculation, User
from app.security import create_access_token


PROTECTED_TABLES = (
    "consent_events",
    "user_profiles",
    "health_conditions",
    "cardiovascular_events",
    "observations",
    "audit_events",
    "risk_calculations",
)


@pytest.fixture()
def two_authenticated_users():
    settings = Settings.from_env()
    app = create_app(settings)
    app.config["TESTING"] = True

    engine = app.extensions["db_engine"]
    now = datetime.now(timezone.utc)

    user_a = User(
        email=f"api-isolation-a-{uuid.uuid4()}@example.test",
        password_hash="synthetic-test-hash-a",
        status="active",
        email_verified_at=now,
    )
    user_b = User(
        email=f"api-isolation-b-{uuid.uuid4()}@example.test",
        password_hash="synthetic-test-hash-b",
        status="active",
        email_verified_at=now,
    )

    try:
        with Session(engine, expire_on_commit=False) as db:
            db.add_all([user_a, user_b])
            db.flush()

            session_a = AuthSession(
                user_id=user_a.id,
                refresh_token_hash=uuid.uuid4().hex * 2,
                csrf_token_hash=uuid.uuid4().hex * 2,
                expires_at=now + timedelta(hours=1),
            )
            session_b = AuthSession(
                user_id=user_b.id,
                refresh_token_hash=uuid.uuid4().hex * 2,
                csrf_token_hash=uuid.uuid4().hex * 2,
                expires_at=now + timedelta(hours=1),
            )
            db.add_all([session_a, session_b])
            db.commit()

            consent_ids = {}
            for user in (user_a, user_b):
                db.execute(
                    text("SELECT set_config('app.user_id', :user_id, true)"),
                    {"user_id": str(user.id)},
                )
                consent = ConsentEvent(
                    user_id=user.id,
                    scope="health",
                    action="granted",
                    notice_version="TEST-SYNTHETIC-1",
                    purposes=["personal_health_record"],
                    explicit=True,
                    notice_sha256="a" * 64,
                )
                db.add(consent)
                db.flush()
                consent_ids[str(user.id)] = consent.id
                db.commit()

        token_a = create_access_token(
            user_a.id,
            session_a.id,
            settings.jwt_secret_key,
            settings.access_token_minutes,
        )
        token_b = create_access_token(
            user_b.id,
            session_b.id,
            settings.jwt_secret_key,
            settings.access_token_minutes,
        )

        yield {
            "app": app,
            "client_a": app.test_client(),
            "client_b": app.test_client(),
            "user_a_id": user_a.id,
            "user_b_id": user_b.id,
            "email_a": user_a.email,
            "email_b": user_b.email,
            "token_a": token_a,
            "token_b": token_b,
            "consent_ids": consent_ids,
        }

    finally:
        try:
            # Limpiar exclusivamente los registros de los dos usuarios sintéticos.
            for user in (user_a, user_b):
                with engine.begin() as connection:
                    connection.execute(
                        text("SELECT set_config('app.user_id', :user_id, true)"),
                        {"user_id": str(user.id)},
                    )
                    for table in PROTECTED_TABLES:
                        connection.execute(
                            text(f"DELETE FROM {table} WHERE user_id = :user_id"),
                            {"user_id": str(user.id)},
                        )

            with engine.begin() as connection:
                connection.execute(
                    text("DELETE FROM auth_sessions WHERE user_id IN (:a, :b)"),
                    {"a": str(user_a.id), "b": str(user_b.id)},
                )
                connection.execute(
                    text("DELETE FROM email_action_tokens WHERE user_id IN (:a, :b)"),
                    {"a": str(user_a.id), "b": str(user_b.id)},
                )
                connection.execute(
                    text("DELETE FROM users WHERE id IN (:a, :b)"),
                    {"a": str(user_a.id), "b": str(user_b.id)},
                )
        finally:
            engine.dispose()


def _headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_users_can_only_read_their_own_health_records(two_authenticated_users):
    ctx = two_authenticated_users
    client_a = ctx["client_a"]
    client_b = ctx["client_b"]
    headers_a = _headers(ctx["token_a"])
    headers_b = _headers(ctx["token_b"])
    user_a_id = str(ctx["user_a_id"])

    # A registra su propio perfil, antecedente, condición y observación.
    profile_response = client_a.put(
        "/api/v1/me/profile",
        headers=headers_a,
        json={"country_code": "CO", "smoking_status": "never"},
    )
    assert profile_response.status_code == 200

    event_response = client_a.post(
        "/api/v1/me/events",
        headers=headers_a,
        json={"event_type": "other", "source": "self_reported"},
    )
    assert event_response.status_code == 201

    condition_response = client_a.post(
        "/api/v1/me/conditions",
        headers=headers_a,
        json={
            "code": "hypertension",
            "display_name": "Hipertensión sintética",
            "source": "self_reported",
        },
    )
    assert condition_response.status_code == 201

    observation_response = client_a.post(
        "/api/v1/me/observations",
        headers=headers_a,
        json={
            "code": "systolic_blood_pressure",
            "value": 128,
            "unit": "mmHg",
            "observed_at": datetime.now(timezone.utc).isoformat(),
            "source": "manual",
        },
    )
    assert observation_response.status_code == 201

    observation_id = observation_response.get_json()["id"]

    # A puede recuperar sus propios recursos.
    assert client_a.get(
        "/api/v1/me/profile", headers=headers_a
    ).get_json()["exists"] is True

    assert len(client_a.get(
        "/api/v1/me/events", headers=headers_a
    ).get_json()["items"]) == 1

    assert len(client_a.get(
        "/api/v1/me/conditions", headers=headers_a
    ).get_json()["items"]) == 1

    assert len(client_a.get(
        "/api/v1/me/observations", headers=headers_a
    ).get_json()["items"]) == 1

    # B no debe ver los recursos de A.
    profile_b = client_b.get("/api/v1/me/profile", headers=headers_b)
    assert profile_b.status_code == 200
    assert profile_b.get_json()["exists"] is False

    assert client_b.get(
        "/api/v1/me/events", headers=headers_b
    ).get_json()["items"] == []

    assert client_b.get(
        "/api/v1/me/conditions", headers=headers_b
    ).get_json()["items"] == []

    assert client_b.get(
        "/api/v1/me/observations", headers=headers_b
    ).get_json()["items"] == []

    # Ni siquiera un parámetro user_id en la URL debe cambiar el propietario.
    query_response = client_b.get(
        f"/api/v1/me/observations?user_id={user_a_id}",
        headers=headers_b,
    )
    assert query_response.status_code == 200
    assert query_response.get_json()["items"] == []

    # Los consentimientos también deben estar aislados.
    consents_a = client_a.get(
        "/api/v1/me/consents", headers=headers_a
    ).get_json()["items"]
    consents_b = client_b.get(
        "/api/v1/me/consents", headers=headers_b
    ).get_json()["items"]

    user_b_id = str(ctx["user_b_id"])
    consent_a_id = str(ctx["consent_ids"][user_a_id])
    consent_b_id = str(ctx["consent_ids"][user_b_id])

    consent_a_ids = {item["id"] for item in consents_a}
    consent_b_ids = {item["id"] for item in consents_b}

    assert consent_a_id in consent_a_ids
    assert consent_a_id not in consent_b_ids
    assert consent_b_id in consent_b_ids
    assert consent_b_id not in consent_a_ids

    # B conoce el UUID de la observación de A, pero no puede archivarla.
    denied = client_b.delete(
        f"/api/v1/me/observations/{observation_id}",
        headers=headers_b,
    )
    assert denied.status_code == 404
    assert denied.get_json()["error"]["code"] == "observation_not_found"

    # La observación de A continúa intacta.
    own_observations = client_a.get(
        "/api/v1/me/observations", headers=headers_a
    ).get_json()["items"]
    assert len(own_observations) == 1
    assert own_observations[0]["id"] == observation_id


def test_api_never_accepts_client_supplied_health_record_ownership(two_authenticated_users):
    ctx = two_authenticated_users
    client_a = ctx["client_a"]
    client_b = ctx["client_b"]
    headers_a = _headers(ctx["token_a"])
    headers_b = _headers(ctx["token_b"])
    user_a_id = str(ctx["user_a_id"])

    # A crea un perfil y una observación que B intentará afectar.
    profile = client_a.put(
        "/api/v1/me/profile",
        headers=headers_a,
        json={"country_code": "CO", "smoking_status": "former"},
    )
    assert profile.status_code == 200

    observation = client_a.post(
        "/api/v1/me/observations",
        headers=headers_a,
        json={
            "code": "body_weight",
            "value": 70,
            "unit": "kg",
            "observed_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    assert observation.status_code == 201
    observation_id = observation.get_json()["id"]

    # El endpoint de perfil rechaza un propietario suministrado por el cliente.
    spoofed_profile = client_b.put(
        "/api/v1/me/profile",
        headers=headers_b,
        json={
            "user_id": user_a_id,
            "country_code": "US",
            "smoking_status": "current",
        },
    )
    assert spoofed_profile.status_code == 400
    assert spoofed_profile.get_json()["error"]["code"] == "invalid_profile"

    # Los demás endpoints ignoran user_id y asignan el usuario autenticado.
    created_event = client_b.post(
        "/api/v1/me/events",
        headers=headers_b,
        json={
            "user_id": user_a_id,
            "event_type": "other",
            "source": "self_reported",
        },
    )
    assert created_event.status_code == 201

    created_condition = client_b.post(
        "/api/v1/me/conditions",
        headers=headers_b,
        json={
            "user_id": user_a_id,
            "code": "diabetes_type_2",
            "display_name": "Condición sintética de B",
        },
    )
    assert created_condition.status_code == 201

    created_observation = client_b.post(
        "/api/v1/me/observations",
        headers=headers_b,
        json={
            "user_id": user_a_id,
            "code": "systolic_blood_pressure",
            "value": 135,
            "unit": "mmHg",
            "observed_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    assert created_observation.status_code == 201

    # B recibe los registros que creó; A no recibe ninguno de ellos.
    events_b = client_b.get(
        "/api/v1/me/events", headers=headers_b
    ).get_json()["items"]
    conditions_b = client_b.get(
        "/api/v1/me/conditions", headers=headers_b
    ).get_json()["items"]
    observations_b = client_b.get(
        "/api/v1/me/observations", headers=headers_b
    ).get_json()["items"]

    assert len(events_b) == 1
    assert len(conditions_b) == 1
    assert len(observations_b) == 1

    assert client_a.get(
        "/api/v1/me/events", headers=headers_a
    ).get_json()["items"] == []

    assert client_a.get(
        "/api/v1/me/conditions", headers=headers_a
    ).get_json()["items"] == []

    observations_a = client_a.get(
        "/api/v1/me/observations", headers=headers_a
    ).get_json()["items"]

    # A conserva su observación, pero no recibe la creada por B.
    assert len(observations_a) == 1
    assert observations_a[0]["id"] == observation_id
    assert observations_a[0]["id"] != created_observation.get_json()["id"]

    # La modificación rechazada no alteró el perfil de A.
    profile_a = client_a.get(
        "/api/v1/me/profile", headers=headers_a
    ).get_json()["profile"]
    assert profile_a["country_code"] == "CO"
    assert profile_a["smoking_status"] == "former"

    # B tampoco pudo archivar la observación de A.
    denied = client_b.delete(
        f"/api/v1/me/observations/{observation_id}",
        headers=headers_b,
    )
    assert denied.status_code == 404


def test_users_can_only_read_their_own_risk_calculation_history(two_authenticated_users):
    ctx = two_authenticated_users
    calculation_ids = {}

    # Insert one synthetic calculation under each database session owner.
    # The API must derive ownership from the authenticated session, never query input.
    for owner_key in ("user_a_id", "user_b_id"):
        owner_id = ctx[owner_key]
        with Session(ctx["app"].extensions["db_engine"]) as db:
            db.execute(
                text("SELECT set_config('app.user_id', :user_id, true)"),
                {"user_id": str(owner_id)},
            )
            row = RiskCalculation(
                user_id=owner_id,
                model_code="SCORE2-PURE-CO",
                model_version="1.0.0",
                risk_percent=Decimal("2.5000" if owner_key == "user_a_id" else "3.5000"),
                input_snapshot={
                    "age_years": 55,
                    "sex_for_reference_model": "female",
                    "smoking_status": "never",
                    "systolic_bp_mmhg": 120,
                    "total_cholesterol_mmol_l": 5.5,
                    "hdl_cholesterol_mmol_l": 1.3,
                    "colombia_correction_factor": 0.75,
                },
            )
            db.add(row)
            # Materialize the database-generated UUID while the transaction-local
            # app.user_id is still active. After commit PostgreSQL resets that
            # setting; SQLAlchemy may expire ORM attributes and an implicit
            # refresh would then be hidden by row-level security.
            db.flush()
            calculation_ids[owner_key] = str(row.id)
            db.commit()

    history_a = ctx["client_a"].get(
        "/api/v1/me/risk-calculations", headers=_headers(ctx["token_a"])
    )
    history_b = ctx["client_b"].get(
        "/api/v1/me/risk-calculations", headers=_headers(ctx["token_b"])
    )

    assert history_a.status_code == 200
    assert history_b.status_code == 200
    ids_a = {item["id"] for item in history_a.get_json()["items"]}
    ids_b = {item["id"] for item in history_b.get_json()["items"]}
    assert ids_a == {calculation_ids["user_a_id"]}
    assert ids_b == {calculation_ids["user_b_id"]}

    # A forged user_id query parameter must not expose another account's history.
    forged = ctx["client_b"].get(
        f"/api/v1/me/risk-calculations?user_id={ctx['user_a_id']}",
        headers=_headers(ctx["token_b"]),
    )
    assert forged.status_code == 200
    assert {item["id"] for item in forged.get_json()["items"]} == ids_b

def test_condition_status_updates_are_owner_scoped(two_authenticated_users):
    ctx = two_authenticated_users
    client_a = ctx["client_a"]
    client_b = ctx["client_b"]
    headers_a = _headers(ctx["token_a"])
    headers_b = _headers(ctx["token_b"])

    created = client_a.post(
        "/api/v1/me/conditions",
        headers=headers_a,
        json={
            "code": "dyslipidemia",
            "display_name": "Dislipidemia sintética",
            "status": "active",
            "source": "self_reported",
        },
    )
    assert created.status_code == 201
    condition_id = created.get_json()["id"]

    # The other account cannot update the condition, even when it knows its UUID.
    denied = client_b.patch(
        f"/api/v1/me/conditions/{condition_id}",
        headers=headers_b,
        json={"status": "resolved"},
    )
    assert denied.status_code == 404

    invalid = client_a.patch(
        f"/api/v1/me/conditions/{condition_id}",
        headers=headers_a,
        json={"status": "deleted"},
    )
    assert invalid.status_code == 400

    updated = client_a.patch(
        f"/api/v1/me/conditions/{condition_id}",
        headers=headers_a,
        json={"status": "resolved"},
    )
    assert updated.status_code == 200
    assert updated.get_json()["status"] == "resolved"

    own_items = client_a.get("/api/v1/me/conditions", headers=headers_a).get_json()["items"]
    other_items = client_b.get("/api/v1/me/conditions", headers=headers_b).get_json()["items"]
    assert len(own_items) == 1
    assert own_items[0]["status"] == "resolved"
    assert other_items == []
