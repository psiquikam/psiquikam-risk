from dataclasses import replace

import pytest

from app.config import Settings


def test_development_settings_have_separate_nonproduction_notices():
    settings = Settings.from_env()
    settings.validate()
    assert settings.account_privacy_notice_version.startswith("DEV-")
    assert settings.health_data_consent_version.startswith("DEV-")
    assert settings.account_privacy_notice_text != settings.health_data_consent_text


def test_production_settings_fail_closed_without_release_approvals():
    development = Settings.from_env()
    production = replace(development, app_env="production", proxy_shared_secret="p" * 48)
    with pytest.raises(RuntimeError):
        production.validate()


def test_production_settings_reject_synthetic_data_mode(monkeypatch):
    monkeypatch.setenv("APP_DB_PASSWORD", "c" * 48)
    monkeypatch.setenv("POSTGRES_ADMIN_PASSWORD", "d" * 48)
    development = Settings.from_env()
    production = replace(
        development,
        app_env="production",
        proxy_shared_secret="p" * 48,
        app_secret_key="a" * 48,
        jwt_secret_key="b" * 48,
        database_url="postgresql+psycopg://psiquikam_app:" + "e" * 48 + "@db:5432/app",
        public_base_url="https://app.example.org",
        mail_host="smtp.example.org",
        mail_use_tls=True,
        cookie_secure=True,
        privacy_notice_approved=True,
        account_privacy_notice_version="2026-11-v1",
        health_data_consent_version="2026-11-v1",
        data_controller_name="Responsable Institucional",
        privacy_contact="privacidad@example.org",
        production_release_approved=True,
        rights_workflow_implemented=True,
        retention_policy_approved=True,
        processors_and_location_approved=True,
        incident_response_approved=True,
        regulatory_review_approved=True,
        security_assessment_approved=True,
        backup_recovery_tested=True,
        account_privacy_notice_text=("Aviso completo. Responsable Institucional. privacidad@example.org. " * 8),
        health_data_consent_text=("Autorización de salud opcional. Responsable Institucional. privacidad@example.org. " * 8),
        allow_synthetic_health_data=True,
    )
    with pytest.raises(RuntimeError, match="ALLOW_SYNTHETIC_HEALTH_DATA"):
        production.validate()


def test_production_runtime_does_not_require_database_admin_secrets(monkeypatch):
    monkeypatch.delenv("APP_DB_PASSWORD", raising=False)
    monkeypatch.delenv("POSTGRES_ADMIN_PASSWORD", raising=False)
    development = Settings.from_env()
    production = replace(
        development,
        app_env="production",
        proxy_shared_secret="p" * 48,
        app_secret_key="a" * 48,
        jwt_secret_key="b" * 48,
        database_url="postgresql+psycopg://psiquikam_app:" + "e" * 48 + "@db:5432/app",
        public_base_url="https://app.example.org",
        mail_host="smtp.example.org",
        mail_use_tls=True,
        cookie_secure=True,
        privacy_notice_approved=True,
        account_privacy_notice_version="2026-11-v1",
        health_data_consent_version="2026-11-v1",
        data_controller_name="Responsable Institucional",
        privacy_contact="privacidad@example.org",
        production_release_approved=True,
        rights_workflow_implemented=True,
        retention_policy_approved=True,
        processors_and_location_approved=True,
        incident_response_approved=True,
        regulatory_review_approved=True,
        security_assessment_approved=True,
        backup_recovery_tested=True,
        account_privacy_notice_text=("Aviso completo. Responsable Institucional. privacidad@example.org. " * 8),
        health_data_consent_text=("Autorización de salud opcional. Responsable Institucional. privacidad@example.org. " * 8),
        allow_synthetic_health_data=False,
    )
    production.validate()


def test_proxy_shared_secret_must_not_be_short_when_configured():
    development = Settings.from_env()
    invalid = replace(development, proxy_shared_secret="too-short")
    with pytest.raises(RuntimeError, match="PROXY_SHARED_SECRET"):
        invalid.validate()


def test_production_requires_proxy_gateway_secret():
    development = Settings.from_env()
    production = replace(
        development,
        app_env="production",
        app_secret_key="a" * 48,
        jwt_secret_key="b" * 48,
        database_url="postgresql+psycopg://psiquikam_app:" + "e" * 48 + "@db:5432/app",
        public_base_url="https://app.example.org",
        mail_host="smtp.example.org",
        mail_use_tls=True,
        cookie_secure=True,
        proxy_shared_secret="",
    )
    with pytest.raises(RuntimeError, match="PROXY_SHARED_SECRET"):
        production.validate()
