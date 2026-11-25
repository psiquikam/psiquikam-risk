from __future__ import annotations

import hashlib
from flask import current_app


def account_privacy_notice() -> tuple[str, str, str]:
    settings = current_app.config["PSIQUIKAM_SETTINGS"]
    text = settings.account_privacy_notice_text
    version = settings.account_privacy_notice_version
    return version, text, hashlib.sha256(text.encode("utf-8")).hexdigest()


def health_data_notice() -> tuple[str, str, str]:
    settings = current_app.config["PSIQUIKAM_SETTINGS"]
    text = settings.health_data_consent_text
    version = settings.health_data_consent_version
    return version, text, hashlib.sha256(text.encode("utf-8")).hexdigest()
