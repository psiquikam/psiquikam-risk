from logging.config import fileConfig
import os

from alembic import context
from sqlalchemy import engine_from_config, pool, text
from sqlalchemy.engine import make_url

from app.models import Base

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

migration_database_url = os.getenv("MIGRATOR_DATABASE_URL", "").strip()
if not migration_database_url:
    raise RuntimeError(
        "MIGRATOR_DATABASE_URL es obligatoria: Alembic no debe ejecutarse con el rol de la aplicación"
    )

migration_url = make_url(migration_database_url)
if migration_url.drivername != "postgresql+psycopg" or migration_url.username != "psiquikam_migrator":
    raise RuntimeError("MIGRATOR_DATABASE_URL debe utilizar PostgreSQL y el rol psiquikam_migrator")
if not migration_url.password or len(migration_url.password) < 32:
    raise RuntimeError("La contraseña del rol psiquikam_migrator debe tener al menos 32 caracteres")

config.set_main_option("sqlalchemy.url", migration_database_url.replace("%", "%%"))
target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=migration_database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()
            if connection.dialect.name == "postgresql":
                # The application never needs to read or modify Alembic's schema ledger.
                connection.execute(
                    text("REVOKE ALL PRIVILEGES ON TABLE public.alembic_version FROM psiquikam_app")
                )


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
