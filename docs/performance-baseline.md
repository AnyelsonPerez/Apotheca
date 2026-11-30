# Línea base de rendimiento de la API

Fecha: 2026-11-30. Rama: `perf/api-quick-wins`, base `main`.

## Metodología

- `apps/api/scripts/benchmark_api.py` con SQLite en memoria (`StaticPool`), 20 medicamentos y 200 lotes de un único usuario, `ntfy` desactivado.
- 30 peticiones por endpoint vía `TestClient`, tras una petición de calentamiento.
- Mide latencia **en proceso**: excluye red, uvicorn y CIMA. Sirve para comparar cambios relativos, no para estimar latencia de producción.
- Ejecución: desde `apps/api`, `$env:PYTHONPATH='src'; uv run python scripts/benchmark_api.py` (PowerShell).

## Resultados antes de la optimización

| Endpoint | p50 | p95 | máx |
|---|---:|---:|---:|
| `GET /api/health` | 1,56 ms | 2,08 ms | 3,99 ms |
| `GET /api/inventory` | 6,06 ms | 6,88 ms | 8,61 ms |
| `GET /api/inventory/lots` | 4,97 ms | 5,61 ms | 5,96 ms |
| `GET /api/alerts` | 41,71 ms | 45,80 ms | 66,54 ms |

## Suite de tests

`uv run pytest --tb=short -q`: 144 passed.
