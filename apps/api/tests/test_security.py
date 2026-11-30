"""Unit tests for security functions: password hashing and JWT tokens."""
import jwt
import pytest

from apotheca_api.config import settings
from apotheca_api.models import User
from apotheca_api.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    hash_token,
    verify_password,
)


class TestPasswordHashing:
    def test_hash_and_verify_success(self):
        password = "mysecretpassword123"
        hashed = hash_password(password)
        assert hashed != password
        assert verify_password(password, hashed)

    def test_verify_wrong_password(self):
        hashed = hash_password("correctpassword")
        assert not verify_password("wrongpassword", hashed)

    def test_hash_is_unique(self):
        password = "samepassword123"
        hash1 = hash_password(password)
        hash2 = hash_password(password)
        assert hash1 != hash2

    def test_verify_returns_false_on_garbage_hash(self):
        assert not verify_password("anything", "not-a-valid-hash")


class TestAccessTokens:
    def test_create_and_decode_access_token(self):
        user_id = "user-123"
        token = create_access_token(user_id, extra={"email": "test@test.com", "admin": False})
        payload = decode_token(token)
        assert payload["sub"] == user_id
        assert payload["type"] == "access"
        assert payload["email"] == "test@test.com"
        assert payload["admin"] is False
        assert "iat" in payload
        assert "exp" in payload

    def test_access_token_uses_configured_secret(self):
        token = create_access_token("user-1")
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        assert payload["sub"] == "user-1"


class TestRefreshTokens:
    def test_create_and_decode_refresh_token(self):
        user_id = "user-456"
        token = create_refresh_token(user_id)
        payload = decode_token(token)
        assert payload["sub"] == user_id
        assert payload["type"] == "refresh"
        assert "jti" in payload
        assert payload["jti"]
        assert "iat" in payload
        assert "exp" in payload

    def test_refresh_token_has_longer_expiry_than_access(self):
        access = decode_token(create_access_token("u1"))
        refresh = decode_token(create_refresh_token("u1"))
        access_lifetime = access["exp"] - access["iat"]
        refresh_lifetime = refresh["exp"] - refresh["iat"]
        assert refresh_lifetime > access_lifetime


class TestHashToken:
    def test_hash_token_is_stable_sha256_hex(self):
        raw = "my-token"
        h1 = hash_token(raw)
        h2 = hash_token(raw)
        assert h1 == h2
        assert len(h1) == 64
        assert all(c in "0123456789abcdef" for c in h1)

    def test_hash_token_differs_for_different_inputs(self):
        assert hash_token("a") != hash_token("b")


class TestTokenTampering:
    def test_decode_invalid_token_raises(self):
        with pytest.raises(Exception):
            decode_token("not-a-valid-token")

    def test_decode_token_with_wrong_secret_fails(self):
        token = create_access_token("user-1")
        with pytest.raises(Exception):
            jwt.decode(token, "wrong-secret", algorithms=[settings.jwt_algorithm])


class TestGetCurrentUser:
    def test_invalid_token_returns_401(self, seeded_client):
        res = seeded_client.get("/api/inventory", headers={"Authorization": "Bearer invalid-token"})
        assert res.status_code == 401
        assert res.json()["detail"] == "Invalid or expired token"

    def test_refresh_token_rejected_for_access(self, seeded_client, db_session):
        """Using a refresh token instead of access token → 401 'Invalid token type'."""
        user = db_session.query(User).filter(User.email == "test@example.com").first()
        from apotheca_api.security import create_refresh_token

        refresh_token = create_refresh_token(user.id)
        res = seeded_client.get("/api/inventory", headers={"Authorization": f"Bearer {refresh_token}"})
        assert res.status_code == 401
        assert res.json()["detail"] == "Invalid token type"

    def test_token_for_nonexistent_user_returns_401(self, client, db_session):
        """Token has a valid structure but the user does not exist in the DB."""
        token = create_access_token("nonexistent-user-id")
        res = client.get("/api/inventory", headers={"Authorization": f"Bearer {token}"})
        assert res.status_code == 401
        assert res.json()["detail"] == "User not found"


class TestGenerateTokenHash:
    def test_generate_token_hash_is_url_safe(self):
        from apotheca_api.deps import generate_token_hash

        token_hash = generate_token_hash()
        assert isinstance(token_hash, str)
        assert len(token_hash) > 0
        # URL-safe base64 only contains alphanumeric, '-', and '_'
        for c in token_hash:
            assert c.isalnum() or c in "-_"

    def test_generate_token_hash_is_unique(self):
        from apotheca_api.deps import generate_token_hash

        h1 = generate_token_hash()
        h2 = generate_token_hash()
        assert h1 != h2
