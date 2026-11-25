from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt
from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from ..extensions import limiter
from ..models import AuthSession, ConsentEvent, EmailActionToken, User
from ..notices import account_privacy_notice, health_data_notice
from ..security import (
    create_access_token,
    hash_password,
    hash_secret,
    new_csrf_token,
    new_opaque_token,
    verify_password,
)
from ..services import record_audit, send_action_email
from .common import api_error, require_auth, require_csrf


auth_bp = Blueprint("auth", __name__)
REFRESH_COOKIE = "refresh_token"
CSRF_COOKIE = "csrf_token"


def _settings():
    return current_app.config["PSIQUIKAM_SETTINGS"]


def _set_session_cookies(response, refresh_token: str, csrf_token: str):
    settings = _settings()
    common = {
        "secure": settings.cookie_secure,
        "samesite": settings.cookie_samesite,
    }
    response.set_cookie(
        REFRESH_COOKIE,
        refresh_token,
        max_age=settings.refresh_token_days * 24 * 60 * 60,
        httponly=True,
        path="/api/v1/auth",
        **common,
    )
    response.set_cookie(
        CSRF_COOKIE,
        csrf_token,
        max_age=settings.refresh_token_days * 24 * 60 * 60,
        httponly=False,
        path="/",
        **common,
    )
    return response


def _clear_session_cookies(response):
    settings = _settings()
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth", secure=settings.cookie_secure, httponly=True, samesite=settings.cookie_samesite)
    response.delete_cookie(CSRF_COOKIE, path="/", secure=settings.cookie_secure, httponly=False, samesite=settings.cookie_samesite)
    return response


def _make_action_token(user: User, purpose: str, minutes: int) -> str:
    raw = new_opaque_token()
    token = EmailActionToken(
        user_id=user.id,
        token_hash=hash_secret(raw),
        purpose=purpose,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=minutes),
    )
    g.db.add(token)
    return raw


def _send_action_link(user: User, raw: str, purpose: str):
    if purpose == "verify_email":
        link = f"{_settings().public_base_url}/verify-email#token={raw}"
        subject = "Verificación de cuenta - Psiquikam Risk"
        instructions = "Confirme la dirección de correo mediante el siguiente enlace:"
    else:
        link = f"{_settings().public_base_url}/reset-password#token={raw}"
        subject = "Restablecimiento de contraseña - Psiquikam Risk"
        instructions = "Use el siguiente enlace para restablecer la contraseña:"
    send_action_email(user.email, subject, f"{instructions}\n\n{link}\n\nEl enlace es de un solo uso y tiene vigencia limitada. Si no solicitó esta operación, ignore este mensaje.")



@auth_bp.get("/privacy-notice")
def privacy_notice():
    settings = _settings()
    version, text, digest = account_privacy_notice()
    return jsonify(version=version, text=text, sha256=digest, approved_for_production=settings.privacy_notice_approved), 200


@auth_bp.get("/health-data-notice")
def public_health_data_notice():
    settings = _settings()
    version, text, digest = health_data_notice()
    return jsonify(version=version, text=text, sha256=digest, approved_for_production=settings.privacy_notice_approved), 200

@auth_bp.post("/register")
@limiter.limit("5 per hour")
def register():
    payload = request.get_json(silent=True) or {}
    if payload.get("account_notice_accepted") is not True:
        return api_error(400, "account_notice_required", "Debe aceptar el aviso de tratamiento de datos para crear una cuenta")
    try:
        from ..domain.validation import normalise_email
        email = normalise_email(payload.get("email"))
        password = payload.get("password")
        if payload.get("adult_attested") is not True:
            return api_error(400, "adult_attestation_required", "El registro está limitado a personas adultas")
        password_hash = hash_password(password)
    except ValueError as exc:
        return api_error(400, "invalid_registration", str(exc))

    db = g.db
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        return jsonify(message="Si los datos permiten crear una cuenta, se enviarán instrucciones al correo registrado"), 202

    user = User(email=email, password_hash=password_hash, adult_attested_at=datetime.now(timezone.utc))
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return jsonify(message="Si los datos permiten crear una cuenta, se enviarán instrucciones al correo registrado"), 202

    notice_version, _notice_text, notice_hash = account_privacy_notice()
    from sqlalchemy import text as sql_text
    db.execute(sql_text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(user.id)})
    db.add(ConsentEvent(user_id=user.id, scope="account", action="granted", notice_version=notice_version, purposes=["account_management", "authentication", "security"], explicit=True, notice_sha256=notice_hash))
    raw = _make_action_token(user, "verify_email", 30)
    record_audit(db, user.id, "account.registered", "user", str(user.id))
    try:
        _send_action_link(user, raw, "verify_email")
    except Exception:
        current_app.logger.exception("Verification email could not be delivered")
        g.rollback_request = True
        return api_error(503, "email_delivery_unavailable", "No fue posible enviar el correo de verificación")
    return jsonify(message="Se enviaron instrucciones de verificación al correo registrado"), 202


@auth_bp.post("/verify-email")
@limiter.limit("10 per hour")
def verify_email_link():
    payload = request.get_json(silent=True) or {}
    raw = payload.get("token", "")
    if len(raw) < 32 or len(raw) > 256:
        return api_error(400, "invalid_action_token", "El enlace no es válido")
    db = g.db
    action = db.scalar(select(EmailActionToken).where(
        EmailActionToken.token_hash == hash_secret(raw),
        EmailActionToken.purpose == "verify_email",
        EmailActionToken.consumed_at.is_(None),
    ).with_for_update())
    now = datetime.now(timezone.utc)
    if action is None or action.expires_at.replace(tzinfo=timezone.utc) < now:
        return api_error(400, "expired_action_token", "El enlace no es válido o ha expirado")
    user = db.get(User, action.user_id)
    if user is None or user.status == "disabled":
        return api_error(400, "invalid_action_token", "El enlace no es válido")
    action.consumed_at = now
    user.status = "active"
    user.email_verified_at = now
    record_audit(db, user.id, "account.email_verified", "user", str(user.id))
    return jsonify(message="La dirección de correo fue verificada. Ya es posible iniciar sesión."), 200


@auth_bp.post("/login")
@limiter.limit("10 per minute")
def login():
    payload = request.get_json(silent=True) or {}
    try:
        from ..domain.validation import normalise_email
        email = normalise_email(payload.get("email"))
    except ValueError:
        return api_error(400, "invalid_credentials", "Correo o contraseña no válidos")
    password = payload.get("password", "")
    user = g.db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(user.password_hash, password):
        return api_error(401, "invalid_credentials", "Correo o contraseña no válidos")
    if user.status != "active":
        return api_error(403, "email_verification_required", "Debe verificarse la dirección de correo antes de iniciar sesión")

    settings = _settings()
    refresh = new_opaque_token()
    csrf = new_csrf_token()
    session = AuthSession(
        user_id=user.id,
        refresh_token_hash=hash_secret(refresh),
        csrf_token_hash=hash_secret(csrf),
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days),
    )
    g.db.add(session)
    g.db.flush()
    access = create_access_token(user.id, session.id, settings.jwt_secret_key, settings.access_token_minutes)
    record_audit(g.db, user.id, "auth.login", "session", str(session.id))
    response = jsonify(access_token=access, token_type="Bearer", expires_in=settings.access_token_minutes * 60)
    return _set_session_cookies(response, refresh, csrf)


@auth_bp.post("/refresh")
@limiter.limit("30 per minute")
def refresh():
    if not require_csrf():
        return api_error(403, "csrf_validation_failed", "No fue posible validar la solicitud")
    raw_refresh = request.cookies.get(REFRESH_COOKIE, "")
    if not raw_refresh:
        return api_error(401, "refresh_session_missing", "La sesión no está disponible")
    db = g.db
    session = db.scalar(select(AuthSession).where(AuthSession.refresh_token_hash == hash_secret(raw_refresh)).with_for_update())
    now = datetime.now(timezone.utc)
    if session is None or session.revoked_at is not None or session.expires_at.replace(tzinfo=timezone.utc) <= now:
        return api_error(401, "refresh_session_invalid", "La sesión expiró o fue revocada")
    csrf_cookie = request.cookies.get(CSRF_COOKIE, "")
    if not csrf_cookie or hash_secret(csrf_cookie) != session.csrf_token_hash:
        return api_error(403, "csrf_validation_failed", "No fue posible validar la solicitud")

    settings = _settings()
    new_refresh = new_opaque_token()
    new_csrf = new_csrf_token()
    session.refresh_token_hash = hash_secret(new_refresh)
    session.csrf_token_hash = hash_secret(new_csrf)
    session.last_used_at = now
    access = create_access_token(session.user_id, session.id, settings.jwt_secret_key, settings.access_token_minutes)
    response = jsonify(access_token=access, token_type="Bearer", expires_in=settings.access_token_minutes * 60)
    return _set_session_cookies(response, new_refresh, new_csrf)


@auth_bp.post("/logout")
@require_auth
def logout():
    if not require_csrf():
        return api_error(403, "csrf_validation_failed", "No fue posible validar la solicitud")
    g.auth_session.revoked_at = datetime.now(timezone.utc)
    record_audit(g.db, g.current_user.id, "auth.logout", "session", str(g.auth_session.id))
    return _clear_session_cookies(jsonify(message="Sesión cerrada"))


@auth_bp.post("/request-password-reset")
@limiter.limit("5 per hour")
def request_password_reset():
    payload = request.get_json(silent=True) or {}
    try:
        from ..domain.validation import normalise_email
        email = normalise_email(payload.get("email"))
    except ValueError:
        return jsonify(message="Si existe una cuenta habilitada, se enviarán instrucciones"), 202
    user = g.db.scalar(select(User).where(User.email == email, User.status == "active"))
    if user is not None:
        raw = _make_action_token(user, "password_reset", 20)
        try:
            _send_action_link(user, raw, "password_reset")
        except Exception:
            current_app.logger.exception("Password reset email could not be delivered")
            g.rollback_request = True
    return jsonify(message="Si existe una cuenta habilitada, se enviarán instrucciones"), 202


@auth_bp.post("/reset-password")
@limiter.limit("5 per hour")
def reset_password():
    payload = request.get_json(silent=True) or {}
    raw = payload.get("token", "")
    try:
        new_hash = hash_password(payload.get("new_password", ""))
    except ValueError as exc:
        return api_error(400, "invalid_password", str(exc))
    if not isinstance(raw, str) or len(raw) < 32 or len(raw) > 256:
        return api_error(400, "invalid_action_token", "El enlace no es válido o ha expirado")
    db = g.db
    action = db.scalar(select(EmailActionToken).where(
        EmailActionToken.token_hash == hash_secret(raw),
        EmailActionToken.purpose == "password_reset",
        EmailActionToken.consumed_at.is_(None),
    ).with_for_update())
    now = datetime.now(timezone.utc)
    if action is None or action.expires_at.replace(tzinfo=timezone.utc) < now:
        return api_error(400, "invalid_action_token", "El enlace no es válido o ha expirado")
    user = db.get(User, action.user_id)
    if user is None or user.status != "active":
        return api_error(400, "invalid_action_token", "El enlace no es válido o ha expirado")
    action.consumed_at = now
    user.password_hash = new_hash
    db.execute(update(AuthSession).where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None)).values(revoked_at=now))
    record_audit(db, user.id, "auth.password_reset", "user", str(user.id))
    return jsonify(message="La contraseña fue restablecida. Inicie sesión nuevamente."), 200
