"""Integration tests for the auth router: register, login, refresh, password reset."""
from datetime import datetime, timedelta, timezone

from apotheca_api.config import settings
from apotheca_api.models import AuditLog, PasswordResetToken, RefreshToken, User
from apotheca_api.security import create_refresh_token, decode_token, hash_password, hash_token


class TestRegister:
    def test_register_success(self, client, db_session):
        res = client.post("/api/auth/register", json={
            "email": "new@example.com",
            "name": "New User",
            "password": "password123",
        })
        assert res.status_code == 201
        body = res.json()
        assert "access_token" in body
        assert "refresh_token" in body
        assert body["token_type"] == "bearer"

        payload = decode_token(body["access_token"])
        assert payload["email"] == "new@example.com"
        assert payload["admin"] is False

    def test_register_duplicate_email_conflict(self, client, db_session):
        client.post("/api/auth/register", json={
            "email": "dup@example.com",
            "name": "First",
            "password": "password123",
        })
        res = client.post("/api/auth/register", json={
            "email": "dup@example.com",
            "name": "Second",
            "password": "password456",
        })
        assert res.status_code == 409

    def test_register_short_password_rejected(self, client):
        res = client.post("/api/auth/register", json={
            "email": "short@example.com",
            "name": "Short",
            "password": "short",
        })
        assert res.status_code == 422

    def test_register_invalid_email_rejected(self, client):
        res = client.post("/api/auth/register", json={
            "email": "not-an-email",
            "name": "Bad",
            "password": "password123",
        })
        assert res.status_code == 422

    def test_register_creates_audit_log(self, client, db_session):
        client.post("/api/auth/register", json={
            "email": "audited@example.com",
            "name": "Audited",
            "password": "password123",
        })
        logs = db_session.query(AuditLog).filter(AuditLog.action == "register").all()
        assert len(logs) == 1

    def test_register_email_is_lowercased(self, client, db_session):
        client.post("/api/auth/register", json={
            "email": "UPPER@EXAMPLE.COM",
            "name": "Upper",
            "password": "password123",
        })
        user = db_session.query(User).filter(User.email == "upper@example.com").first()
        assert user is not None


class TestLogin:
    def test_login_success(self, seeded_client):
        res = seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "testpassword123",
        })
        assert res.status_code == 200
        body = res.json()
        assert "access_token" in body
        assert "refresh_token" in body

    def test_login_wrong_password(self, seeded_client):
        res = seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "wrongpassword",
        })
        assert res.status_code == 401

    def test_login_unknown_user(self, client):
        res = client.post("/api/auth/login", json={
            "email": "nobody@example.com",
            "password": "password123",
        })
        assert res.status_code == 401

    def test_login_email_case_insensitive(self, seeded_client):
        res = seeded_client.post("/api/auth/login", json={
            "email": "TEST@EXAMPLE.COM",
            "password": "testpassword123",
        })
        assert res.status_code == 200


class TestRefresh:
    def test_refresh_success(self, seeded_client):
        login_res = seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "testpassword123",
        })
        refresh_token = login_res.json()["refresh_token"]

        res = seeded_client.post("/api/auth/refresh", json={"refresh_token": refresh_token})
        assert res.status_code == 200
        body = res.json()
        assert "access_token" in body
        assert "refresh_token" in body
        # New access token should be valid and contain the user's info
        new_payload = decode_token(body["access_token"])
        assert new_payload["sub"] == decode_token(refresh_token)["sub"]

    def test_refresh_with_invalid_token(self, client):
        res = client.post("/api/auth/refresh", json={"refresh_token": "invalid-token"})
        assert res.status_code == 401

    def test_refresh_with_access_token_fails(self, seeded_client):
        login_res = seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "testpassword123",
        })
        access_token = login_res.json()["access_token"]

        res = seeded_client.post("/api/auth/refresh", json={"refresh_token": access_token})
        assert res.status_code == 401

    def test_refresh_rotates_token_and_persists_hash(self, seeded_client, db_session):
        login_res = seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "testpassword123",
        })
        old_refresh = login_res.json()["refresh_token"]

        res = seeded_client.post("/api/auth/refresh", json={"refresh_token": old_refresh})
        assert res.status_code == 200
        new_refresh = res.json()["refresh_token"]
        assert new_refresh != old_refresh

        old_row = db_session.query(RefreshToken).filter(RefreshToken.token_hash == hash_token(old_refresh)).first()
        new_row = db_session.query(RefreshToken).filter(RefreshToken.token_hash == hash_token(new_refresh)).first()
        assert old_row is not None
        assert old_row.used_at is not None
        assert old_row.revoked_at is None
        assert new_row is not None
        assert new_row.used_at is None
        assert new_row.revoked_at is None

    def test_refresh_reuse_revokes_all_user_tokens(self, seeded_client, db_session):
        login_res = seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "testpassword123",
        })
        old_refresh = login_res.json()["refresh_token"]

        first = seeded_client.post("/api/auth/refresh", json={"refresh_token": old_refresh})
        assert first.status_code == 200
        rotated_refresh = first.json()["refresh_token"]

        reuse = seeded_client.post("/api/auth/refresh", json={"refresh_token": old_refresh})
        assert reuse.status_code == 401
        assert reuse.json()["detail"] == "Invalid or expired refresh token"

        user = db_session.query(User).filter(User.email == "test@example.com").first()
        tokens = db_session.query(RefreshToken).filter(RefreshToken.user_id == user.id).all()
        assert tokens
        assert all(t.revoked_at is not None for t in tokens)

        # rotated token should also be rejected after revocation
        post_revoke = seeded_client.post("/api/auth/refresh", json={"refresh_token": rotated_refresh})
        assert post_revoke.status_code == 401

    def test_reused_refresh_token_revokes_replacement(self, seeded_client, db_session):
        login_res = seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "testpassword123",
        })
        original = login_res.json()["refresh_token"]

        rotated = seeded_client.post("/api/auth/refresh", json={"refresh_token": original})
        assert rotated.status_code == 200
        replacement = rotated.json()["refresh_token"]

        reuse = seeded_client.post("/api/auth/refresh", json={"refresh_token": original})
        assert reuse.status_code == 401
        assert reuse.json()["detail"] == "Invalid or expired refresh token"

        replacement_row = (
            db_session.query(RefreshToken)
            .filter(RefreshToken.token_hash == hash_token(replacement))
            .first()
        )
        assert replacement_row is not None
        assert replacement_row.revoked_at is not None

        post_revoke = seeded_client.post("/api/auth/refresh", json={"refresh_token": replacement})
        assert post_revoke.status_code == 401
        assert post_revoke.json()["detail"] == "Invalid or expired refresh token"

    def test_refresh_unknown_token_does_not_revoke_family(self, seeded_client, db_session):
        login_res = seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "testpassword123",
        })
        outstanding = login_res.json()["refresh_token"]
        user = db_session.query(User).filter(User.email == "test@example.com").first()
        unknown = create_refresh_token(user.id)

        res = seeded_client.post("/api/auth/refresh", json={"refresh_token": unknown})
        assert res.status_code == 401
        assert res.json()["detail"] == "Invalid or expired refresh token"

        outstanding_row = (
            db_session.query(RefreshToken)
            .filter(RefreshToken.token_hash == hash_token(outstanding))
            .first()
        )
        assert outstanding_row is not None
        assert outstanding_row.revoked_at is None

        still_valid = seeded_client.post("/api/auth/refresh", json={"refresh_token": outstanding})
        assert still_valid.status_code == 200

class TestPasswordReset:
    def test_request_reset_for_existing_user_hides_dev_token_by_default(self, seeded_client):
        res = seeded_client.post("/api/auth/password-reset", json={"email": "test@example.com"})
        assert res.status_code == 202
        body = res.json()
        assert body["message"] == "If the email is registered, a reset link has been sent"
        assert "dev_token" not in body

    def test_request_reset_returns_dev_token_in_debug_mode(self, seeded_client, monkeypatch):
        monkeypatch.setattr(settings, "debug", True)
        res = seeded_client.post("/api/auth/password-reset", json={"email": "test@example.com"})
        assert res.status_code == 202
        body = res.json()
        assert "dev_token" in body

    def test_request_reset_for_unknown_user_returns_same_message(self, client):
        res = client.post("/api/auth/password-reset", json={"email": "nobody@example.com"})
        assert res.status_code == 202
        body = res.json()
        assert body["message"] == "If the email is registered, a reset link has been sent"
        assert "dev_token" not in body

    def test_confirm_password_reset_success(self, seeded_client, db_session, monkeypatch):
        monkeypatch.setattr(settings, "debug", True)
        # Request reset
        reset_res = seeded_client.post("/api/auth/password-reset", json={"email": "test@example.com"})
        dev_token = reset_res.json()["dev_token"]

        # Confirm with new password
        confirm_res = seeded_client.post("/api/auth/password-reset/confirm", json={
            "token": dev_token,
            "new_password": "newpassword123",
        })
        assert confirm_res.status_code == 200

        # Login with new password
        login_res = seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "newpassword123",
        })
        assert login_res.status_code == 200

    def test_password_reset_with_multiple_outstanding_tokens(self, seeded_client, db_session, monkeypatch):
        monkeypatch.setattr(settings, "debug", True)
        user = db_session.query(User).filter(User.email == "test@example.com").first()
        now = datetime.now(timezone.utc)

        # Create extra outstanding tokens directly to simulate multiple requests.
        raw_extra = "extra-reset-token"
        db_session.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_password(raw_extra),
                token_lookup_hash=hash_token(raw_extra),
                expires_at=now + timedelta(hours=1),
            )
        )
        db_session.commit()

        reset_res = seeded_client.post("/api/auth/password-reset", json={"email": "test@example.com"})
        dev_token = reset_res.json()["dev_token"]

        confirm_res = seeded_client.post("/api/auth/password-reset/confirm", json={
            "token": dev_token,
            "new_password": "newpassword123",
        })
        assert confirm_res.status_code == 200

        login_res = seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "newpassword123",
        })
        assert login_res.status_code == 200

        # Confirming one reset link consumes every outstanding link for the user.
        extra_row = (
            db_session.query(PasswordResetToken)
            .filter(PasswordResetToken.token_lookup_hash == hash_token(raw_extra))
            .first()
        )
        assert extra_row is not None
        assert extra_row.used_at is not None

        second_confirm = seeded_client.post("/api/auth/password-reset/confirm", json={
            "token": raw_extra,
            "new_password": "anotherpassword123",
        })
        assert second_confirm.status_code == 400
        assert second_confirm.json()["detail"] == "Invalid or expired token"

    def test_confirming_one_reset_token_invalidates_other_outstanding_tokens(self, seeded_client, monkeypatch):
        monkeypatch.setattr(settings, "debug", True)
        first = seeded_client.post("/api/auth/password-reset", json={"email": "test@example.com"}).json()["dev_token"]
        second = seeded_client.post("/api/auth/password-reset", json={"email": "test@example.com"}).json()["dev_token"]
        assert first != second

        confirm = seeded_client.post("/api/auth/password-reset/confirm", json={
            "token": first,
            "new_password": "newpassword123",
        })
        assert confirm.status_code == 200

        reused = seeded_client.post("/api/auth/password-reset/confirm", json={
            "token": second,
            "new_password": "otherpassword123",
        })
        assert reused.status_code == 400
        assert reused.json()["detail"] == "Invalid or expired token"

        assert seeded_client.post("/api/auth/login", json={
            "email": "test@example.com",
            "password": "newpassword123",
        }).status_code == 200

    def test_confirm_reset_rejects_token_consumed_during_verification(self, seeded_client, db_session, monkeypatch):
        from apotheca_api.routers import auth as auth_router

        monkeypatch.setattr(settings, "debug", True)
        raw_token = seeded_client.post("/api/auth/password-reset", json={"email": "test@example.com"}).json()["dev_token"]
        real_verify = auth_router.verify_password

        def consume_during_verify(password, password_hash):
            row = (
                db_session.query(PasswordResetToken)
                .filter(PasswordResetToken.token_lookup_hash == hash_token(password))
                .first()
            )
            assert row is not None
            row.used_at = datetime.now(timezone.utc)
            db_session.commit()
            return real_verify(password, password_hash)

        monkeypatch.setattr(auth_router, "verify_password", consume_during_verify)

        res = seeded_client.post("/api/auth/password-reset/confirm", json={
            "token": raw_token,
            "new_password": "newpassword123",
        })
        assert res.status_code == 400
        assert res.json()["detail"] == "Invalid or expired token"

    def test_confirm_reset_with_invalid_token(self, seeded_client):
        res = seeded_client.post("/api/auth/password-reset/confirm", json={
            "token": "invalid-token",
            "new_password": "newpassword123",
        })
        assert res.status_code == 400

    def test_confirm_reset_with_short_password_rejected(self, seeded_client, monkeypatch):
        monkeypatch.setattr(settings, "debug", True)
        reset_res = seeded_client.post("/api/auth/password-reset", json={"email": "test@example.com"})
        dev_token = reset_res.json()["dev_token"]

        res = seeded_client.post("/api/auth/password-reset/confirm", json={
            "token": dev_token,
            "new_password": "short",
        })
        assert res.status_code == 422
