from app.config import Settings


def test_account_and_health_notice_have_independent_versions_and_texts():
    settings = Settings.from_env()
    assert settings.account_privacy_notice_version != settings.health_data_consent_version
    assert settings.account_privacy_notice_text != settings.health_data_consent_text
    assert "no autoriza el tratamiento de datos de salud" in settings.account_privacy_notice_text.lower()
    assert "opcional" in settings.health_data_consent_text.lower()
    assert "retirar" in settings.health_data_consent_text.lower()
