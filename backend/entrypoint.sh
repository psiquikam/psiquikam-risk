#!/bin/sh
set -eu

# Render supplies PORT (10000 by default); local Compose keeps port 5000.
APP_PORT="${PORT:-5000}"

# MIGRATOR_DATABASE_URL is provided only to Render's one-shot pre-deploy
# command. It must not be inherited by the long-running Gunicorn workers.
unset MIGRATOR_DATABASE_URL MIGRATOR_DB_PASSWORD || true

exec gunicorn --bind "0.0.0.0:${APP_PORT}" --workers 2 --threads 4 --timeout 30 --access-logfile - --access-logformat '%(h)s %(m)s %(U)s %(s)s %(B)s' --error-logfile - wsgi:app
