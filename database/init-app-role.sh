#!/bin/sh
set -eu

# Configures separate database roles on first initialization and on later starts.
# The script is also invoked by the one-shot db-roles service to migrate an
# existing persistent volume away from the old application-owned schema.
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"
: "${MIGRATOR_DB_PASSWORD:?MIGRATOR_DB_PASSWORD is required}"

if [ "${#MIGRATOR_DB_PASSWORD}" -lt 32 ]; then
    echo "MIGRATOR_DB_PASSWORD must contain at least 32 characters" >&2
    exit 1
fi
case "$MIGRATOR_DB_PASSWORD" in
    *[!A-Za-z0-9_-]*)
        echo "MIGRATOR_DB_PASSWORD must be URL-safe (letters, digits, underscore, hyphen)" >&2
        exit 1
        ;;
    *replace-with*|*change-this*|*placeholder*)
        echo "MIGRATOR_DB_PASSWORD must not be a template placeholder" >&2
        exit 1
        ;;
esac
admin_password="${POSTGRES_ADMIN_PASSWORD:-${POSTGRES_PASSWORD:-}}"
if [ "$APP_DB_PASSWORD" = "$MIGRATOR_DB_PASSWORD" ]; then
    echo "APP_DB_PASSWORD and MIGRATOR_DB_PASSWORD must be different" >&2
    exit 1
fi
if [ -n "$admin_password" ] && {
    [ "$APP_DB_PASSWORD" = "$admin_password" ] || [ "$MIGRATOR_DB_PASSWORD" = "$admin_password" ];
}; then
    echo "Application, migrator and PostgreSQL administrator passwords must be different" >&2
    exit 1
fi
if [ "${APP_ENV:-development}" = "production" ]; then
    if [ "${#APP_DB_PASSWORD}" -lt 32 ] || [ "${#admin_password}" -lt 32 ]; then
        echo "Production database passwords must contain at least 32 characters" >&2
        exit 1
    fi
    case "$APP_DB_PASSWORD:$admin_password" in
        *local_app_db_password_change*|*local_pg_admin_password_change*|*change-this*|*replace-with*|*placeholder*)
            echo "Production database passwords must not use development placeholders" >&2
            exit 1
            ;;
    esac
fi
if [ -n "$admin_password" ]; then
    export PGPASSWORD="$admin_password"
fi

psql -v ON_ERROR_STOP=1 \
    --username "${POSTGRES_USER:-postgres}" \
    --dbname "${POSTGRES_DB:-psiquikam_risk}" \
    --set=app_db_password="$APP_DB_PASSWORD" \
    --set=migrator_db_password="$MIGRATOR_DB_PASSWORD" <<'SQL'
SELECT format(
    'CREATE ROLE psiquikam_migrator LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
    :'migrator_db_password'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'psiquikam_migrator')
\gexec

SELECT format(
    'ALTER ROLE psiquikam_migrator WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
    :'migrator_db_password'
)
\gexec

SELECT format(
    'CREATE ROLE psiquikam_app LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
    :'app_db_password'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'psiquikam_app')
\gexec

SELECT format(
    'ALTER ROLE psiquikam_app WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
    :'app_db_password'
)
\gexec

-- Transfer any objects owned by the previous application role to the migrator.
-- This is what makes the script safe for the already-existing local volume.
SELECT format(
    'GRANT CREATE ON DATABASE %I TO psiquikam_migrator',
    current_database()
)
\gexec
REASSIGN OWNED BY psiquikam_app TO psiquikam_migrator;
ALTER SCHEMA public OWNER TO psiquikam_migrator;
SELECT format(
    'REVOKE CREATE ON DATABASE %I FROM psiquikam_migrator',
    current_database()
)
\gexec

SELECT format(
    'GRANT CONNECT ON DATABASE %I TO psiquikam_app, psiquikam_migrator',
    current_database()
)
\gexec
SELECT format(
    'REVOKE CREATE ON DATABASE %I FROM psiquikam_app',
    current_database()
)
\gexec

REVOKE ALL PRIVILEGES ON SCHEMA public FROM psiquikam_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO psiquikam_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO psiquikam_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO psiquikam_app;

ALTER DEFAULT PRIVILEGES FOR ROLE psiquikam_migrator IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO psiquikam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE psiquikam_migrator IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO psiquikam_app;

DO $$
BEGIN
    IF to_regclass('public.alembic_version') IS NOT NULL THEN
        EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public.alembic_version FROM psiquikam_app';
    END IF;
END
$$;
SQL
