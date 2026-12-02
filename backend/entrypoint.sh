#!/bin/sh
set -eu

# Render supplies PORT (10000 by default); local Compose keeps port 5000.
APP_PORT="${PORT:-5000}"

# Render Free does not provide a pre-deploy command. Run migrations at startup
# when the dedicated migration URL is configured. Alembic consumes
# MIGRATOR_DATABASE_URL; expose it as DATABASE_URL too for Alembic setups
# that read the conventional variable. The app keeps its own DATABASE_URL.
if [ -n "${MIGRATOR_DATABASE_URL:-}" ]; then
  DATABASE_URL="$MIGRATOR_DATABASE_URL" alembic upgrade head
fi

# The migration credential must not be inherited by the long-running workers.
unset MIGRATOR_DATABASE_URL MIGRATOR_DB_PASSWORD || true

exec gunicorn --bind "0.0.0.0:${APP_PORT}" --workers 2 --threads 4 --timeout 30 --access-logfile - --access-logformat '%(h)s %(m)s %(U)s %(s)s %(B)s' --error-logfile - wsgi:app
