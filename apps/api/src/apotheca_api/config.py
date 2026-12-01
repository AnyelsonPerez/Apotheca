from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


DEV_JWT_SECRET = "apotheca-dev-secret-change-in-production-32b"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="APOTHECA_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Apotheca"
    debug: bool = False

    database_path: Path = Path("data/apotheca.db")

    # When True, the API runs Alembic migrations automatically on startup.
    # This mirrors what Docker/Proxmox do before launching uvicorn, so a
    # developer who pulls new code never has to remember `alembic upgrade head`
    # by hand. Disable in production where migrations are run explicitly.
    auto_migrate: bool = True

    jwt_secret: str = DEV_JWT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_access_expires_minutes: int = 15
    jwt_refresh_expires_days: int = 30

    ntfy_url: str = ""
    ntfy_topic: str = "apotheca"

    cima_base_url: str = "https://cima.aemps.es/cima/rest"
    cima_timeout: float = 15.0
    cima_search_cache_ttl_seconds: float = 300.0

    @property
    def database_url(self) -> str:
        return f"sqlite:///{self.database_path}"


settings = Settings()


def validate_production_settings(config: Settings | None = None) -> None:
    """Reject unsafe JWT secrets when running outside debug mode.

    Validation happens at startup (not import time) so tests and tooling can
    still import settings with their default values.
    """
    if config is None:
        config = settings
    if config.debug:
        return
    if config.jwt_secret == DEV_JWT_SECRET:
        raise RuntimeError(
            "APOTHECA_JWT_SECRET must be changed from the development default "
            "when debug is disabled"
        )
    if len(config.jwt_secret) < 32:
        raise RuntimeError(
            "APOTHECA_JWT_SECRET must be at least 32 characters "
            "when debug is disabled"
        )
