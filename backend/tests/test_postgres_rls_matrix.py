from __future__ import annotations

import os
import json
import uuid
from datetime import datetime, timezone

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError


TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL,
    reason="TEST_DATABASE_URL no está configurada",
)

TABLES = (
    "consent_events",
    "user_profiles",
    "health_conditions",
    "cardiovascular_events",
    "observations",
    "audit_events",
    "risk_calculations",
)

INSERTS = {
    "consent_events": """
        INSERT INTO consent_events
        (id, user_id, scope, action, notice_version, purposes,
         explicit, notice_sha256, recorded_at)
        VALUES
        (:id, :user_id, 'health', 'granted', 'RLS-TEST-1',
         CAST(:purposes AS json), true, :notice_hash, :now)
    """,
    "user_profiles": """
        INSERT INTO user_profiles
        (user_id, country_code, smoking_status, created_at, updated_at)
        VALUES (:user_id, 'CO', 'unknown', :now, :now)
    """,
    "health_conditions": """
        INSERT INTO health_conditions
        (id, user_id, code, display_name, status, source, recorded_at)
        VALUES
        (:id, :user_id, 'rls_test', 'Condición sintética RLS',
         'active', 'self_reported', :now)
    """,
    "cardiovascular_events": """
        INSERT INTO cardiovascular_events
        (id, user_id, event_type, source, recorded_at)
        VALUES (:id, :user_id, 'other', 'self_reported', :now)
    """,
    "observations": """
        INSERT INTO observations
        (id, user_id, code, value, unit, observed_at, source, created_at)
        VALUES
        (:id, :user_id, 'systolic_blood_pressure', 120,
         'mmHg', :now, 'manual', :now)
    """,
    "audit_events": """
        INSERT INTO audit_events
        (id, user_id, action, resource_type, outcome, occurred_at)
        VALUES
        (:id, :user_id, 'rls.test', 'test_record', 'success', :now)
    """,
    "risk_calculations": """
        INSERT INTO risk_calculations
        (id, user_id, model_code, model_version, risk_percent, input_snapshot, computed_at)
        VALUES
        (:id, :user_id, 'SCORE2-PURE-CO', '1.0.0', 3.25,
         CAST(:snapshot AS json), :now)
    """,
}


def _set_user(connection, user_id: uuid.UUID) -> None:
    connection.execute(
        text("SELECT set_config('app.user_id', :user_id, true)"),
        {"user_id": str(user_id)},
    )


def _insert_user(connection, user_id: uuid.UUID, now: datetime) -> None:
    connection.execute(
        text("""
            INSERT INTO users
            (id, email, password_hash, status, created_at, updated_at)
            VALUES
            (:id, :email, 'test-argon2-placeholder',
             'active', :now, :now)
        """),
        {
            "id": str(user_id),
            "email": f"rls-{user_id}@example.test",
            "now": now,
        },
    )


def _insert_owned_row(
    connection,
    table: str,
    user_id: uuid.UUID,
    now: datetime,
) -> None:
    params = {
        "id": str(uuid.uuid4()),
        "user_id": str(user_id),
        "now": now,
        "purposes": json.dumps(["personal_health_record"]),
        "notice_hash": "a" * 64,
        "snapshot": json.dumps({"synthetic": True}),
    }
    connection.execute(text(INSERTS[table]), params)


@pytest.mark.parametrize("table", TABLES)
def test_all_protected_tables_enforce_read_insert_update_and_delete_isolation(table):
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    user_a, user_b, user_c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    now = datetime.now(timezone.utc)

    try:
        # Usuarios sintéticos de prueba. La tabla users no tiene RLS.
        with engine.begin() as connection:
            for user_id in (user_a, user_b, user_c):
                _insert_user(connection, user_id, now)

        # Cada usuario crea su propio registro bajo su contexto RLS.
        for user_id in (user_a, user_b):
            with engine.begin() as connection:
                _set_user(connection, user_id)
                _insert_owned_row(connection, table, user_id, now)

        # SELECT sin filtro explícito de propietario: RLS debe aislar filas.
        for user_id in (user_a, user_b):
            with engine.begin() as connection:
                _set_user(connection, user_id)
                visible = connection.execute(
                    text(f"SELECT user_id FROM {table} ORDER BY user_id")
                ).scalars().all()
                assert [str(value) for value in visible] == [str(user_id)]

        # WITH CHECK debe impedir insertar a nombre de otro usuario.
        with pytest.raises(DBAPIError) as denied_insert:
            with engine.begin() as connection:
                _set_user(connection, user_a)
                _insert_owned_row(connection, table, user_c, now)

        assert getattr(denied_insert.value.orig, "sqlstate", None) == "42501"

        # USING debe impedir modificar registros de otro propietario.
        with engine.begin() as connection:
            _set_user(connection, user_a)
            result = connection.execute(
                text(
                    f"UPDATE {table} SET user_id = :destination "
                    "WHERE user_id = :target"
                ),
                {"destination": str(user_c), "target": str(user_b)},
            )
            assert result.rowcount == 0

        # WITH CHECK debe impedir transferir un registro propio a otro usuario.
        with pytest.raises(DBAPIError) as denied_update:
            with engine.begin() as connection:
                _set_user(connection, user_a)
                connection.execute(
                    text(
                        f"UPDATE {table} SET user_id = :destination "
                        "WHERE user_id = :actor"
                    ),
                    {"destination": str(user_c), "actor": str(user_a)},
                )

        assert getattr(denied_update.value.orig, "sqlstate", None) == "42501"

        # USING debe impedir eliminar registros de otro propietario.
        with engine.begin() as connection:
            _set_user(connection, user_a)
            result = connection.execute(
                text(f"DELETE FROM {table} WHERE user_id = :target"),
                {"target": str(user_b)},
            )
            assert result.rowcount == 0

    finally:
        # Limpiar únicamente las filas sintéticas creadas por esta prueba.
        for user_id in (user_a, user_b, user_c):
            with engine.begin() as connection:
                _set_user(connection, user_id)
                for protected_table in TABLES:
                    connection.execute(
                        text(
                            f"DELETE FROM {protected_table} "
                            "WHERE user_id = :user_id"
                        ),
                        {"user_id": str(user_id)},
                    )

        with engine.begin() as connection:
            connection.execute(
                text("DELETE FROM users WHERE id IN (:a, :b, :c)"),
                {
                    "a": str(user_a),
                    "b": str(user_b),
                    "c": str(user_c),
                },
            )
        engine.dispose()


def test_transaction_local_user_context_does_not_leak_between_transactions():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    user_id = uuid.uuid4()
    now = datetime.now(timezone.utc)

    try:
        with engine.connect() as connection:
            with connection.begin():
                _insert_user(connection, user_id, now)
                _set_user(connection, user_id)
                _insert_owned_row(connection, "observations", user_id, now)

            # El contexto se establece en una transacción y permite ver la fila.
            with connection.begin():
                _set_user(connection, user_id)
                visible = connection.execute(
                    text("SELECT count(*) FROM observations")
                ).scalar_one()
                assert visible == 1

            # En una nueva transacción, SET LOCAL ya debe haberse reiniciado.
            with connection.begin():
                visible = connection.execute(
                    text("SELECT count(*) FROM observations")
                ).scalar_one()
                assert visible == 0

            # Limpieza del registro sintético.
            with connection.begin():
                _set_user(connection, user_id)
                connection.execute(
                    text("DELETE FROM observations WHERE user_id = :user_id"),
                    {"user_id": str(user_id)},
                )

            with connection.begin():
                connection.execute(
                    text("DELETE FROM users WHERE id = :user_id"),
                    {"user_id": str(user_id)},
                )
    finally:
        engine.dispose()
