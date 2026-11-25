#!/bin/sh
set -eu
alembic upgrade head
exec gunicorn --bind 0.0.0.0:5000 --workers 2 --threads 4 --timeout 30 --access-logfile - --access-logformat '%(h)s %(m)s %(U)s %(s)s %(B)s' --error-logfile - wsgi:app
