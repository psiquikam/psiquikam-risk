#!/usr/bin/env python3
"""Create local, ignored PostgreSQL migrator secrets without printing them."""
from __future__ import annotations

import re
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGETS = (".env.migrate", ".env.test.migrate")


def _read_secret(path: Path) -> str | None:
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("MIGRATOR_DB_PASSWORD="):
            return line.partition("=")[2].strip().strip("\"'")
    return None


def main() -> None:
    for filename in TARGETS:
        target = ROOT / filename
        if target.exists():
            password = _read_secret(target)
            if (
                password is None
                or len(password) < 32
                or re.fullmatch(r"[A-Za-z0-9_-]+", password) is None
                or any(marker in password.lower() for marker in ("replace-with", "change-this", "placeholder"))
            ):
                raise SystemExit(
                    f"ERROR: {filename} existe, pero MIGRATOR_DB_PASSWORD no es válido. "
                    "No se sobrescribió el archivo; corrige el secreto manualmente."
                )
            print(f"Conservado: {filename} (secreto válido; no se sobrescribió)")
            continue
        password = secrets.token_urlsafe(48)
        target.write_text(f"MIGRATOR_DB_PASSWORD={password}\n", encoding="utf-8")
        try:
            target.chmod(0o600)
        except OSError:
            pass
        print(f"Creado: {filename} (secreto generado; valor no mostrado)")

    print("Listo. Los dos archivos están excluidos por .gitignore.")


if __name__ == "__main__":
    main()
