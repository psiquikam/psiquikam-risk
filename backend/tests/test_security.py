from datetime import datetime, timedelta, timezone
import uuid

import jwt
import pytest

from app.security import (
    create_access_token,
    csrf_token_matches,
    decode_access_token,
    hash_password,
    hash_secret,
    new_csrf_token,
    new_opaque_token,
    verify_password,
)


def test_argon2_password_hash_and_verify():
    password = "Long-development-password-2026!"
    encoded = hash_password(password)
    assert encoded.startswith("$argon2id$")
    assert verify_password(encoded, password)
    assert not verify_password(encoded, "different-password")
    assert not verify_password(None, password)
    assert not verify_password("not-an-argon2-hash", password)


def test_password_policy_rejects_short_and_overlong_passwords():
    with pytest.raises(ValueError):
        hash_password("short")
    with pytest.raises(ValueError):
        hash_password("x" * 257)


def test_opaque_tokens_are_random_and_only_hashes_are_persisted():
    first = new_opaque_token()
    second = new_opaque_token()
    csrf = new_csrf_token()
    assert len(first) >= 60
    assert first != second
    assert hash_secret(first) != first
    assert len(hash_secret(csrf)) == 64


def test_access_token_is_signed_and_bound_to_user_and_session():
    key = "a" * 40
    user_id = uuid.uuid4()
    session_id = uuid.uuid4()
    token = create_access_token(user_id, session_id, key, 10)
    claims = decode_access_token(token, key)
    assert claims["sub"] == str(user_id)
    assert claims["sid"] == str(session_id)
    assert claims["typ"] == "access"
    with pytest.raises(jwt.PyJWTError):
        decode_access_token(token, "b" * 40)


def test_expired_access_token_is_rejected():
    key = "k" * 40
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(uuid.uuid4()),
        "sid": str(uuid.uuid4()),
        "typ": "access",
        "iat": now - timedelta(minutes=5),
        "exp": now - timedelta(minutes=1),
    }
    token = jwt.encode(payload, key, algorithm="HS256")
    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(token, key)


def test_csrf_token_must_match_header_cookie_and_bound_session_hash():
    csrf = new_csrf_token()
    expected = hash_secret(csrf)
    assert csrf_token_matches(csrf, csrf, expected)
    assert not csrf_token_matches(csrf, "different", expected)
    assert not csrf_token_matches(csrf, csrf, hash_secret("other"))
    assert not csrf_token_matches("", csrf, expected)
