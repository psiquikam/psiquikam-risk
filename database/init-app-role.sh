#!/bin/sh
set -eu

# The application must never connect as a PostgreSQL superuser. This role is
# deliberately NOSUPERUSER and NOBYPASSRLS so FORCE ROW LEVEL SECURITY applies.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=app_db_password="$APP_DB_PASSWORD" <<'SQL'
SELECT format(
  'CREATE ROLE psiquikam_app LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
  :'app_db_password'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'psiquikam_app')
\gexec

SELECT format('ALTER ROLE psiquikam_app PASSWORD %L NOSUPERUSER NOBYPASSRLS', :'app_db_password')
\gexec
GRANT CONNECT, CREATE ON DATABASE psiquikam_risk TO psiquikam_app;
ALTER SCHEMA public OWNER TO psiquikam_app;
GRANT ALL ON SCHEMA public TO psiquikam_app;
SQL
