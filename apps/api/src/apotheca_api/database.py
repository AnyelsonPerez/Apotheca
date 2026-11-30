from collections.abc import Generator
from weakref import WeakKeyDictionary

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from apotheca_api.config import settings

_configured_engines: WeakKeyDictionary[Engine, bool] = WeakKeyDictionary()


def _is_in_memory_sqlite(engine: Engine) -> bool:
    database = engine.url.database
    if database is None or database == "" or database == ":memory:":
        return True
    return database.startswith("file:") and "mode=memory" in database


def configure_sqlite_pragmas(engine: Engine) -> None:
    """Attach SQLite PRAGMAs to every connection opened by the engine."""
    if engine.dialect.name != "sqlite" or engine in _configured_engines:
        return

    skip_wal = _is_in_memory_sqlite(engine)

    @event.listens_for(engine, "connect")
    def set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA busy_timeout=5000")
            cursor.execute("PRAGMA foreign_keys=ON")
            if not skip_wal:
                cursor.execute("PRAGMA journal_mode=WAL")
                cursor.fetchone()
        finally:
            cursor.close()

    _configured_engines[engine] = True


settings.database_path.parent.mkdir(parents=True, exist_ok=True)

engine = create_engine(
    settings.database_url,
    connect_args={"check_same_thread": False},
    echo=settings.debug,
)
configure_sqlite_pragmas(engine)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
