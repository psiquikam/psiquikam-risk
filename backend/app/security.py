from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

_password_hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2, hash_len=32, salt_len=16)
# A fixed Argon2id hash of a discarded random value keeps unknown-account login
# attempts close to the password-verification cost of existing accounts.
_DUMMY_PASSWORD_HASH = (
    "$argon2id$v=19$m=65536,t=3,p=2$IMZclJfVvMr/HZlsaL+CQA$"
    "JLN4cBRTQsSjTNy0SF6XpD2shUj7yU9pdws6WUKLrvM"
)


def hash_password(password: str) -> str:
    if not isinstance(password, str) or len(password) < 12 or len(password) > 256:
        raise ValueError("La contraseña debe tener entre 12 y 256 caracteres")
    return _password_hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    stored_hash_available = isinstance(password_hash, str) and bool(password_hash)
    encoded = password_hash if stored_hash_available else _DUMMY_PASSWORD_HASH
    try:
        verified = _password_hasher.verify(encoded, password)
        return bool(stored_hash_available and verified)
    except (VerifyMismatchError, VerificationError, InvalidHashError, TypeError):
        return False


def hash_secret(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def csrf_token_matches(cookie_token: str, header_token: str, expected_hash: str | None = None) -> bool:
    if not cookie_token or not header_token:
        return False
    if not hmac.compare_digest(cookie_token, header_token):
        return False
    if expected_hash is not None:
        return hmac.compare_digest(hash_secret(cookie_token), expected_hash)
    return True


def new_opaque_token() -> str:
    return secrets.token_urlsafe(48)


def new_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def create_access_token(user_id: uuid.UUID, session_id: uuid.UUID, secret: str, minutes: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "sid": str(session_id),
        "typ": "access",
        "jti": str(uuid.uuid4()),
        "iat": now,
        "exp": now + timedelta(minutes=minutes),
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def decode_access_token(token: str, secret: str) -> dict:
    payload = jwt.decode(token, secret, algorithms=["HS256"], options={"require": ["sub", "sid", "typ", "iat", "exp"]})
    if payload.get("typ") != "access":
        raise jwt.InvalidTokenError("Tipo de token no válido")
    uuid.UUID(payload["sub"])
    uuid.UUID(payload["sid"])
    return payload
