"""Async client for the AEMPS CIMA REST API."""

import asyncio
import time
from collections import OrderedDict
from dataclasses import dataclass

import httpx

from apotheca_api.config import settings

CIMA_BASE_URL = settings.cima_base_url
CIMA_TIMEOUT = settings.cima_timeout
CIMA_SEARCH_CACHE_MAX_ENTRIES = 256


@dataclass(slots=True)
class _CacheEntry:
    value: dict
    expires_at: float


class CimaClient:
    """Async client for the AEMPS CIMA REST API.

    A single httpx.AsyncClient is created lazily and reused for all requests.
    Name and active-ingredient searches use a bounded, in-process TTL cache;
    detail lookups, CN searches, and error responses are never cached.
    """

    def __init__(self, base_url: str = CIMA_BASE_URL, timeout: float = CIMA_TIMEOUT):
        self._base_url = base_url
        self._timeout = timeout
        self._cache_ttl = settings.cima_search_cache_ttl_seconds
        self._cache: OrderedDict[tuple[str, str, int, int], _CacheEntry] = OrderedDict()
        self._in_flight: dict[tuple[str, str, int, int], asyncio.Task[dict]] = {}
        self._client: httpx.AsyncClient | None = None

    def _get_client(self) -> httpx.AsyncClient:
        """Return the shared client, creating it on first use."""
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                base_url=self._base_url,
                timeout=self._timeout,
                limits=httpx.Limits(
                    max_connections=20,
                    max_keepalive_connections=10,
                    keepalive_expiry=30.0,
                ),
            )
        return self._client

    async def aclose(self) -> None:
        """Close the shared HTTP client. Safe to call more than once."""
        client = self._client
        self._client = None
        if client is not None:
            await client.aclose()

    async def _get(self, path: str, params: dict) -> dict:
        resp = await self._get_client().get(path, params=params)
        if resp.status_code == 204 or resp.content == b"":
            return {"error": "No data"}
        resp.raise_for_status()
        return resp.json()

    @staticmethod
    def _cacheable(value: object) -> bool:
        return isinstance(value, dict) and "error" not in value

    async def _cached_search(self, kind: str, term: str, page: int, page_size: int) -> dict:
        key = (kind, term, page, page_size)

        # All shared-state reads/writes below are synchronous, so no await can
        # interleave them on a single asyncio event loop.
        entry = self._cache.get(key)
        if entry is not None:
            if entry.expires_at > time.monotonic():
                self._cache.move_to_end(key)
                return entry.value
            del self._cache[key]

        task = self._in_flight.get(key)
        if task is None:
            task = asyncio.get_running_loop().create_task(
                self._load_search(key, kind, term, page, page_size)
            )
            self._in_flight[key] = task

        # Shield the shared task so one cancelled caller cannot abort it.
        return await asyncio.shield(task)

    async def _load_search(
        self,
        key: tuple[str, str, int, int],
        kind: str,
        term: str,
        page: int,
        page_size: int,
    ) -> dict:
        try:
            if kind == "name":
                params = {"nombre": term, "pagina": page, "tamanioPagina": page_size}
            else:
                params = {"pactivos": term, "pagina": page, "tamanioPagina": page_size}

            value = await self._get("/medicamentos", params)

            if self._cacheable(value) and self._cache_ttl > 0:
                self._cache[key] = _CacheEntry(
                    value=value, expires_at=time.monotonic() + self._cache_ttl
                )
                self._cache.move_to_end(key)
                while len(self._cache) > CIMA_SEARCH_CACHE_MAX_ENTRIES:
                    self._cache.popitem(last=False)
            return value
        finally:
            if self._in_flight.get(key) is asyncio.current_task():
                del self._in_flight[key]

    async def search_by_name(self, nombre: str, page: int = 1, page_size: int = 25) -> dict:
        return await self._cached_search("name", nombre, page, page_size)

    async def search_by_active_ingredient(self, pactivos: str, page: int = 1, page_size: int = 25) -> dict:
        return await self._cached_search("active_ingredient", pactivos, page, page_size)

    async def search_by_cn(self, cn: str) -> dict:
        """Search by codigo nacional de presentación (cn)."""
        return await self._get("/medicamentos", {"cn": cn})

    async def get_medication(self, nregistro: str) -> dict:
        return await self._get("/medicamento", {"nregistro": nregistro})


_client: CimaClient | None = None


def get_cima_client() -> CimaClient:
    global _client
    if _client is None:
        _client = CimaClient()
    return _client
