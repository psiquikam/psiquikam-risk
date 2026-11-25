from __future__ import annotations

import smtplib
from email.message import EmailMessage

from flask import current_app
from sqlalchemy.orm import Session
from sqlalchemy import text

from .models import AuditEvent


def send_action_email(recipient: str, subject: str, text_body: str) -> None:
    settings = current_app.config["PSIQUIKAM_SETTINGS"]
    message = EmailMessage()
    message["From"] = settings.mail_from
    message["To"] = recipient
    message["Subject"] = subject
    message.set_content(text_body)
    with smtplib.SMTP(settings.mail_host, settings.mail_port, timeout=5) as smtp:
        if settings.mail_use_tls:
            smtp.starttls()
        if settings.mail_username:
            smtp.login(settings.mail_username, settings.mail_password)
        smtp.send_message(message)


def record_audit(db: Session, user_id, action: str, resource_type: str, resource_id: str | None = None, outcome: str = "success", safe_details: dict | None = None) -> None:
    if user_id is not None and db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(user_id)})
    db.add(AuditEvent(
        user_id=user_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        outcome=outcome,
        safe_details=safe_details or {},
    ))
