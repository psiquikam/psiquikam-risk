from dataclasses import replace

from app import create_app
from app.config import Settings


def _gateway_app():
    settings = replace(
        Settings.from_env(),
        app_env="development",
        database_url="sqlite+pysqlite:///:memory:",
        redis_url="memory://",
        proxy_shared_secret="gateway-test-secret-" + "x" * 40,
    )
    return create_app(settings)


def test_api_gateway_rejects_direct_requests_without_shared_secret():
    client = _gateway_app().test_client()

    response = client.get("/api/v1/auth/privacy-notice")

    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"


def test_api_gateway_accepts_requests_with_shared_secret():
    app = _gateway_app()
    client = app.test_client()

    response = client.get(
        "/api/v1/auth/privacy-notice",
        headers={"X-Psiquikam-Proxy-Key": app.config["PSIQUIKAM_SETTINGS"].proxy_shared_secret},
    )

    assert response.status_code == 200
    assert "version" in response.get_json()
