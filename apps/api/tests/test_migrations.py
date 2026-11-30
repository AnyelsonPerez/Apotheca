"""Alembic migration smoke tests against an isolated temporary SQLite file."""
import os
import sqlite3
import subprocess
import sys
from pathlib import Path

API_ROOT = Path(__file__).resolve().parents[1]
BEFORE_PERF_INDEXES = "a3f7c1e2b9d4"
AFTER_PERF_INDEXES = "4c8b2f6a1d9e"
HEAD = "b8e2f1a3c5d7"

PERFORMANCE_INDEXES = {
    "ix_lots_user_id_medication_id": "lots",
    "ix_lots_user_id_expiry_date": "lots",
    "ix_audit_logs_user_id_created_at": "audit_logs",
    "ix_notification_logs_lot_id": "notification_logs",
}
REFRESH_TOKEN_INDEXES = {"ix_refresh_tokens_token_hash", "ix_refresh_tokens_user_id"}
RESET_LOOKUP_INDEX = "ix_password_reset_tokens_token_lookup_hash"


def _alembic(db_path: Path, *args: str) -> subprocess.CompletedProcess[str]:
    """Run an Alembic command from apps/api against the isolated database."""
    env = os.environ.copy()
    env["APOTHECA_DATABASE_PATH"] = str(db_path)
    result = subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=API_ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert result.returncode == 0, (
        f"alembic {' '.join(args)} failed (exit {result.returncode}):\n"
        f"{result.stdout}\n{result.stderr}"
    )
    return result


def _indexes(db_path: Path) -> set[tuple[str, str]]:
    with sqlite3.connect(db_path) as connection:
        return {
            (row[0], row[1])
            for row in connection.execute(
                "SELECT name, tbl_name FROM sqlite_master WHERE type = 'index'"
            )
        }


def _tables(db_path: Path) -> set[str]:
    with sqlite3.connect(db_path) as connection:
        return {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            )
        }


def _columns(db_path: Path, table: str) -> set[str]:
    with sqlite3.connect(db_path) as connection:
        return {row[1] for row in connection.execute(f"PRAGMA table_info({table})")}


def test_performance_and_token_indexes_upgrade_then_downgrade(tmp_path):
    db_path = tmp_path / "migrations.db"

    _alembic(db_path, "upgrade", HEAD)

    indexes = _indexes(db_path)
    for name, table in PERFORMANCE_INDEXES.items():
        assert (name, table) in indexes
    assert "refresh_tokens" in _tables(db_path)
    for name in REFRESH_TOKEN_INDEXES:
        assert (name, "refresh_tokens") in indexes
    assert (RESET_LOOKUP_INDEX, "password_reset_tokens") in indexes
    assert "token_lookup_hash" in _columns(db_path, "password_reset_tokens")

    # Downgrade the token migration only: the performance indexes must survive.
    _alembic(db_path, "downgrade", AFTER_PERF_INDEXES)
    indexes = _indexes(db_path)
    assert "refresh_tokens" not in _tables(db_path)
    assert all((name, "refresh_tokens") not in indexes for name in REFRESH_TOKEN_INDEXES)
    assert (RESET_LOOKUP_INDEX, "password_reset_tokens") not in indexes
    assert "token_lookup_hash" not in _columns(db_path, "password_reset_tokens")
    for name, table in PERFORMANCE_INDEXES.items():
        assert (name, table) in indexes

    # Downgrade the performance-index migration itself.
    _alembic(db_path, "downgrade", BEFORE_PERF_INDEXES)
    indexes = _indexes(db_path)
    for name, table in PERFORMANCE_INDEXES.items():
        assert (name, table) not in indexes


def test_single_head():
    """The migration chain must be linear: exactly one Alembic head.

    Multiple heads make `alembic upgrade head` ambiguous and break container
    startup (the API never becomes healthy), which is what the E2E health
    check waits on.
    """
    result = _alembic(Path(os.devnull), "heads")
    heads = [
        line.split()[0]
        for line in result.stdout.splitlines()
        if line.strip() and not line.startswith("INFO")
    ]
    assert len(heads) == 1, (
        f"expected exactly one Alembic head, got {len(heads)}: {heads}\n"
        "A newly added migration probably set down_revision to a revision "
        "that is not the current head. Set down_revision to the latest head."
    )


def test_cpresc_column_upgrade_then_downgrade(tmp_path):
    db_path = tmp_path / "migrations.db"

    _alembic(db_path, "upgrade", HEAD)
    assert "cpresc" in _columns(db_path, "medications")

    # Downgrade below the cpresc migration: the column must disappear.
    _alembic(db_path, "downgrade", "b7d4e1f2a3c5")
    assert "cpresc" not in _columns(db_path, "medications")
