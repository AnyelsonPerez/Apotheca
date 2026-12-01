from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from apotheca_api.cima import get_cima_client
from apotheca_api.config import settings, validate_production_settings
from apotheca_api.database import get_db
from apotheca_api.routers import alerts, auth, cima, inventory, settings as settings_router


def run_migrations() -> None:
    """Run Alembic migrations to the latest revision.

    Uses Alembic's Python API so it works inside the running process without
    shelling out. In production (Docker/Proxmox) migrations are run before
    starting uvicorn, so this is a no-op when the DB is already up to date.
    """
    from pathlib import Path

    from alembic import command
    from alembic.config import Config

    api_root = Path(__file__).resolve().parent.parent.parent
    cfg = Config(str(api_root / "alembic.ini"))
    cfg.set_main_option("script_location", str(api_root / "alembic"))
    cfg.set_main_option("sqlalchemy.url", settings.database_url)
    command.upgrade(cfg, "head")


@asynccontextmanager
async def lifespan(app: FastAPI):
    validate_production_settings()
    if settings.auto_migrate:
        run_migrations()
    from apotheca_api.seed import seed_settings
    db = next(get_db())
    try:
        seed_settings(db)
    finally:
        db.close()
    yield
    await get_cima_client().aclose()


app = FastAPI(
    title="Apotheca API",
    description="Self-hosted pharmacy management API",
    version="0.1.0",
    lifespan=lifespan,
    openapi_url="/api/openapi.json",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
)

# In production the web frontend and API are served from the same origin
# behind nginx, so CORS does not apply. These origins are only needed for
# the local Vite dev server, which runs on a different port from uvicorn.
_DEV_ORIGINS = [
    "http://localhost:5173",  # NOSONAR: S5332 — Vite dev server (HTTP only in dev)
    "http://127.0.0.1:5173",  # NOSONAR: S5332 — Vite dev server (HTTP only in dev)
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_DEV_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api")
app.include_router(cima.router, prefix="/api")
app.include_router(inventory.router, prefix="/api")
app.include_router(settings_router.router, prefix="/api")
app.include_router(alerts.router, prefix="/api")


@app.get("/api/health")
async def health(db: Annotated[Session, Depends(get_db)]):
    try:
        db.execute(text("SELECT 1"))
        return {"status": "ok", "database": "connected"}
    except Exception:
        return {"status": "degraded", "database": "error"}
