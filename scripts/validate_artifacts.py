from __future__ import annotations

from pathlib import Path
import re
import sys

import yaml

ROOT = Path(__file__).resolve().parents[1]
REQUIRED_PATHS = {
    "/auth/privacy-notice": {"get"},
    "/auth/health-data-notice": {"get"},
    "/auth/register": {"post"},
    "/auth/verify-email": {"post"},
    "/auth/login": {"post"},
    "/auth/refresh": {"post"},
    "/auth/logout": {"post"},
    "/me/profile": {"get", "put"},
    "/me/observations": {"get", "post"},
}
FORBIDDEN_ROUTE_TERMS = ("risk-assessments", "clinical-alerts", "triage", "prescriptions")
PROTECTED_TABLES = {
    "consent_events", "user_profiles", "health_conditions",
    "cardiovascular_events", "observations", "audit_events",
}


def load_yaml(path: Path, failures: list[str]) -> dict | None:
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            failures.append(f"{path.relative_to(ROOT)}: YAML root must be a mapping")
            return None
        return data
    except Exception as exc:  # noqa: BLE001
        failures.append(f"{path.relative_to(ROOT)}: {exc}")
        return None


def walk_refs(value, path: str = "$"):
    if isinstance(value, dict):
        if "$ref" in value:
            yield path, value["$ref"]
        for key, child in value.items():
            yield from walk_refs(child, f"{path}.{key}")
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from walk_refs(child, f"{path}[{index}]")


def resolve_local_ref(document: dict, ref: str):
    if not ref.startswith("#/"):
        return None
    node = document
    for raw_part in ref[2:].split("/"):
        part = raw_part.replace("~1", "/").replace("~0", "~")
        if not isinstance(node, dict) or part not in node:
            return None
        node = node[part]
    return node


def main() -> int:
    failures: list[str] = []
    openapi_path = ROOT / "docs/architecture/api/openapi.yaml"
    compose_path = ROOT / "docker-compose.yml"
    render_path = ROOT / "render.yaml"
    openapi = load_yaml(openapi_path, failures)
    compose = load_yaml(compose_path, failures)
    render = load_yaml(render_path, failures)

    if openapi is not None:
        if openapi.get("openapi") != "3.1.0":
            failures.append("OpenAPI version must be 3.1.0")
        paths = openapi.get("paths", {})
        if not isinstance(paths, dict) or not paths:
            failures.append("OpenAPI document has no paths mapping")
            paths = {}
        for route, methods in REQUIRED_PATHS.items():
            actual = paths.get(route)
            if not isinstance(actual, dict):
                failures.append(f"Required OpenAPI route absent: {route}")
                continue
            missing = methods - {method.lower() for method in actual}
            if missing:
                failures.append(f"{route} missing methods: {sorted(missing)}")
        forbidden = sorted(
            route for route in paths
            if any(term in route.lower() for term in FORBIDDEN_ROUTE_TERMS)
        )
        if forbidden:
            failures.append(f"Clinical routes are not enabled in Increment 1: {forbidden}")
        for location, ref in walk_refs(openapi):
            if isinstance(ref, str) and ref.startswith("#/") and resolve_local_ref(openapi, ref) is None:
                failures.append(f"Broken OpenAPI local reference at {location}: {ref}")
        schemas = openapi.get("components", {}).get("schemas", {})
        profile_output = schemas.get("ProfileOutput", {})
        if profile_output.get("additionalProperties") is not False:
            failures.append("ProfileOutput must reject unknown response/request properties")
        if "allOf" in profile_output:
            failures.append("ProfileOutput must not extend ProfileInput with restrictive additionalProperties")
        observation_output = schemas.get("Observation", {}).get("properties", {}).get("value", {})
        if observation_output.get("type") != "string":
            failures.append("Observation.value must document the API's decimal-string representation")
        for schema_name in ("EventInput", "ConditionInput", "ObservationInput", "Observation"):
            source_schema = schemas.get(schema_name, {}).get("properties", {}).get("source", {})
            description = str(source_schema.get("description", "")).lower()
            if "not independently" not in description and "no se verifica" not in description:
                failures.append(f"{schema_name}.source must state that provenance is not independently verified")

    if compose is not None:
        services = compose.get("services", {})
        for service in ("db", "backend", "frontend", "redis", "mailpit"):
            if service not in services:
                failures.append(f"docker-compose.yml missing service: {service}")
        backend = services.get("backend", {})
        if not backend.get("depends_on"):
            failures.append("Backend must declare startup dependencies/health ordering")

    if render is not None:
        services = render.get("services", [])
        preprod = next((item for item in services if item.get("name") == "psiquikam-risk-api-preprod"), None)
        if preprod is None:
            failures.append("Render Blueprint must define the private preproduction API")
        else:
            if preprod.get("runtime") != "docker" or preprod.get("rootDir") != "backend":
                failures.append("Render preproduction API must build the backend Docker context")
            if preprod.get("preDeployCommand") not in (None, "alembic upgrade head"):
                failures.append("Render preDeployCommand, when present, must only run Alembic migrations")
            if preprod.get("autoDeployTrigger") != "off":
                failures.append("Render preproduction auto-deploy must remain disabled until manually approved")
            env = {item.get("key"): item.get("value") for item in preprod.get("envVars", [])}
            if env.get("APP_ENV") != "development" or env.get("ALLOW_SYNTHETIC_HEALTH_DATA") != "true":
                failures.append("Render Blueprint must remain in synthetic-data preproduction mode")
            required_false = (
                "PRIVACY_NOTICE_APPROVED", "PRODUCTION_RELEASE_APPROVED",
                "RIGHTS_WORKFLOW_IMPLEMENTED", "RETENTION_POLICY_APPROVED",
                "PROCESSORS_AND_LOCATION_APPROVED", "INCIDENT_RESPONSE_APPROVED",
                "REGULATORY_REVIEW_APPROVED", "SECURITY_ASSESSMENT_APPROVED",
                "BACKUP_RECOVERY_TESTED",
            )
            for key in required_false:
                if env.get(key) != "false":
                    failures.append(f"Render preproduction must keep {key}=false")

    vercel_path = ROOT / "frontend/vercel.json"
    try:
        import json
        vercel = json.loads(vercel_path.read_text(encoding="utf-8"))
        api_headers = next((item for item in vercel.get("headers", []) if item.get("source") == "/api/(.*)"), None)
        if api_headers is None or not any(h.get("key") == "Cache-Control" and "no-store" in h.get("value", "") for h in api_headers.get("headers", [])):
            failures.append("Vercel API routes must disable caching")
    except Exception as exc:  # noqa: BLE001
        failures.append(f"frontend/vercel.json: {exc}")

    gateway_path = ROOT / "frontend/api/[...path].js"
    gateway = gateway_path.read_text(encoding="utf-8") if gateway_path.exists() else ""
    for marker in ("BACKEND_ORIGIN", "PSIQUIKAM_BACKEND_PROXY_SECRET", "x-psiquikam-proxy-key", "https:"):
        if marker not in gateway:
            failures.append(f"Vercel API gateway is missing required control: {marker}")

    entrypoint_path = ROOT / "backend/entrypoint.sh"
    entrypoint = entrypoint_path.read_text(encoding="utf-8") if entrypoint_path.exists() else ""
    if 'APP_PORT="${PORT:-5000}"' not in entrypoint:
        failures.append("Backend entrypoint must listen on the Render-provided PORT")
    if "alembic upgrade head" not in entrypoint:
        failures.append("Backend entrypoint must apply Alembic migrations before serving (Render Free has no preDeployCommand)")

    srs_path = ROOT / "docs/requirements/SRS_v0.5.md"
    if not srs_path.exists():
        failures.append("SRS v0.5 baseline document is missing")
    else:
        srs_text = srs_path.read_text(encoding="utf-8")
        for marker in ("BR-016", "NFR-DAT-001", "procedencia declarada por el titular; no verificada"):
            if marker.lower() not in srs_text.lower():
                failures.append(f"SRS provenance control missing: {marker}")

    role_script_path = ROOT / "database/init-app-role.sh"
    role_script = role_script_path.read_text(encoding="utf-8") if role_script_path.exists() else ""
    for required in ("NOSUPERUSER", "NOBYPASSRLS"):
        if required not in role_script:
            failures.append(f"Application-role bootstrap must include {required}")

    migration_files = sorted((ROOT / "backend/migrations/versions").glob("*.py"))
    migration_text = "\n".join(path.read_text(encoding="utf-8") for path in migration_files)
    for required in ("ENABLE ROW LEVEL SECURITY", "FORCE ROW LEVEL SECURITY"):
        if required not in migration_text:
            failures.append(f"Database migrations must include {required}")
    for table in PROTECTED_TABLES:
        if table not in migration_text:
            failures.append(f"Protected table not found in migrations: {table}")

    service_worker_path = ROOT / "frontend/public/sw.js"
    service_worker = service_worker_path.read_text(encoding="utf-8") if service_worker_path.exists() else ""
    if "url.pathname.startsWith('/api/')" not in service_worker:
        failures.append("PWA service worker must not intercept/cache API routes")
    if "url.pathname.startsWith('/health/')" not in service_worker:
        failures.append("PWA service worker must not intercept/cache health endpoints")

    if (ROOT / ".env").exists():
        failures.append("A local .env file must not be included in the repository artifact")
    if not (ROOT / ".env.example").exists():
        failures.append(".env.example is required")

    if failures:
        for failure in failures:
            print(f"FAIL: {failure}")
        return 1

    print(
        "Artifact validation passed: OpenAPI local references and required routes; "
        "Compose services; Render synthetic-preproduction gates; Vercel no-store/API gateway; "
        "Render PORT binding; restricted PostgreSQL role; forced RLS declarations; "
        "PWA API-cache exclusions; and repository secret hygiene."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
