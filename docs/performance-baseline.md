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

## Resultados después de la optimización (misma ejecución)

| Endpoint | p50 | p95 | máx | p95 antes → después |
|---|---:|---:|---:|---:|
| `GET /api/health` | 1,67 ms | 2,24 ms | 2,52 ms | 2,08 → 2,24 ms (ruido) |
| `GET /api/inventory` | 7,62 ms | 8,98 ms | 28,19 ms | 6,88 → 8,98 ms (ver nota) |
| `GET /api/inventory/lots` | 4,99 ms | 5,48 ms | 24,56 ms | 5,61 → 5,48 ms (sin cambio) |
| `GET /api/alerts` | 5,16 ms | 5,48 ms | 6,01 ms | 45,80 → 5,48 ms (~8,4× más rápido) |

### Interpretación

- `/alerts` era el único endpoint con N+1 (una consulta por lote) y el envío de ntfy en línea: pasa de ~46 ms a ~5 ms y deja de depender del número de lotes.
- `/inventory` es ligeramente más lento en este micro-benchmark de 20 medicamentos/200 lotes porque ahora se usa un `EXISTS` correlacionado y `contains_eager` en lugar de cargar todas las filas y filtrar en Python. El coste es constante y el filtrado ocurre en SQL, así que la diferencia se espera que se invierta al crecer el volumen de datos. No se ha medido con un dataset grande: requiere una prueba con la BD real.
- `lots` y `health` se mantienen dentro del ruido de medición.
- El cliente CIMA reutiliza conexiones y cachea búsquedas por 300 s; este benchmark no incluye llamadas a CIMA, por lo que su mejora no aparece aquí.

Suite final: `uv run pytest --tb=short -q`: 199 passed, 2 warnings.

## Pendiente (fuera de esta rama)

- **Alcance por usuario del catálogo `/inventory/medications`**: `list`, `get` y `delete` siguen operando sobre la tabla global `Medication`, sin filtrar por `user_id`. Cambiarlo altera el contrato y puede afectar a web/mobile/E2E; se documenta como deuda conocida y se abordará en una rama separada.
- **Medición con volumen real**: repetir el benchmark con la BD de producción y con `cima-mock` para validar la nota anterior y el ahorro de la caché de CIMA.
- `dev_token` se mantiene exclusivamente en modo `debug` para no romper el flujo de reset de contraseña de mobile.
