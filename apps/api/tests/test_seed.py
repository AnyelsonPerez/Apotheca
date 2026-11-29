"""Tests for seed.py: seed_settings insertion, idempotency, and run_seed."""
from sqlalchemy.orm import sessionmaker

from apotheca_api.models import Settings
from apotheca_api.seed import DEFAULT_SETTINGS, run_seed, seed_settings


class TestSeedSettings:
    def test_seed_settings_inserts_all_defaults(self, db_engine):
        TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
        session = TestingSessionLocal()

        seed_settings(session)

        for key, value in DEFAULT_SETTINGS.items():
            row = session.query(Settings).filter(Settings.key == key).first()
            assert row is not None, f"Setting '{key}' was not inserted"
            assert row.value == value

        session.close()

    def test_seed_settings_idempotent(self, db_engine):
        TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
        session = TestingSessionLocal()

        seed_settings(session)
        count_after_first = session.query(Settings).count()

        seed_settings(session)
        count_after_second = session.query(Settings).count()

        assert count_after_first == len(DEFAULT_SETTINGS)
        assert count_after_second == len(DEFAULT_SETTINGS)

        session.close()

    def test_seed_settings_preserves_existing_values(self, db_engine):
        TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
        session = TestingSessionLocal()

        seed_settings(session)

        row = session.query(Settings).filter(Settings.key == "expiry_warning_days").first()
        assert row is not None
        row.value = "999"
        session.commit()

        seed_settings(session)

        row = session.query(Settings).filter(Settings.key == "expiry_warning_days").first()
        assert row is not None
        assert row.value == "999"

        session.close()


class TestRunSeed:
    def test_run_seed_seeds_settings(self, db_engine, monkeypatch):
        TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
        import apotheca_api.seed as seed_module
        monkeypatch.setattr(seed_module, "SessionLocal", TestingSessionLocal)

        run_seed()

        verify_session = TestingSessionLocal()
        count = verify_session.query(Settings).count()
        assert count == len(DEFAULT_SETTINGS)
        verify_session.close()
