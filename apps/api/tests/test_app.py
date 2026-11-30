"""Tests for app.py: health endpoint, CORS middleware, lifespan, and get_db generator."""
import asyncio

import pytest
from sqlalchemy.orm import sessionmaker

from apotheca_api import database
from apotheca_api.config import settings
from apotheca_api.models import Settings
from apotheca_api.seed import DEFAULT_SETTINGS


class TestHealthEndpoint:
    def test_health_degraded_on_db_error(self, client, db_session, monkeypatch):
        def raise_error(*args, **kwargs):
            raise RuntimeError("DB connection lost")
        monkeypatch.setattr(db_session, "execute", raise_error)
        res = client.get("/api/health")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "degraded"
        assert body["database"] == "error"


class TestCORS:
    def test_cors_preflight_allowed_origin(self, client):
        res = client.options("/api/health", headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        })
        assert res.status_code == 200
        assert res.headers["access-control-allow-origin"] == "http://localhost:5173"
        assert "GET" in res.headers["access-control-allow-methods"]


class TestLifespan:
    def test_lifespan_seeds_settings(self, db_engine, monkeypatch):
        from apotheca_api.app import lifespan, app

        monkeypatch.setattr(settings, "debug", True)

        TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
        session = TestingSessionLocal()

        def mock_get_db():
            yield session

        monkeypatch.setattr("apotheca_api.app.get_db", mock_get_db)

        async def run():
            async with lifespan(app):
                pass

        asyncio.run(run())

        verify_session = TestingSessionLocal()
        for key in DEFAULT_SETTINGS:
            row = verify_session.query(Settings).filter(Settings.key == key).first()
            assert row is not None, f"Setting '{key}' was not seeded"
        verify_session.close()


class TestGetDb:
    def test_get_db_yields_session_and_closes(self, db_engine, monkeypatch):
        TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
        monkeypatch.setattr(database, "SessionLocal", TestingSessionLocal)

        gen = database.get_db()
        session = next(gen)
        assert session is not None

        with pytest.raises(StopIteration):
            next(gen)
