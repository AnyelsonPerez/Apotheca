"""Unit tests for the Settings configuration class and CIMA defaults."""
from pathlib import Path

from apotheca_api.config import Settings


class TestCimaSettings:
    def test_cima_base_url_default(self):
        s = Settings()
        assert s.cima_base_url == "https://cima.aemps.es/cima/rest"

    def test_cima_timeout_default(self):
        s = Settings()
        assert s.cima_timeout == 15.0

    def test_cima_base_url_env_override(self, monkeypatch):
        monkeypatch.setenv("APOTHECA_CIMA_BASE_URL", "http://localhost:9099")
        s = Settings()
        assert s.cima_base_url == "http://localhost:9099"

    def test_cima_timeout_env_override(self, monkeypatch):
        monkeypatch.setenv("APOTHECA_CIMA_TIMEOUT", "30.5")
        s = Settings()
        assert s.cima_timeout == 30.5


class TestDatabaseUrl:
    def test_database_url_uses_path(self):
        s = Settings(database_path=Path("data/test.db"))
        assert s.database_url.endswith("test.db")
        assert "sqlite:///" in s.database_url
