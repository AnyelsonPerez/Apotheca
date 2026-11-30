"""Tests for production settings validation and missing bearer token handling."""
import asyncio

import pytest

from apotheca_api.config import DEV_JWT_SECRET, settings, validate_production_settings


class TestValidateProductionSettings:
    def test_default_secret_rejected_when_debug_disabled(self, monkeypatch):
        monkeypatch.setattr(settings, "debug", False)
        monkeypatch.setattr(settings, "jwt_secret", DEV_JWT_SECRET)

        with pytest.raises(RuntimeError):
            validate_production_settings()

    def test_short_secret_rejected_when_debug_disabled(self, monkeypatch):
        monkeypatch.setattr(settings, "debug", False)
        monkeypatch.setattr(settings, "jwt_secret", "too-short")

        with pytest.raises(RuntimeError):
            validate_production_settings()

    def test_strong_secret_accepted_when_debug_disabled(self, monkeypatch):
        monkeypatch.setattr(settings, "debug", False)
        monkeypatch.setattr(settings, "jwt_secret", "a-long-unique-production-jwt-secret-value")

        validate_production_settings()

    def test_default_secret_accepted_when_debug_enabled(self, monkeypatch):
        monkeypatch.setattr(settings, "debug", True)
        monkeypatch.setattr(settings, "jwt_secret", DEV_JWT_SECRET)

        validate_production_settings()

    def test_lifespan_validates_before_seeding(self, monkeypatch):
        from apotheca_api import app as app_module

        def fail_validation():
            raise RuntimeError("unsafe production settings")

        seed_called = False

        def spy_seed(db):
            nonlocal seed_called
            seed_called = True

        monkeypatch.setattr(app_module, "validate_production_settings", fail_validation)
        monkeypatch.setattr("apotheca_api.seed.seed_settings", spy_seed)

        async def run():
            async with app_module.lifespan(app_module.app):
                pass

        with pytest.raises(RuntimeError, match="unsafe production settings"):
            asyncio.run(run())

        assert not seed_called, "seed_settings ran before validation"


class TestMissingBearerHeader:
    def test_missing_authorization_header_returns_401(self, client):
        res = client.get("/api/inventory")

        assert res.status_code == 401
        assert res.json()["detail"] == "Not authenticated"
