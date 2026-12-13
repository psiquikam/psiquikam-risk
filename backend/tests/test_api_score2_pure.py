from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app import create_app
from app.config import Settings
from app.models import AuthSession, CardiovascularEvent, ConsentEvent, HealthCondition, Observation, User, UserProfile
from app.security import create_access_token, hash_password


@pytest.fixture()
def score2_context():
    settings = Settings.from_env()
    app = create_app(settings)
    app.config["TESTING"] = True
    engine = app.extensions["db_engine"]
    now = datetime.now(timezone.utc)
    user = User(
        email=f"score2-{uuid.uuid4()}@example.test",
        password_hash=hash_password("Score2-test-password-2026!"),
        status="active",
        adult_attested_at=now,
        email_verified_at=now,
    )
    session_row = None
    try:
        with Session(engine, expire_on_commit=False) as db:
            db.add(user)
            db.flush()
            session_row = AuthSession(
                user_id=user.id,
                refresh_token_hash=uuid.uuid4().hex * 2,
                csrf_token_hash=uuid.uuid4().hex * 2,
                expires_at=now + timedelta(hours=1),
            )
            db.add(session_row)
            db.commit()
            db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(user.id)})
            db.add(ConsentEvent(
                user_id=user.id,
                scope="health",
                action="granted",
                notice_version="TEST-SYNTHETIC-SCORE2-1",
                purposes=["personal_health_record"],
                explicit=True,
                notice_sha256="b" * 64,
            ))
            db.add(UserProfile(
                user_id=user.id,
                date_of_birth=date(1971, 6, 15),
                sex_for_reference_model="female",
                country_code="CO",
                smoking_status="current",
                has_hypertension_diagnosis=True,
                hypertension_type="primary",
                has_diabetes_diagnosis=False,
                has_chronic_kidney_disease=False,
            ))
            db.commit()

        token = create_access_token(
            user.id, session_row.id, settings.jwt_secret_key, settings.access_token_minutes
        )
        yield {
            "app": app,
            "client": app.test_client(),
            "engine": engine,
            "user_id": user.id,
            "headers": {"Authorization": f"Bearer {token}"},
        }
    finally:
        try:
            with engine.begin() as connection:
                connection.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(user.id)})
                for table in (
                    "risk_calculations", "consent_events", "user_profiles",
                    "health_conditions", "cardiovascular_events", "observations", "audit_events",
                ):
                    connection.execute(text(f"DELETE FROM {table} WHERE user_id = :user_id"), {"user_id": str(user.id)})
            with engine.begin() as connection:
                connection.execute(text("DELETE FROM auth_sessions WHERE user_id = :user_id"), {"user_id": str(user.id)})
                connection.execute(text("DELETE FROM users WHERE id = :user_id"), {"user_id": str(user.id)})
        finally:
            engine.dispose()


def _payload(**changes):
    data = {
        "systolic_bp_mmhg": 140,
        "total_cholesterol": 212.7,
        "total_cholesterol_unit": "mg/dL",
        "hdl_cholesterol": 46.4,
        "hdl_cholesterol_unit": "mg/dL",
        "current_statin_use": False,
    }
    data.update(changes)
    return data


def _update_profile(ctx, **changes):
    with Session(ctx["engine"]) as db:
        db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(ctx["user_id"])})
        profile = db.get(UserProfile, ctx["user_id"])
        for key, value in changes.items():
            setattr(profile, key, value)
        db.commit()


def test_api_calculates_and_persists_score2_pure_history(score2_context):
    ctx = score2_context
    response = ctx["client"].post(
        "/api/v1/me/risk-calculations", headers=ctx["headers"], json=_payload()
    )
    assert response.status_code == 201
    calculation = response.get_json()["calculation"]
    assert calculation["model_code"] == "SCORE2-PURE-CO"
    assert calculation["model_version"] == "1.0.0"
    assert calculation["horizon_years"] == 10
    assert 0 < calculation["risk_percent"] < 100
    assert calculation["inputs"]["colombia_correction_factor"] == 0.75
    assert calculation["inputs"]["chronic_kidney_disease_declared"] is False
    assert calculation["inputs"]["prevention_context"] == "primary"
    assert calculation["inputs"]["measurement_sources"]["systolic_bp_mmhg"]["source_type"] == "manual"
    assert calculation["inputs"]["measurement_sources"]["total_cholesterol"]["source_type"] == "manual"
    assert calculation["inputs"]["measurement_sources"]["hdl_cholesterol"]["source_type"] == "manual"

    history = ctx["client"].get("/api/v1/me/risk-calculations", headers=ctx["headers"])
    assert history.status_code == 200
    assert len(history.get_json()["items"]) == 1
    assert history.get_json()["items"][0]["id"] == calculation["id"]


def test_api_rejects_calculation_without_active_health_consent(score2_context):
    ctx = score2_context
    with Session(ctx["engine"]) as db:
        db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(ctx["user_id"])})
        db.add(ConsentEvent(
            user_id=ctx["user_id"], scope="health", action="withdrawn",
            notice_version="TEST-SYNTHETIC-SCORE2-1", purposes=["personal_health_record"],
            explicit=True, notice_sha256="c" * 64,
        ))
        db.commit()
    response = ctx["client"].post(
        "/api/v1/me/risk-calculations", headers=ctx["headers"], json=_payload()
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "health_data_consent_required"


@pytest.mark.parametrize(
    ("profile_changes", "expected_code"),
    [
        ({"has_hypertension_diagnosis": False}, "score2_hypertension_required"),
        ({"has_diabetes_diagnosis": True}, "score2_diabetes_not_supported"),
        ({"date_of_birth": date(1990, 1, 1)}, "score2_age_outside_range"),
        ({"sex_for_reference_model": "not_specified"}, "score2_sex_required"),
        ({"country_code": "US"}, "score2_country_not_supported"),
    ],
)
def test_api_enforces_score2_population_eligibility(score2_context, profile_changes, expected_code):
    ctx = score2_context
    _update_profile(ctx, **profile_changes)
    response = ctx["client"].post(
        "/api/v1/me/risk-calculations", headers=ctx["headers"], json=_payload()
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == expected_code


def test_api_allows_prior_cardiovascular_event_with_secondary_context(score2_context):
    """Antecedente cardiovascular: el cálculo ya no se bloquea; se guarda con
    contexto de prevención secundaria y la interfaz lo explica (ESC 2021)."""
    ctx = score2_context
    with Session(ctx["engine"]) as db:
        db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(ctx["user_id"])})
        db.add(CardiovascularEvent(
            user_id=ctx["user_id"], event_type="myocardial_infarction", source="self_reported"
        ))
        db.commit()
    response = ctx["client"].post(
        "/api/v1/me/risk-calculations", headers=ctx["headers"], json=_payload()
    )
    assert response.status_code == 201
    calculation = response.get_json()["calculation"]
    assert calculation["inputs"]["prevention_context"] == "secondary"
    assert 0 < calculation["risk_percent"] < 100


def test_api_allows_unspecified_cardiovascular_event_with_secondary_context(score2_context):
    """«other» también activa la prevención secundaria: un evento no
    especificado no debe tratarse silenciosamente como ausencia de ECV."""
    ctx = score2_context
    with Session(ctx["engine"]) as db:
        db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(ctx["user_id"])})
        db.add(CardiovascularEvent(
            user_id=ctx["user_id"], event_type="other", source="self_reported"
        ))
        db.commit()
    response = ctx["client"].post(
        "/api/v1/me/risk-calculations", headers=ctx["headers"], json=_payload()
    )
    assert response.status_code == 201
    calculation = response.get_json()["calculation"]
    assert calculation["inputs"]["prevention_context"] == "secondary"


def test_api_allows_declared_coronary_artery_disease_with_secondary_context(score2_context):
    """La condición declarada de enfermedad coronaria activa el contexto de
    prevención secundaria sin bloquear el cálculo."""
    ctx = score2_context
    with Session(ctx["engine"]) as db:
        db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(ctx["user_id"])})
        db.add(HealthCondition(
            user_id=ctx["user_id"],
            code="coronary_artery_disease",
            display_name="Enfermedad coronaria sintética",
            status="active",
            source="self_reported",
        ))
        db.commit()
    response = ctx["client"].post(
        "/api/v1/me/risk-calculations", headers=ctx["headers"], json=_payload()
    )
    assert response.status_code == 201
    calculation = response.get_json()["calculation"]
    assert calculation["inputs"]["prevention_context"] == "secondary"


def test_api_still_rejects_declared_diabetes_condition(score2_context):
    """La diabetes declarada como condición sigue excluida: SCORE2 no es el
    modelo de riesgo para personas con diabetes."""
    ctx = score2_context
    with Session(ctx["engine"]) as db:
        db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(ctx["user_id"])})
        db.add(HealthCondition(
            user_id=ctx["user_id"],
            code="diabetes_type_2",
            display_name="Diabetes tipo 2 sintética",
            status="active",
            source="self_reported",
        ))
        db.commit()
    response = ctx["client"].post(
        "/api/v1/me/risk-calculations", headers=ctx["headers"], json=_payload()
    )
    assert response.status_code == 422
    assert response.get_json()["error"]["code"] == "score2_diabetes_not_supported"


def test_api_returns_controlled_error_for_invalid_units(score2_context):
    ctx = score2_context
    response = ctx["client"].post(
        "/api/v1/me/risk-calculations",
        headers=ctx["headers"],
        json=_payload(total_cholesterol_unit="mg/mL"),
    )
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "invalid_score2_input"


def test_api_requires_authentication_for_calculation_history(score2_context):
    ctx = score2_context
    response = ctx["client"].get("/api/v1/me/risk-calculations")
    assert response.status_code == 401

def test_api_carries_kidney_disease_condition_into_calculation_snapshot(score2_context):
    ctx = score2_context
    with Session(ctx["engine"]) as db:
        db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(ctx["user_id"])})
        db.add(HealthCondition(
            user_id=ctx["user_id"],
            code="chronic_kidney_disease",
            display_name="Enfermedad renal crónica sintética",
            status="active",
            source="self_reported",
        ))
        db.commit()
    response = ctx["client"].post(
        "/api/v1/me/risk-calculations", headers=ctx["headers"], json=_payload()
    )
    assert response.status_code == 201
    calculation = response.get_json()["calculation"]
    # The condition is captured as a caution/context flag; it does not alter the score.
    assert calculation["inputs"]["chronic_kidney_disease_declared"] is True



def test_api_uses_owned_observations_as_canonical_calculation_inputs(score2_context):
    ctx = score2_context
    observed_at = datetime.now(timezone.utc) - timedelta(days=2)
    with Session(ctx["engine"], expire_on_commit=False) as db:
        db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(ctx["user_id"])})
        rows = [
            Observation(user_id=ctx["user_id"], code="systolic_blood_pressure", value=Decimal("132"), unit="mmHg", observed_at=observed_at, source="device_recorded"),
            Observation(user_id=ctx["user_id"], code="total_cholesterol", value=Decimal("205"), unit="mg/dL", observed_at=observed_at, source="laboratory_report_transcribed"),
            Observation(user_id=ctx["user_id"], code="hdl_cholesterol", value=Decimal("52"), unit="mg/dL", observed_at=observed_at, source="laboratory_report_transcribed"),
        ]
        db.add_all(rows)
        db.flush()
        observation_ids = {
            "systolic_bp_mmhg": str(rows[0].id),
            "total_cholesterol": str(rows[1].id),
            "hdl_cholesterol": str(rows[2].id),
        }
        db.commit()

    # Values sent by the browser deliberately differ. When an observation ID is
    # selected, the API must use the user's stored value and unit, not client data.
    response = ctx["client"].post(
        "/api/v1/me/risk-calculations",
        headers=ctx["headers"],
        json=_payload(
            systolic_bp_mmhg=180,
            total_cholesterol=310,
            total_cholesterol_unit="mmol/L",
            hdl_cholesterol=20,
            hdl_cholesterol_unit="mmol/L",
            measurement_observation_ids=observation_ids,
        ),
    )
    assert response.status_code == 201
    inputs = response.get_json()["calculation"]["inputs"]
    assert inputs["systolic_bp_mmhg"] == 132.0
    assert inputs["total_cholesterol_mmol_l"] == pytest.approx(205 / 38.67)
    assert inputs["hdl_cholesterol_mmol_l"] == pytest.approx(52 / 38.67)
    assert inputs["measurement_sources"]["systolic_bp_mmhg"]["observation_id"] == observation_ids["systolic_bp_mmhg"]
    assert inputs["measurement_sources"]["total_cholesterol"]["recorded_value"] == "205.0000"
    assert inputs["measurement_sources"]["total_cholesterol"]["recorded_unit"] == "mg/dL"
    assert inputs["measurement_sources"]["total_cholesterol"]["recorded_source"] == "laboratory_report_transcribed"
    assert inputs["measurement_sources"]["total_cholesterol"]["observed_at"] == observed_at.isoformat()
    assert inputs["measurement_sources"]["hdl_cholesterol"]["source_type"] == "observation"


def test_api_rejects_observation_owned_by_another_user_as_calculation_source(score2_context):
    ctx = score2_context
    foreign_user = User(
        email=f"foreign-observation-{uuid.uuid4()}@example.test",
        password_hash=hash_password("Foreign-observation-test-password-2026!"),
        status="active",
        adult_attested_at=datetime.now(timezone.utc),
        email_verified_at=datetime.now(timezone.utc),
    )
    foreign_observation_id = None
    try:
        with Session(ctx["engine"], expire_on_commit=False) as db:
            db.add(foreign_user)
            db.flush()
            db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(foreign_user.id)})
            observation = Observation(
                user_id=foreign_user.id,
                code="systolic_blood_pressure",
                value=Decimal("125"),
                unit="mmHg",
                observed_at=datetime.now(timezone.utc),
                source="manual",
            )
            db.add(observation)
            db.flush()
            foreign_observation_id = str(observation.id)
            db.commit()

        response = ctx["client"].post(
            "/api/v1/me/risk-calculations",
            headers=ctx["headers"],
            json=_payload(measurement_observation_ids={"systolic_bp_mmhg": foreign_observation_id}),
        )
        assert response.status_code == 400
        assert response.get_json()["error"]["code"] == "invalid_score2_observation_source"
    finally:
        with ctx["engine"].begin() as connection:
            connection.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(foreign_user.id)})
            connection.execute(text("DELETE FROM observations WHERE user_id = :user_id"), {"user_id": str(foreign_user.id)})
            connection.execute(text("DELETE FROM users WHERE id = :user_id"), {"user_id": str(foreign_user.id)})


def test_api_rejects_archived_or_wrong_code_observation_as_calculation_source(score2_context):
    ctx = score2_context
    with Session(ctx["engine"], expire_on_commit=False) as db:
        db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(ctx["user_id"])})
        wrong_code = Observation(
            user_id=ctx["user_id"], code="diastolic_blood_pressure", value=Decimal("80"),
            unit="mmHg", observed_at=datetime.now(timezone.utc), source="manual",
        )
        archived = Observation(
            user_id=ctx["user_id"], code="systolic_blood_pressure", value=Decimal("125"),
            unit="mmHg", observed_at=datetime.now(timezone.utc), source="manual",
            archived_at=datetime.now(timezone.utc),
        )
        db.add_all([wrong_code, archived])
        db.flush()
        wrong_code_id, archived_id = str(wrong_code.id), str(archived.id)
        db.commit()

    for observation_id in (wrong_code_id, archived_id):
        response = ctx["client"].post(
            "/api/v1/me/risk-calculations",
            headers=ctx["headers"],
            json=_payload(measurement_observation_ids={"systolic_bp_mmhg": observation_id}),
        )
        assert response.status_code == 400
        assert response.get_json()["error"]["code"] == "invalid_score2_observation_source"
