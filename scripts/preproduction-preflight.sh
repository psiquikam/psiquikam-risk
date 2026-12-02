#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "=== PSIQUIKAM RISK 0.6.0-dev | PREPRODUCTION PREFLIGHT ==="

echo "[1/5] Python syntax"
python -m compileall -q backend/app backend/tests

echo "[2/5] Vercel API gateway syntax (si Node está instalado localmente)"
if command -v node >/dev/null 2>&1; then
  node --check 'frontend/api/[...path].js'
else
  echo "Node no está instalado en el host; el build Docker de frontend validará el bundle."
fi

echo "[3/5] Compose configuration"
docker compose config --quiet

echo "[4/5] Backend build and full automated API tests"
docker compose --profile testing build backend test
docker compose --profile testing run --rm test

echo "[5/5] Full local Docker build"
docker compose build

echo "=== PREFLIGHT PASSED ==="
echo "This validates the local candidate, not a production release or clinical approval."
