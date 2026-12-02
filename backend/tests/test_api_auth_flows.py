from __future__ import annotations

import re
import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app import create_app
from app.config import Settings
from app.models import AuthSession, EmailActionToken, User
from app.security import hash_password, hash_secret, verify_password


@pytest.fixture()
def auth_context(monkeypatch):
    settings = Settings.from_env()
    app = create_app(settings)
    app.config["TESTING"] = True
    engine = app.extensions["db_engine"]
    sent_emails: list[dict[str, str]] = []
    created_user_ids: set[uuid.UUID] = set()

    def capture_email(recipient: str, subject: str, body: str) -> None:
        sent_emails.append({"recipient": recipient, "subject": subject, "body": body})

    monkeypatch.setattr("app.api.auth.send_action_email", capture_email)

    def create_user(email: str, password: str = "Initial-development-password-2026!", status: str = "active"):
        now = datetime.now(timezone.utc)
        user = User(
            email=email,
            password_hash=hash_password(password),
            status=status,
            adult_attested_at=now,
            email_verified_at=now if status == "active" else None,
        )
        with Session(engine) as db:
            db.add(user)
            db.commit()
            db.refresh(user)
        created_user_ids.add(user.id)
        return user

    def track_user(user_id: uuid.UUID) -> None:
        created_user_ids.add(user_id)

    context = {
        "app": app,
        "client": app.test_client(),
        "engine": engine,
        "emails": sent_emails,
        "create_user": create_user,
        "track_user": track_user,
    }
    try:
        yield context
    finally:
        try:
            for user_id in created_user_ids:
                with engine.begin() as connection:
                    connection.execute(
                        text("SELECT set_config('app.user_id', :user_id, true)"),
                        {"user_id": str(user_id)},
                    )
                    for table in (
                        "consent_events",
                        "user_profiles",
                        "health_conditions",
                        "cardiovascular_events",
                        "observations",
                        "audit_events",
                        "risk_calculations",
                    ):
                        connection.execute(
                            text(f"DELETE FROM {table} WHERE user_id = :user_id"),
                            {"user_id": str(user_id)},
                        )
                with engine.begin() as connection:
                    connection.execute(
                        text("DELETE FROM auth_sessions WHERE user_id = :user_id"),
                        {"user_id": str(user_id)},
                    )
                    connection.execute(
                        text("DELETE FROM email_action_tokens WHERE user_id = :user_id"),
                        {"user_id": str(user_id)},
                    )
                    connection.execute(
                        text("DELETE FROM users WHERE id = :user_id"),
                        {"user_id": str(user_id)},
                    )
        finally:
            engine.dispose()


def _login(client, email: str, password: str):
    return client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )


def _extract_action_token(body: str) -> str:
    match = re.search(r"#token=([A-Za-z0-9_-]{32,256})", body)
    assert match, "El correo sintético debe contener el token en el enlace"
    return match.group(1)


def test_registration_email_verification_and_login_are_one_time_and_ordered(auth_context):
    ctx = auth_context
    client = ctx["client"]
    email = f"registration-{uuid.uuid4()}@example.test"
    password = "Registration-development-password-2026!"

    registered = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "adult_attested": True,
            "account_notice_accepted": True,
        },
    )
    assert registered.status_code == 202
    assert len(ctx["emails"]) == 1
    token = _extract_action_token(ctx["emails"][0]["body"])

    with Session(ctx["engine"]) as db:
        user = db.scalar(select(User).where(User.email == email))
        assert user is not None
        ctx["track_user"](user.id)
        assert user.status == "pending_verification"

    unknown_login = _login(client, f"unknown-{uuid.uuid4()}@example.test", password)
    pending_login = _login(client, email, password)
    wrong_password_login = _login(client, email, "Incorrect-development-password-2026!")
    assert unknown_login.status_code == pending_login.status_code == wrong_password_login.status_code == 401
    assert unknown_login.get_json() == pending_login.get_json() == wrong_password_login.get_json()
    assert pending_login.get_json()["error"]["code"] == "invalid_credentials"

    verified = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert verified.status_code == 200

    reused = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert reused.status_code == 400

    authenticated = _login(client, email, password)
    assert authenticated.status_code == 200
    assert authenticated.get_json()["token_type"] == "Bearer"
    cookie_headers = authenticated.headers.getlist("Set-Cookie")
    refresh_cookie = next(value for value in cookie_headers if value.startswith("refresh_token="))
    csrf_cookie = next(value for value in cookie_headers if value.startswith("csrf_token="))
    assert "HttpOnly" in refresh_cookie
    assert "HttpOnly" not in csrf_cookie
    assert "Path=/api/v1/auth" in refresh_cookie


def test_pending_account_can_resend_verification_and_old_link_is_invalidated(auth_context):
    ctx = auth_context
    client = ctx["client"]
    email = f"resend-verification-{uuid.uuid4()}@example.test"
    password = "Resend-verification-development-password-2026!"

    registered = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "adult_attested": True,
            "account_notice_accepted": True,
        },
    )
    assert registered.status_code == 202
    first_token = _extract_action_token(ctx["emails"][0]["body"])

    resent = client.post("/api/v1/auth/resend-verification", json={"email": email})
    assert resent.status_code == 202
    assert "requiere verificación" in resent.get_json()["message"]
    assert len(ctx["emails"]) == 2
    second_token = _extract_action_token(ctx["emails"][1]["body"])
    assert second_token != first_token

    stale = client.post("/api/v1/auth/verify-email", json={"token": first_token})
    assert stale.status_code == 400

    verified = client.post("/api/v1/auth/verify-email", json={"token": second_token})
    assert verified.status_code == 200
    authenticated = _login(client, email, password)
    assert authenticated.status_code == 200

    with Session(ctx["engine"]) as db:
        user = db.scalar(select(User).where(User.email == email))
        assert user is not None and user.status == "active"
        tokens = db.scalars(select(EmailActionToken).where(
            EmailActionToken.user_id == user.id,
            EmailActionToken.purpose == "verify_email",
        )).all()
        assert len(tokens) == 2
        assert all(token.consumed_at is not None for token in tokens)


def test_resend_verification_response_does_not_disclose_account_state(auth_context):
    ctx = auth_context
    client = ctx["client"]
    active_email = f"active-resend-{uuid.uuid4()}@example.test"
    ctx["create_user"](active_email)

    unknown = client.post("/api/v1/auth/resend-verification", json={"email": f"unknown-{uuid.uuid4()}@example.test"})
    active = client.post("/api/v1/auth/resend-verification", json={"email": active_email})

    assert unknown.status_code == active.status_code == 202
    assert unknown.get_json() == active.get_json()
    assert ctx["emails"] == []


def test_refresh_rotates_token_rejects_replay_and_logout_revokes_access(auth_context):
    ctx = auth_context
    client = ctx["client"]
    email = f"sessions-{uuid.uuid4()}@example.test"
    password = "Session-development-password-2026!"
    user = ctx["create_user"](email, password)

    login = _login(client, email, password)
    assert login.status_code == 200
    old_refresh = client.get_cookie("refresh_token", path="/api/v1/auth").value
    old_csrf = client.get_cookie("csrf_token").value

    missing_csrf = client.post("/api/v1/auth/refresh")
    assert missing_csrf.status_code == 403

    wrong_csrf = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": "not-the-cookie-token"},
    )
    assert wrong_csrf.status_code == 403

    refreshed = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": old_csrf},
    )
    assert refreshed.status_code == 200
    access_token = refreshed.get_json()["access_token"]
    new_refresh = client.get_cookie("refresh_token", path="/api/v1/auth").value
    new_csrf = client.get_cookie("csrf_token").value
    assert new_refresh != old_refresh
    assert new_csrf != old_csrf

    replay_client = ctx["app"].test_client()
    replay_client.set_cookie("refresh_token", old_refresh, path="/api/v1/auth")
    replay_client.set_cookie("csrf_token", old_csrf, path="/")
    replay = replay_client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": old_csrf},
    )
    assert replay.status_code == 401

    logout_without_csrf = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert logout_without_csrf.status_code == 403

    logout = client.post(
        "/api/v1/auth/logout",
        headers={
            "Authorization": f"Bearer {access_token}",
            "X-CSRF-Token": new_csrf,
        },
    )
    assert logout.status_code == 200

    after_logout = client.get(
        "/api/v1/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert after_logout.status_code == 401

    with Session(ctx["engine"]) as db:
        session = db.scalar(select(AuthSession).where(AuthSession.user_id == user.id))
        assert session is not None
        assert session.revoked_at is not None


def test_expired_refresh_session_is_rejected(auth_context):
    ctx = auth_context
    client = ctx["client"]
    email = f"expired-refresh-{uuid.uuid4()}@example.test"
    password = "Expired-refresh-development-password-2026!"
    user = ctx["create_user"](email, password)

    login = _login(client, email, password)
    assert login.status_code == 200
    csrf = client.get_cookie("csrf_token").value

    with Session(ctx["engine"]) as db:
        session = db.scalar(select(AuthSession).where(AuthSession.user_id == user.id))
        session.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()

    refreshed = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": csrf},
    )
    assert refreshed.status_code == 401
    assert refreshed.get_json()["error"]["code"] == "refresh_session_invalid"


def test_disabled_account_cannot_refresh_existing_session(auth_context):
    ctx = auth_context
    client = ctx["client"]
    email = f"disabled-{uuid.uuid4()}@example.test"
    password = "Disabled-account-development-password-2026!"
    user = ctx["create_user"](email, password)

    login = _login(client, email, password)
    assert login.status_code == 200
    csrf = client.get_cookie("csrf_token").value

    with Session(ctx["engine"]) as db:
        persisted_user = db.get(User, user.id)
        persisted_user.status = "disabled"
        db.commit()

    refreshed = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": csrf},
    )
    assert refreshed.status_code == 401
    assert refreshed.get_json()["error"]["code"] == "refresh_session_invalid"


def test_password_reset_invalidates_older_tokens_and_all_existing_sessions(auth_context):
    ctx = auth_context
    client = ctx["client"]
    email = f"reset-{uuid.uuid4()}@example.test"
    old_password = "Existing-development-password-2026!"
    new_password = "Replacement-development-password-2026!"
    user = ctx["create_user"](email, old_password)
    now = datetime.now(timezone.utc)
    old_raw = "old-reset-token-" + secrets_token()
    current_raw = "current-reset-token-" + secrets_token()

    with Session(ctx["engine"]) as db:
        db.add_all([
            EmailActionToken(
                user_id=user.id,
                token_hash=hash_secret(old_raw),
                purpose="password_reset",
                expires_at=now + timedelta(minutes=20),
            ),
            AuthSession(
                user_id=user.id,
                refresh_token_hash=hash_secret("refresh-a-" + secrets_token()),
                csrf_token_hash=hash_secret("csrf-a-" + secrets_token()),
                expires_at=now + timedelta(days=1),
            ),
            AuthSession(
                user_id=user.id,
                refresh_token_hash=hash_secret("refresh-b-" + secrets_token()),
                csrf_token_hash=hash_secret("csrf-b-" + secrets_token()),
                expires_at=now + timedelta(days=1),
            ),
        ])
        db.commit()

    requested = client.post("/api/v1/auth/request-password-reset", json={"email": email})
    assert requested.status_code == 202
    reset_email = next(message for message in ctx["emails"] if "Restablecimiento" in message["subject"])
    current_raw = _extract_action_token(reset_email["body"])

    parallel_raw = "parallel-reset-token-" + secrets_token()
    with Session(ctx["engine"]) as db:
        old_token = db.scalar(select(EmailActionToken).where(EmailActionToken.token_hash == hash_secret(old_raw)))
        assert old_token is not None and old_token.consumed_at is not None
        db.add(EmailActionToken(
            user_id=user.id,
            token_hash=hash_secret(parallel_raw),
            purpose="password_reset",
            expires_at=now + timedelta(minutes=20),
        ))
        db.commit()

    stale_reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": old_raw, "new_password": new_password},
    )
    assert stale_reset.status_code == 400

    completed = client.post(
        "/api/v1/auth/reset-password",
        json={"token": current_raw, "new_password": new_password},
    )
    assert completed.status_code == 200

    reused = client.post(
        "/api/v1/auth/reset-password",
        json={"token": current_raw, "new_password": new_password},
    )
    assert reused.status_code == 400

    with Session(ctx["engine"]) as db:
        persisted_user = db.get(User, user.id)
        assert persisted_user is not None
        assert verify_password(persisted_user.password_hash, new_password)
        assert not verify_password(persisted_user.password_hash, old_password)
        sessions = db.scalars(select(AuthSession).where(AuthSession.user_id == user.id)).all()
        action_tokens = db.scalars(select(EmailActionToken).where(
            EmailActionToken.user_id == user.id,
            EmailActionToken.purpose == "password_reset",
        )).all()
        assert len(sessions) == 2
        assert all(session.revoked_at is not None for session in sessions)
        assert len(action_tokens) == 3
        assert all(token.consumed_at is not None for token in action_tokens)

    old_login = _login(client, email, old_password)
    assert old_login.status_code == 401
    new_login = _login(client, email, new_password)
    assert new_login.status_code == 200


def secrets_token() -> str:
    # A deterministic-format, high-entropy synthetic suffix for test-only token values.
    import secrets
    return secrets.token_urlsafe(32)


def test_api_rejects_non_object_and_malformed_json_bodies(auth_context):
    ctx = auth_context
    client = ctx["client"]
    email = f"json-contract-{uuid.uuid4()}@example.test"
    password = "Json-contract-development-password-2026!"
    user = ctx["create_user"](email, password)

    login = _login(client, email, password)
    assert login.status_code == 200
    access_token = login.get_json()["access_token"]
    headers = {"Authorization": f"Bearer {access_token}"}

    consent = client.post(
        "/api/v1/me/consents",
        headers=headers,
        json={"action": "granted", "purposes": ["personal_health_record"], "explicit": True},
    )
    assert consent.status_code == 201

    endpoints = (
        ("POST", "/api/v1/auth/register", {}),
        ("POST", "/api/v1/auth/resend-verification", {}),
        ("POST", "/api/v1/auth/verify-email", {}),
        ("POST", "/api/v1/auth/login", {}),
        ("POST", "/api/v1/auth/request-password-reset", {}),
        ("POST", "/api/v1/auth/reset-password", {}),
        ("POST", "/api/v1/me/consents", headers),
        ("POST", "/api/v1/me/demo-data/seed", headers),
        ("PUT", "/api/v1/me/profile", headers),
        ("POST", "/api/v1/me/events", headers),
        ("POST", "/api/v1/me/conditions", headers),
        ("POST", "/api/v1/me/observations", headers),
    )
    for method, path, request_headers in endpoints:
        response = client.open(path, method=method, headers=request_headers, json=["not", "an", "object"])
        assert response.status_code == 400, (method, path, response.get_json())
        assert response.get_json()["error"]["code"] == "invalid_json_body"

    malformed = client.post(
        "/api/v1/auth/login",
        data="{invalid-json",
        content_type="application/json",
    )
    assert malformed.status_code == 400
    assert malformed.get_json()["error"]["code"] == "invalid_json_body"


def test_api_rejects_wrongly_typed_enum_fields_without_server_errors(auth_context):
    ctx = auth_context
    client = ctx["client"]
    email = f"typed-fields-{uuid.uuid4()}@example.test"
    password = "Typed-fields-development-password-2026!"
    ctx["create_user"](email, password)
    login = _login(client, email, password)
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.get_json()['access_token']}"}

    consent = client.post(
        "/api/v1/me/consents",
        headers=headers,
        json={"action": "granted", "purposes": ["personal_health_record"], "explicit": True},
    )
    assert consent.status_code == 201

    cases = (
        ("POST", "/api/v1/me/consents", {"action": {}, "purposes": [], "explicit": True}, "invalid_consent_action"),
        ("POST", "/api/v1/me/events", {"event_type": []}, "invalid_event_type"),
        ("POST", "/api/v1/me/events", {"event_type": "other", "source": {}}, "invalid_source"),
        ("POST", "/api/v1/me/conditions", {"code": []}, "invalid_condition_code"),
        ("POST", "/api/v1/me/conditions", {"code": "hypertension", "display_name": "Hipertensión", "status": {}}, "invalid_condition"),
        ("POST", "/api/v1/me/observations", {
            "code": "systolic_blood_pressure", "value": 120, "unit": "mmHg",
            "observed_at": datetime.now(timezone.utc).isoformat(), "source": [],
        }, "invalid_source"),
    )
    for method, path, payload, expected_code in cases:
        response = client.open(path, method=method, headers=headers, json=payload)
        assert response.status_code == 400, (path, response.get_json())
        assert response.get_json()["error"]["code"] == expected_code



def _grant_health_consent(client, access_token: str):
    return client.post(
        "/api/v1/me/consents",
        headers={"Authorization": f"Bearer {access_token}"},
        json={"action": "granted", "purposes": ["personal_health_record"], "explicit": True},
    )


def test_demo_seed_builds_synthetic_workspace_and_supports_traced_calculation(auth_context):
    ctx = auth_context
    email = f"demo-seed-{uuid.uuid4()}@example.test"
    password = "Demo-seed-development-password-2026!"
    user = ctx["create_user"](email, password)
    login = _login(ctx["client"], email, password)
    assert login.status_code == 200
    access_token = login.get_json()["access_token"]
    headers = {"Authorization": f"Bearer {access_token}"}

    consent = _grant_health_consent(ctx["client"], access_token)
    assert consent.status_code == 201

    unexpected_payload = ctx["client"].post(
        "/api/v1/me/demo-data/seed",
        headers=headers,
        json={"profile": {"date_of_birth": "1971-01-01"}},
    )
    assert unexpected_payload.status_code == 400
    assert unexpected_payload.get_json()["error"]["code"] == "invalid_demo_seed_payload"

    seeded = ctx["client"].post("/api/v1/me/demo-data/seed", headers=headers, json={})
    assert seeded.status_code == 201, seeded.get_json()
    assert seeded.get_json()["demo_pack"] == "CV-ELIGIBLE-01"
    assert seeded.get_json()["observations_created"] == 9
    assert seeded.get_json()["conditions_created"] == 1
    assert seeded.get_json()["cardiovascular_events_created"] == 0

    profile = ctx["client"].get("/api/v1/me/profile", headers=headers)
    assert profile.status_code == 200
    assert profile.get_json()["profile"]["country_code"] == "CO"
    assert profile.get_json()["profile"]["has_hypertension_diagnosis"] is True
    assert profile.get_json()["profile"]["hypertension_type"] == "primary"
    assert profile.get_json()["profile"]["has_diabetes_diagnosis"] is False

    observations_response = ctx["client"].get("/api/v1/me/observations", headers=headers)
    assert observations_response.status_code == 200
    observations = observations_response.get_json()["items"]
    assert len(observations) == 9
    assert all(item["synthetic_demo"] is True for item in observations)

    def latest_id(code: str) -> str:
        eligible = [item for item in observations if item["code"] == code]
        return max(eligible, key=lambda item: item["observed_at"])["id"]

    calculation = ctx["client"].post(
        "/api/v1/me/risk-calculations",
        headers=headers,
        json={
            "systolic_bp_mmhg": 120,
            "total_cholesterol": 180,
            "total_cholesterol_unit": "mg/dL",
            "hdl_cholesterol": 45,
            "hdl_cholesterol_unit": "mg/dL",
            "current_statin_use": False,
            "measurement_observation_ids": {
                "systolic_bp_mmhg": latest_id("systolic_blood_pressure"),
                "total_cholesterol": latest_id("total_cholesterol"),
                "hdl_cholesterol": latest_id("hdl_cholesterol"),
            },
        },
    )
    assert calculation.status_code == 201, calculation.get_json()
    inputs = calculation.get_json()["calculation"]["inputs"]
    assert inputs["age_years"] == 55
    assert inputs["systolic_bp_mmhg"] == 128.0
    assert inputs["measurement_sources"]["systolic_bp_mmhg"]["synthetic_demo"] is True
    assert inputs["measurement_sources"]["total_cholesterol"]["recorded_value"] == "202.0000"
    assert inputs["measurement_sources"]["hdl_cholesterol"]["recorded_value"] == "49.0000"

    history = ctx["client"].get("/api/v1/me/risk-calculations", headers=headers)
    assert history.status_code == 200
    assert len(history.get_json()["items"]) == 1

    duplicate = ctx["client"].post("/api/v1/me/demo-data/seed", headers=headers, json={})
    assert duplicate.status_code == 409
    assert duplicate.get_json()["error"]["code"] == "demo_seed_requires_empty_workspace"


def test_demo_seed_is_unavailable_when_synthetic_processing_is_disabled(auth_context):
    ctx = auth_context
    email = f"demo-seed-disabled-{uuid.uuid4()}@example.test"
    password = "Demo-seed-disabled-development-password-2026!"
    ctx["create_user"](email, password)
    login = _login(ctx["client"], email, password)
    access_token = login.get_json()["access_token"]
    headers = {"Authorization": f"Bearer {access_token}"}
    assert _grant_health_consent(ctx["client"], access_token).status_code == 201

    current = ctx["app"].config["PSIQUIKAM_SETTINGS"]
    ctx["app"].config["PSIQUIKAM_SETTINGS"] = replace(current, allow_synthetic_health_data=False)
    response = ctx["client"].post("/api/v1/me/demo-data/seed", headers=headers, json={})
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "demo_feature_unavailable"


def test_demo_seed_is_unavailable_in_production_environment(auth_context):
    ctx = auth_context
    email = f"demo-seed-production-{uuid.uuid4()}@example.test"
    password = "Demo-seed-production-development-password-2026!"
    ctx["create_user"](email, password)
    login = _login(ctx["client"], email, password)
    access_token = login.get_json()["access_token"]
    headers = {"Authorization": f"Bearer {access_token}"}
    assert _grant_health_consent(ctx["client"], access_token).status_code == 201

    current = ctx["app"].config["PSIQUIKAM_SETTINGS"]
    ctx["app"].config["PSIQUIKAM_SETTINGS"] = replace(current, app_env="production")
    response = ctx["client"].post("/api/v1/me/demo-data/seed", headers=headers, json={})
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "demo_feature_unavailable"


def test_demo_seed_requires_active_health_consent(auth_context):
    ctx = auth_context
    email = f"demo-seed-no-consent-{uuid.uuid4()}@example.test"
    password = "Demo-seed-no-consent-development-password-2026!"
    ctx["create_user"](email, password)
    login = _login(ctx["client"], email, password)
    headers = {"Authorization": f"Bearer {login.get_json()['access_token']}"}

    response = ctx["client"].post("/api/v1/me/demo-data/seed", headers=headers, json={})
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "health_data_consent_required"
