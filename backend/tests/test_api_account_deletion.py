from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app import create_app
from app.config import Settings
from app.models import AuthSession, ConsentEvent, User
from app.security import create_access_token

# Todas las tablas con filas asociadas a la cuenta deben quedar vacías para
# ese usuario tras DELETE /api/v1/me/account.
ACCOUNT_SCOPED_TABLES = (
    "auth_sessions",
    "email_action_tokens",
    "consent_events",
    "user_profiles",
    "health_conditions",
    "cardiovascular_events",
    "observations",
    "audit_events",
    "risk_calculations",
)


@pytest.fixture()
def account_with_expediente():
    settings = Settings.from_env()
    app = create_app(settings)
    app.config["TESTING"] = True

    engine = app.extensions["db_engine"]
    now = datetime.now(timezone.utc)

    user = User(
        email=f"api-deletion-{uuid.uuid4()}@example.test",
        password_hash="synthetic-test-hash",
        status="active",
        email_verified_at=now,
    )

    try:
        with Session(engine, expire_on_commit=False) as db:
            db.add(user)
            db.flush()

            session = AuthSession(
                user_id=user.id,
                refresh_token_hash=uuid.uuid4().hex * 2,
                csrf_token_hash=uuid.uuid4().hex * 2,
                expires_at=now + timedelta(hours=1),
            )
            db.add(session)

            db.execute(
                text("SELECT set_config('app.user_id', :user_id, true)"),
                {"user_id": str(user.id)},
            )
            db.add(
                ConsentEvent(
                    user_id=user.id,
                    scope="health",
                    action="granted",
                    notice_version="TEST-SYNTHETIC-1",
                    purposes=["personal_health_record"],
                    explicit=True,
                    notice_sha256="a" * 64,
                )
            )
            db.commit()

        token = create_access_token(
            user.id,
            session.id,
            settings.jwt_secret_key,
            settings.access_token_minutes,
        )

        yield {
            "app": app,
            "client": app.test_client(),
            "user_id": str(user.id),
            "token": token,
        }

    finally:
        # El endpoint debe haber limpiado todo; si falló, la limpieza garantiza
        # que no queden filas sintéticas huérfanas.
        with engine.begin() as connection:
            connection.execute(
                text("SELECT set_config('app.user_id', :user_id, true)"),
                {"user_id": str(user.id)},
            )
            for table in ACCOUNT_SCOPED_TABLES:
                connection.execute(
                    text(f"DELETE FROM {table} WHERE user_id = :user_id"),
                    {"user_id": str(user.id)},
                )
            connection.execute(
                text("DELETE FROM users WHERE id = :user_id"),
                {"user_id": str(user.id)},
            )


def test_delete_account_removes_account_and_full_expediente(account_with_expediente):
    ctx = account_with_expediente
    client = ctx["client"]
    headers = {"Authorization": f"Bearer {ctx['token']}"}

    # El expediente existe antes de la eliminación: perfil y observación.
    profile_response = client.put(
        "/api/v1/me/profile",
        headers=headers,
        json={"country_code": "CO", "smoking_status": "never"},
    )
    assert profile_response.status_code == 200

    observation_response = client.post(
        "/api/v1/me/observations",
        headers=headers,
        json={
            "code": "systolic_blood_pressure",
            "value": 128,
            "unit": "mmHg",
            "observed_at": datetime.now(timezone.utc).isoformat(),
            "source": "manual",
        },
    )
    assert observation_response.status_code == 201

    # Derecho de supresión.
    deletion_response = client.delete("/api/v1/me/account", headers=headers)
    assert deletion_response.status_code == 200
    assert "eliminados" in deletion_response.get_json()["message"]

    # Ninguna tabla con datos de la cuenta conserva filas del usuario.
    engine = ctx["app"].extensions["db_engine"]
    user_id = ctx["user_id"]
    with engine.begin() as connection:
        connection.execute(
            text("SELECT set_config('app.user_id', :user_id, true)"),
            {"user_id": user_id},
        )
        for table in ACCOUNT_SCOPED_TABLES:
            count = connection.execute(
                text(f"SELECT count(*) FROM {table} WHERE user_id = :user_id"),
                {"user_id": user_id},
            ).scalar_one()
            assert count == 0, f"{table} conservó {count} filas del usuario eliminado"
        remaining_users = connection.execute(
            text("SELECT count(*) FROM users WHERE id = :user_id"),
            {"user_id": user_id},
        ).scalar_one()
        assert remaining_users == 0

    # El token de acceso deja de ser válido porque la sesión fue revocada.
    post_deletion = client.get("/api/v1/me", headers=headers)
    assert post_deletion.status_code == 401
