"""Connection-level SQLite PRAGMA configuration tests."""
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.engine import URL, Connection

from apotheca_api.database import configure_sqlite_pragmas


def _pragma(connection: Connection, name: str):
    return connection.exec_driver_sql(f"PRAGMA {name}").scalar_one()


def test_file_sqlite_pragmas_are_configured(tmp_path: Path) -> None:
    db_path = tmp_path / "apotheca-test.db"
    engine = create_engine(URL.create("sqlite", database=str(db_path)))
    configure_sqlite_pragmas(engine)
    try:
        with engine.connect() as connection:
            assert _pragma(connection, "journal_mode") == "wal"
            assert _pragma(connection, "busy_timeout") == 5000
            assert _pragma(connection, "foreign_keys") == 1
    finally:
        engine.dispose()


def test_in_memory_sqlite_configuration_does_not_crash() -> None:
    engine = create_engine("sqlite://")
    configure_sqlite_pragmas(engine)
    try:
        with engine.connect() as connection:
            assert connection.exec_driver_sql("SELECT 1").scalar_one() == 1
            assert _pragma(connection, "journal_mode") == "memory"
            assert _pragma(connection, "busy_timeout") == 5000
            assert _pragma(connection, "foreign_keys") == 1
    finally:
        engine.dispose()
