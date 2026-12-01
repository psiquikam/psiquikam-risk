from __future__ import annotations

import uuid
from datetime import datetime, timezone
from functools import wraps

import jwt
from flask import current_app, g, jsonify, request
from sqlalchemy import text

from ..security import csrf_token_matches, decode_access_token


def api_error(status: int, code: str, message: str):
    return jsonify(error={"code": code, "message": message}), status


def get_json_object():
    """Return a JSON object or a consistent 400 response for malformed bodies."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return None, api_error(
            400,
            "invalid_json_body",
            "El cuerpo de la solicitud debe ser un objeto JSON válido",
        )
    return payload, None


def require_auth(function):
    @wraps(function)
    def decorated(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return api_error(401, "authentication_required", "Se requiere autenticación")
        token = header[7:].strip()
        settings = current_app.config["PSIQUIKAM_SETTINGS"]
        try:
            claims = decode_access_token(token, settings.jwt_secret_key)
        except (jwt.PyJWTError, ValueError, KeyError):
            return api_error(401, "invalid_access_token", "La sesión no es válida o ha expirado")
        user_id = uuid.UUID(claims["sub"])
        session_id = uuid.UUID(claims["sid"])
        db = g.db
        # RLS se activa en la transacción actual antes de consultar tablas de salud.
        if db.bind.dialect.name == "postgresql":
            db.execute(text("SELECT set_config('app.user_id', :user_id, true)"), {"user_id": str(user_id)})
        from ..models import AuthSession, User
        user = db.get(User, user_id)
        auth_session = db.get(AuthSession, session_id)
        if user is None or user.status != "active" or auth_session is None or auth_session.user_id != user_id or auth_session.revoked_at is not None or auth_session.expires_at.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
            return api_error(401, "session_revoked", "La sesión ya no está activa")
        g.current_user = user
        g.auth_session = auth_session
        return function(*args, **kwargs)
    return decorated


def require_csrf() -> bool:
    cookie_token = request.cookies.get("csrf_token", "")
    header_token = request.headers.get("X-CSRF-Token", "")
    auth_session = getattr(g, "auth_session", None)
    expected_hash = auth_session.csrf_token_hash if auth_session is not None else None
    return csrf_token_matches(cookie_token, header_token, expected_hash)
