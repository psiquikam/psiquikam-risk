from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL no está configurada")


def _set_user(connection, user_id: uuid.UUID) -> None:
    connection.execute(
        text("SELECT set_config('app.user_id', :user_id, true)"),
        {"user_id": str(user_id)},
    )


def test_application_role_is_not_privileged_and_rls_is_forced():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    try:
        with engine.connect() as connection:
            role = connection.execute(text(
                "SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user"
            )).one()
            assert role.rolsuper is False
            assert role.rolbypassrls is False

            protected = connection.execute(text("""
                SELECT relname, relrowsecurity, relforcerowsecurity
                FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND relname IN (
                    'consent_events','user_profiles','health_conditions',
                    'cardiovascular_events','observations','audit_events','risk_calculations'
                )
            """)).all()
            assert len(protected) == 7
            assert all(row.relrowsecurity and row.relforcerowsecurity for row in protected)
    finally:
        engine.dispose()


def test_missing_user_context_returns_no_protected_observations():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    try:
        with engine.begin() as connection:
            visible = connection.execute(text("SELECT id FROM observations")).scalars().all()
            assert visible == []
    finally:
        engine.dispose()


def test_two_users_cannot_read_or_write_each_others_observations():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    user_a = uuid.uuid4()
    user_b = uuid.uuid4()
    observation_a = uuid.uuid4()
    observation_b = uuid.uuid4()
    now = datetime.now(timezone.utc)
    try:
        with engine.begin() as connection:
            connection.execute(text("""
                INSERT INTO users (id, email, password_hash, status, created_at, updated_at)
                VALUES (:id, :email, :password_hash, 'active', :now, :now)
            """), [
                {"id": str(user_a), "email": f"rls-{user_a}@example.test", "password_hash": "test-hash", "now": now},
                {"id": str(user_b), "email": f"rls-{user_b}@example.test", "password_hash": "test-hash", "now": now},
            ])

        with engine.begin() as connection:
            _set_user(connection, user_a)
            connection.execute(text("""
                INSERT INTO observations (id, user_id, code, value, unit, observed_at, source, created_at)
                VALUES (:id, :user_id, 'systolic_blood_pressure', 120, 'mmHg', :now, 'manual', :now)
            """), {"id": str(observation_a), "user_id": str(user_a), "now": now})

        with engine.begin() as connection:
            _set_user(connection, user_b)
            connection.execute(text("""
                INSERT INTO observations (id, user_id, code, value, unit, observed_at, source, created_at)
                VALUES (:id, :user_id, 'systolic_blood_pressure', 130, 'mmHg', :now, 'manual', :now)
            """), {"id": str(observation_b), "user_id": str(user_b), "now": now})

        with engine.begin() as connection:
            _set_user(connection, user_a)
            visible = connection.execute(text("SELECT id FROM observations ORDER BY id")).scalars().all()
            assert visible == [observation_a]

        with engine.begin() as connection:
            _set_user(connection, user_b)
            visible = connection.execute(text("SELECT id FROM observations ORDER BY id")).scalars().all()
            assert visible == [observation_b]

        # RLS WITH CHECK must reject a cross-owner insert even if the client knows the other UUID.
        with pytest.raises(DBAPIError) as denied_insert:
            with engine.begin() as connection:
                _set_user(connection, user_a)
                connection.execute(text("""
                    INSERT INTO observations (id, user_id, code, value, unit, observed_at, source, created_at)
                    VALUES (:id, :user_id, 'systolic_blood_pressure', 140, 'mmHg', :now, 'manual', :now)
                """), {"id": str(uuid.uuid4()), "user_id": str(user_b), "now": now})
        original = denied_insert.value.orig
        assert getattr(original, "sqlstate", None) == "42501"

        with engine.begin() as connection:
            _set_user(connection, user_a)
            connection.execute(text("DELETE FROM observations WHERE user_id = :uid"), {"uid": str(user_a)})
        with engine.begin() as connection:
            _set_user(connection, user_b)
            connection.execute(text("DELETE FROM observations WHERE user_id = :uid"), {"uid": str(user_b)})
        with engine.begin() as connection:
            connection.execute(text("DELETE FROM users WHERE id IN (:a, :b)"), {"a": str(user_a), "b": str(user_b)})
    finally:
        engine.dispose()
