from __future__ import annotations

import os

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL,
    reason="TEST_DATABASE_URL no está configurada",
)


def test_application_role_has_dml_but_cannot_own_or_create_schema_objects():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    try:
        with engine.connect() as connection:
            role = connection.execute(text("""
                SELECT current_user,
                       rolsuper,
                       rolcreatedb,
                       rolcreaterole,
                       rolbypassrls,
                       has_schema_privilege(current_user, 'public', 'USAGE') AS schema_usage,
                       has_schema_privilege(current_user, 'public', 'CREATE') AS schema_create,
                       has_table_privilege(current_user, 'public.users', 'SELECT') AS can_read_users,
                       has_table_privilege(current_user, 'public.users', 'INSERT') AS can_insert_users,
                       has_table_privilege(current_user, 'public.observations', 'UPDATE') AS can_update_observations
                FROM pg_roles
                WHERE rolname = current_user
            """)).one()

            assert role.current_user == "psiquikam_app"
            assert role.rolsuper is False
            assert role.rolcreatedb is False
            assert role.rolcreaterole is False
            assert role.rolbypassrls is False
            assert role.schema_usage is True
            assert role.schema_create is False
            assert role.can_read_users is True
            assert role.can_insert_users is True
            assert role.can_update_observations is True

            owned_tables = connection.execute(text("""
                SELECT count(*)
                FROM pg_tables
                WHERE schemaname = 'public' AND tableowner = current_user
            """)).scalar_one()
            assert owned_tables == 0

            migrator = connection.execute(text("""
                SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls,
                       has_database_privilege('psiquikam_migrator', current_database(), 'CREATE') AS database_create,
                       has_schema_privilege('psiquikam_migrator', 'public', 'USAGE') AS schema_usage,
                       has_schema_privilege('psiquikam_migrator', 'public', 'CREATE') AS schema_create
                FROM pg_roles WHERE rolname = 'psiquikam_migrator'
            """)).one()
            assert migrator.rolsuper is False
            assert migrator.rolcreatedb is False
            assert migrator.rolcreaterole is False
            assert migrator.rolbypassrls is False
            assert migrator.database_create is False
            assert migrator.schema_usage is True
            assert migrator.schema_create is True

            migrator_owned_tables = connection.execute(text("""
                SELECT count(*)
                FROM pg_tables
                WHERE schemaname = 'public' AND tableowner = 'psiquikam_migrator'
            """)).scalar_one()
            assert migrator_owned_tables > 0

            if connection.execute(text("SELECT to_regclass('public.alembic_version')")).scalar_one():
                assert connection.execute(text(
                    "SELECT has_table_privilege(current_user, 'public.alembic_version', 'SELECT')"
                )).scalar_one() is False
    finally:
        engine.dispose()


def test_application_role_cannot_modify_rls_policy_or_create_tables():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    try:
        with pytest.raises(DBAPIError) as denied_policy_change:
            with engine.begin() as connection:
                connection.execute(text(
                    "ALTER POLICY observations_user_isolation ON public.observations USING (true)"
                ))
        assert getattr(denied_policy_change.value.orig, "sqlstate", None) == "42501"

        with pytest.raises(DBAPIError) as denied_table_create:
            with engine.begin() as connection:
                connection.execute(text(
                    "CREATE TABLE public.application_role_must_not_create (id integer)"
                ))
        assert getattr(denied_table_create.value.orig, "sqlstate", None) == "42501"

        with pytest.raises(DBAPIError) as denied_alter_table:
            with engine.begin() as connection:
                connection.execute(text(
                    "ALTER TABLE public.observations ADD COLUMN privilege_escalation_probe integer"
                ))
        assert getattr(denied_alter_table.value.orig, "sqlstate", None) == "42501"
    finally:
        engine.dispose()


def test_runtime_process_does_not_receive_database_admin_or_migration_secrets():
    for variable in (
        "POSTGRES_ADMIN_PASSWORD",
        "POSTGRES_PASSWORD",
        "APP_DB_PASSWORD",
        "MIGRATOR_DB_PASSWORD",
        "MIGRATOR_DATABASE_URL",
    ):
        assert not os.getenv(variable), f"El proceso de pruebas recibió {variable}"
