"""Tests for the CIMA search cache and shared HTTP client — no real network calls."""
import asyncio

import httpx
import pytest
import respx

from apotheca_api.cima import CIMA_BASE_URL, CIMA_SEARCH_CACHE_MAX_ENTRIES, CimaClient
from apotheca_api.config import settings


def _payload():
    return {
        "resultados": [{"nregistro": "12345", "nombre": "Ibuprofeno Test"}],
        "totalResultados": 1,
        "pagina": 1,
        "tamPagina": 25,
    }


class TestSearchCache:
    async def test_identical_name_search_calls_upstream_once(self, monkeypatch):
        calls = []

        async def fake_get(self, path, params):
            calls.append((path, dict(params)))
            return _payload()

        monkeypatch.setattr(CimaClient, "_get", fake_get)
        client = CimaClient()

        first = await client.search_by_name("ibuprofeno", 2, 50)
        second = await client.search_by_name("ibuprofeno", 2, 50)

        assert first == second == _payload()
        assert len(calls) == 1
        assert calls[0] == (
            "/medicamentos",
            {"nombre": "ibuprofeno", "pagina": 2, "tamanioPagina": 50},
        )

    async def test_identical_ingredient_search_calls_upstream_once(self, monkeypatch):
        calls = []

        async def fake_get(self, path, params):
            calls.append(dict(params))
            return _payload()

        monkeypatch.setattr(CimaClient, "_get", fake_get)
        client = CimaClient()

        await client.search_by_active_ingredient("ibuprofeno")
        await client.search_by_active_ingredient("ibuprofeno")

        assert len(calls) == 1
        assert calls[0] == {"pactivos": "ibuprofeno", "pagina": 1, "tamanioPagina": 25}

    async def test_cache_key_includes_kind_term_page_and_page_size(self, monkeypatch):
        calls = []

        async def fake_get(self, path, params):
            calls.append(dict(params))
            return _payload()

        monkeypatch.setattr(CimaClient, "_get", fake_get)
        client = CimaClient()

        await client.search_by_name("ibuprofeno", 1, 25)
        await client.search_by_name("ibuprofeno", 1, 25)  # cache hit
        await client.search_by_name("ibuprofeno", 2, 25)
        await client.search_by_name("ibuprofeno", 1, 50)
        await client.search_by_active_ingredient("ibuprofeno", 1, 25)
        await client.search_by_name("paracetamol", 1, 25)

        assert len(calls) == 5

    async def test_cache_expires_after_ttl(self, monkeypatch):
        monkeypatch.setattr(settings, "cima_search_cache_ttl_seconds", 0.01)
        calls = []

        async def fake_get(self, path, params):
            calls.append(dict(params))
            return _payload()

        monkeypatch.setattr(CimaClient, "_get", fake_get)
        client = CimaClient()

        await client.search_by_name("ibuprofeno")
        await client.search_by_name("ibuprofeno")
        assert len(calls) == 1

        await asyncio.sleep(0.03)
        await client.search_by_name("ibuprofeno")
        assert len(calls) == 2

    async def test_cache_evicts_oldest_entry_when_more_than_256_entries(self, monkeypatch):
        calls = []

        async def fake_get(self, path, params):
            calls.append(dict(params))
            return _payload()

        monkeypatch.setattr(CimaClient, "_get", fake_get)
        client = CimaClient()
        newest_term = f"term-{CIMA_SEARCH_CACHE_MAX_ENTRIES}"

        for i in range(CIMA_SEARCH_CACHE_MAX_ENTRIES + 1):
            await client.search_by_name(f"term-{i}")

        assert len(calls) == CIMA_SEARCH_CACHE_MAX_ENTRIES + 1
        assert len(client._cache) == CIMA_SEARCH_CACHE_MAX_ENTRIES
        assert ("name", "term-0", 1, 25) not in client._cache
        assert ("name", newest_term, 1, 25) in client._cache

        # The evicted term must hit upstream again; the newest stays cached.
        await client.search_by_name("term-0")
        await client.search_by_name(newest_term)
        assert len(calls) == CIMA_SEARCH_CACHE_MAX_ENTRIES + 2
        assert calls[-1]["nombre"] == "term-0"

    async def test_no_data_response_is_not_cached(self, monkeypatch):
        calls = []

        async def fake_get(self, path, params):
            calls.append(dict(params))
            return {"error": "No data"}

        monkeypatch.setattr(CimaClient, "_get", fake_get)
        client = CimaClient()

        assert await client.search_by_name("ibuprofeno") == {"error": "No data"}
        assert await client.search_by_name("ibuprofeno") == {"error": "No data"}
        assert len(calls) == 2

    async def test_upstream_error_is_not_cached(self, monkeypatch):
        calls = []

        async def fake_get(self, path, params):
            calls.append(dict(params))
            if len(calls) == 1:
                raise httpx.HTTPStatusError(
                    "boom",
                    request=httpx.Request("GET", "https://example.test/medicamentos"),
                    response=httpx.Response(500),
                )
            return _payload()

        monkeypatch.setattr(CimaClient, "_get", fake_get)
        client = CimaClient()

        with pytest.raises(httpx.HTTPStatusError):
            await client.search_by_name("ibuprofeno")
        assert await client.search_by_name("ibuprofeno") == _payload()
        assert len(calls) == 2

    async def test_detail_and_cn_searches_are_not_cached(self, monkeypatch):
        calls = []

        async def fake_get(self, path, params):
            calls.append((path, dict(params)))
            return _payload()

        monkeypatch.setattr(CimaClient, "_get", fake_get)
        client = CimaClient()

        for _ in range(2):
            await client.get_medication("12345")
            await client.search_by_cn("679489")

        assert len(calls) == 4

    async def test_concurrent_identical_searches_share_one_upstream_call(self, monkeypatch):
        calls = []

        async def fake_get(self, path, params):
            calls.append(dict(params))
            await asyncio.sleep(0)
            return _payload()

        monkeypatch.setattr(CimaClient, "_get", fake_get)
        client = CimaClient()

        results = await asyncio.gather(
            *(client.search_by_name("ibuprofeno") for _ in range(5))
        )

        assert all(result == _payload() for result in results)
        assert len(calls) == 1


class TestSharedHttpClient:
    @respx.mock
    async def test_client_created_lazily_and_reused_until_closed(self, monkeypatch):
        from apotheca_api import cima as cima_module

        real_client_cls = httpx.AsyncClient
        created = []

        def tracking_client(*args, **kwargs):
            created.append(kwargs)
            return real_client_cls(*args, **kwargs)

        monkeypatch.setattr(cima_module.httpx, "AsyncClient", tracking_client)

        respx.get(f"{CIMA_BASE_URL}/medicamentos").mock(
            return_value=httpx.Response(200, json=_payload())
        )
        respx.get(f"{CIMA_BASE_URL}/medicamento").mock(
            return_value=httpx.Response(200, json={"nregistro": "12345"})
        )
        client = CimaClient()
        assert client._client is None

        await client.search_by_name("ibuprofeno")
        shared = client._client
        assert isinstance(shared, real_client_cls)
        assert len(created) == 1
        assert created[0]["limits"].max_connections == 20
        assert created[0]["limits"].max_keepalive_connections == 10

        await client.get_medication("12345")
        assert client._client is shared

        await client.aclose()
        assert shared.is_closed
        assert client._client is None

        # aclose is idempotent
        await client.aclose()

    @respx.mock
    async def test_aclose_is_idempotent_and_client_can_be_recreated(self, monkeypatch):
        from apotheca_api import cima as cima_module

        real_client_cls = httpx.AsyncClient
        created = []

        def tracking_client(*args, **kwargs):
            created.append(kwargs)
            return real_client_cls(*args, **kwargs)

        monkeypatch.setattr(cima_module.httpx, "AsyncClient", tracking_client)
        route = respx.get(f"{CIMA_BASE_URL}/medicamentos").mock(
            return_value=httpx.Response(200, json=_payload())
        )
        client = CimaClient()

        await client.search_by_name("ibuprofeno")
        first = client._client
        assert isinstance(first, real_client_cls)

        await client.aclose()
        assert first.is_closed
        await client.aclose()
        assert client._client is None
        assert len(created) == 1  # closing twice does not create another client

        await client.search_by_name("paracetamol")
        second = client._client
        assert isinstance(second, real_client_cls)
        assert second is not first
        assert not second.is_closed
        assert len(created) == 2
        assert route.call_count == 2

        await client.aclose()
        assert second.is_closed


async def test_lifespan_closes_shared_client(monkeypatch):
    from apotheca_api import app as app_module

    monkeypatch.setattr(settings, "debug", True)

    closed = []

    class FakeCimaClient:
        async def aclose(self):
            closed.append(True)

    class FakeDb:
        def close(self):
            pass

    def fake_get_db():
        yield FakeDb()

    monkeypatch.setattr(app_module, "get_cima_client", lambda: FakeCimaClient())
    monkeypatch.setattr(app_module, "get_db", fake_get_db)
    monkeypatch.setattr("apotheca_api.seed.seed_settings", lambda db: None)

    async with app_module.lifespan(app_module.app):
        assert closed == []

    assert closed == [True]
