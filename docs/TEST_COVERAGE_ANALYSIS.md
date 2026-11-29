# Análisis de Cobertura de Tests — Apotheca

> Fecha: 2026-11-28
> Estado: Análisis inicial + Plan de implementación

---

## 1. Resumen Ejecutivo

Apotheca es un monorepo con tres aplicaciones (API Python, Web React, Mobile React Native) más una suite E2E con Playwright. El estado actual de cobertura es **desigual**: la API tiene una cobertura aceptable (73%) pero con puntos ciegos críticos; el frontend web está muy por debajo de su potencial (17%); y el móvil apenas está testado (2%). El plan propuesto busca llevar todas las capas por encima del **80%** y abrir el abanico de tipos de test (smoke, unitarios, integración, E2E) con una estrategia por capas (testing pyramid).

---

## 2. Métricas Actuales

### 2.1 API (Python — pytest + pytest-cov)

| Métrica | Valor |
|---|---|
| Tests totales | **83** |
| Tests pasando | 83 (100%) |
| **Cobertura de líneas** | **73%** |
| Branch coverage | Habilitada |
| Tiempo de ejecución | ~6s |

#### Cobertura por módulo

| Módulo | Stmts | Miss | Cover | Estado | Líneas sin cubrir |
|---|---|---|---|---|---|
| `app.py` | 29 | 8 | 72% | ⚠️ | lifespan (14-20), health degraded (57-58) |
| `cima.py` | 28 | 3 | 84% | ⚠️ | singleton `get_cima_client` (43-45) |
| `config.py` | 17 | 0 | 100% | ✅ | — |
| `database.py` | 14 | 4 | 71% | ⚠️ | `get_db` generator (24-28) |
| `deps.py` | 23 | 4 | 78% | ⚠️ | errores de auth (21-22, 28, 36) |
| `models.py` | 124 | 0 | 100% | ✅ | — |
| `routers/alerts.py` | 53 | 8 | 84% | ⚠️ | notificación ntfy (34-44), branches |
| `routers/auth.py` | 87 | 3 | 94% | ✅ | refresh user-not-found (85, 94), confirm (133) |
| `routers/cima.py` | 101 | 86 | **11%** | 🔴 | search (24-128), barcode (151-219), detail (235-250) |
| `routers/inventory.py` | 105 | 7 | 91% | ✅ | helpers (25, 35), error CIMA (54-55, 58) |
| `routers/settings.py` | 19 | 0 | 100% | ✅ | — |
| `schemas.py` | 13 | 0 | 100% | ✅ | — |
| `schemas_cima.py` | 50 | 50 | **0%** | 🔴 | 1-70 (sin tests) |
| `schemas_inventory.py` | 54 | 0 | 100% | ✅ | — |
| `security.py` | 26 | 0 | 100% | ✅ | — |
| `seed.py` | 18 | 6 | 67% | ⚠️ | inserción de settings (23-28, 32) |

#### Tests existentes por tipo

| Tipo de test | Archivos | # Tests | Foco |
|---|---|---|---|
| **Smoke** | `test_smoke.py` | 1 | Health endpoint |
| **Unitarios** | `test_security.py`, `test_dose_consumption.py`, `test_cima.py` | 23 | JWT, hashing, consumo de dosis, cliente CIMA |
| **Integración** | `test_auth.py`, `test_inventory.py`, `test_alerts.py`, `test_settings.py` | 59 | Routers completos vía TestClient |

---

### 2.2 Web (React — vitest + @vitest/coverage-v8)

| Métrica | Valor |
|---|---|
| Tests totales | **27** |
| Tests pasando | 27 (100%) |
| **Cobertura de statements** | **17.44%** |
| Branch coverage | 73.84% |
| Function coverage | 41.66% |

#### Cobertura por archivo

| Archivo | Stmts | Cover | Estado |
|---|---|---|---|
| `api/client.ts` | — | **95.52%** | ✅ |
| `api/hooks.ts` | — | 21.48% | 🔴 |
| `api/types.ts` | — | 0% | 🔴 |
| `components/MainLayout.tsx` | — | 100% | ✅ |
| `components/BarcodeScannerModal.tsx` | — | 0% | 🔴 |
| `hooks/useAuth.tsx` | — | 89.47% | ✅ |
| `pages/AuthPage.tsx` | — | 90.17% | ✅ |
| `pages/DashboardPage.tsx` | — | 0% | 🔴 |
| `pages/InventoryPage.tsx` | — | 0% | 🔴 |
| `pages/SearchPage.tsx` | — | 0% | 🔴 |
| `pages/SettingsPage.tsx` | — | 0% | 🔴 |
| `pages/AppDownloadPage.tsx` | — | 0% | 🔴 |
| `routes/AppRoutes.tsx` | — | 0% | 🔴 |
| `App.tsx` | — | 0% | 🔴 |

---

### 2.3 Mobile (React Native — vitest)

| Métrica | Valor |
|---|---|
| Tests totales | **13** |
| Tests pasando | 13 (100%) |
| **Cobertura de statements** | **1.99%** |
| Branch coverage | 46.87% |

#### Cobertura por archivo

| Archivo | Cover | Estado |
|---|---|---|
| `api/client.ts` | 34.54% | 🔴 (solo URL helpers testados, no apiFetch/refresh) |
| Todo el resto | 0% | 🔴 |

---

### 2.4 E2E (Playwright)

| Métrica | Valor |
|---|---|
| Specs | **3** (smoke, auth, inventory) |
| Tests | 7 |
| Browser | Chromium |
| Docker stack | Sí (docker-compose test) |

#### Cobertura funcional E2E

| Área | Cubierto | Estado |
|---|---|---|
| Smoke (carga + login form) | ✅ | — |
| Registro de usuario | ✅ | — |
| Login + logout | ✅ | — |
| Login con error | ✅ | — |
| Navegación a inventario | ✅ (básico) | ⚠️ Sin CRUD |
| Navegación a búsqueda | ✅ (básico) | ⚠️ Sin búsqueda real |
| CRUD de medicamentos | ❌ | 🔴 |
| CRUD de lotes | ❌ | 🔴 |
| Alertas | ❌ | 🔴 |
| Settings | ❌ | 🔴 |
| Escáner de código de barras | ❌ | 🔴 |
| Descarga de APK | ❌ | 🔴 |

---

### 2.5 Pipeline CI (GitHub Actions)

| Job |Qué hace | Coverage |
|---|---|---|
| `api` | pytest + pyright | ✅ Sube `coverage.xml` |
| `web` | vitest + build | ✅ Sube `lcov.info` |
| `mobile` | vitest + tsc | ✅ Sube `lcov.info` |
| `e2e` | Playwright + Docker | Sin coverage |
| `sonar` | SonarQube scan + Quality Gate | Consolida todo |

---

## 3. Análisis de Gaps

### 3.1 API — Gaps críticos

| Prioridad | Gap | Impacto | Líneas afectadas |
|---|---|---|---|
| 🔴 P0 | `routers/cima.py` al 11% | Search, barcode y detail sin tests | 24-128, 151-219, 235-250 |
| 🔴 P0 | `schemas_cima.py` al 0% | Schemas de CIMA sin validar | 1-70 |
| 🟡 P1 | `app.py` lifespan y health degraded | Inicialización y fallo de DB | 14-20, 57-58 |
| 🟡 P1 | `routers/alerts.py` notificación ntfy | Notificaciones no testadas | 34-44 |
| 🟡 P1 | `deps.py` casos de error de auth | Token inválido, usuario no encontrado | 21-22, 28, 36 |
| 🟢 P2 | `seed.py` inserción de settings | Seed de configuración | 23-28, 32 |
| 🟢 P2 | `cima.py` singleton | Inicialización del cliente | 43-45 |
| 🟢 P2 | `database.py` get_db | Generator de sesión | 24-28 |

### 3.2 Web — Gaps críticos

| Prioridad | Gap | Impacto |
|---|---|---|
| 🔴 P0 | `pages/InventoryPage.tsx` 0% | Página principal de inventario sin test |
| 🔴 P0 | `pages/SearchPage.tsx` 0% | Búsqueda de medicamentos sin test |
| 🔴 P0 | `pages/SettingsPage.tsx` 0% | Configuración sin test |
| 🔴 P0 | `pages/DashboardPage.tsx` 0% | Dashboard sin test |
| 🔴 P0 | `api/hooks.ts` 21% | Hooks de TanStack Query sin test |
| 🟡 P1 | `components/BarcodeScannerModal.tsx` 0% | Escáner sin test |
| 🟡 P1 | `pages/AppDownloadPage.tsx` 0% | Página de descarga sin test |
| 🟡 P1 | `routes/AppRoutes.tsx` 0% | Routing/protección de rutas sin test |

### 3.3 Mobile — Gaps críticos

| Prioridad | Gap | Impacto |
|---|---|---|
| 🔴 P0 | `api/client.ts` apiFetch/refresh 34% | Cliente HTTP sin test de fetch/refresh |
| 🔴 P0 | `context/AuthContext.tsx` 0% | Contexto de auth sin test |
| 🔴 P0 | `app/login.tsx` 0% | Login móvil sin test |
| 🔴 P0 | `app/(tabs)/inventory.tsx` 0% | Inventario móvil sin test |
| 🔴 P0 | `app/(tabs)/search.tsx` 0% | Búsqueda móvil sin test |
| 🟡 P1 | `hooks/` 0% | use-debounce, use-toast sin test |
| 🟡 P1 | `components/` 0% | AddLotModal, ErrorView, ToastSnackbar sin test |

### 3.4 E2E — Gaps críticos

| Prioridad | Gap | Impacto |
|---|---|---|
| 🔴 P0 | Sin CRUD de medicamentos/lotres vía UI | Flujo principal no cubierto |
| 🟡 P1 | Sin test de alertas | Alertas no verificadas end-to-end |
| 🟡 P1 | Sin test de settings | Configuración no verificada |
| 🟡 P1 | Solo Chromium | Sin Firefox/Webkit/móvil |

---

## 4. Estrategia: Pirámide de Tests

La pirámide de tests define la distribución ideal entre tipos de test:

```
           /\
          /  \         E2E (Playwright)
         /----\        ~15% — flujos completos críticos
        /      \
       /        \      Integración (TestClient / MSW)
      /----------\     ~30% — routers, API client + DB
     /            \
    /              \   Unitarios (vitest / pytest)
   /----------------\  ~55% — funciones puras, hooks, componentes
  /                  \
 /                    \ Smoke
/----------------------\ ~hace check rápido de arranque
```

### Distribución objetivo por capa

| Capa | Herramienta | % del total | Foco |
|---|---|---|---|
| **Smoke** | pytest (API), vitest (web/mobile), Playwright | ~5% | App arranca, endpoints básicos |
| **Unitarios** | pytest, vitest | ~50% | Funciones puras, hooks, componentes aislados, schemas |
| **Integración** | pytest + TestClient, vitest + MSW | ~30% | Routers con DB, components con providers |
| **E2E** | Playwright | ~15% | Flujos de usuario completos |

---

## 5. Plan de Implementación

### Fase 1: API — Cerrar gaps críticos (Objetivo: 73% → 90%)

| # | Tarea | Tipo | Archivos | Estimación |
|---|---|---|---|---|
| 1.1 | Tests de `routers/cima.py` (search, barcode, detail) | Integración | `tests/test_cima_router.py` (nuevo) | 4h |
| 1.2 | Tests de `schemas_cima.py` | Unitarios | `tests/test_schemas_cima.py` (nuevo) | 1h |
| 1.3 | Test de `app.py` lifespan + health degraded | Integración | `tests/test_app.py` (nuevo) | 1h |
| 1.4 | Tests de notificación ntfy en `alerts.py` | Integración | ampliar `tests/test_alerts.py` | 2h |
| 1.5 | Tests de errores de auth en `deps.py` | Unitarios | ampliar `tests/test_security.py` | 1h |
| 1.6 | Tests de `seed.py` inserción + idempotencia | Unitarios | `tests/test_seed.py` (nuevo) | 1h |
| 1.7 | Tests de `database.py` get_db + `cima.py` singleton | Unitarios | ampliar tests existentes | 1h |

**Resultado esperado:** API ≥ 90% cobertura

---

### Fase 2: Web — Cobertura de páginas y hooks (Objetivo: 17% → 80%)

| # | Tarea | Tipo | Archivos | Estimación |
|---|---|---|---|---|
| 2.1 | Tests de `api/hooks.ts` (useInventory, useAlerts, useSettings, mutations) | Unitarios + MSW | `src/api/hooks.test.ts` (nuevo) | 3h |
| 2.2 | Tests de `pages/InventoryPage.tsx` | Integración (MSW + RTL) | `src/pages/InventoryPage.test.tsx` (nuevo) | 4h |
| 2.3 | Tests de `pages/SearchPage.tsx` | Integración (MSW + RTL) | `src/pages/SearchPage.test.tsx` (nuevo) | 3h |
| 2.4 | Tests de `pages/SettingsPage.tsx` | Integración (MSW + RTL) | `src/pages/SettingsPage.test.tsx` (nuevo) | 2h |
| 2.5 | Tests de `pages/DashboardPage.tsx` | Integración (MSW + RTL) | `src/pages/DashboardPage.test.tsx` (nuevo) | 2h |
| 2.6 | Tests de `pages/AppDownloadPage.tsx` | Unitarios | `src/pages/AppDownloadPage.test.tsx` (nuevo) | 1h |
| 2.7 | Tests de `components/BarcodeScannerModal.tsx` | Unitarios | `src/components/BarcodeScannerModal.test.tsx` (nuevo) | 2h |
| 2.8 | Tests de `routes/AppRoutes.tsx` (protección de rutas) | Integración | `src/routes/AppRoutes.test.tsx` (nuevo) | 2h |
| 2.9 | Ampliar MSW handlers (inventory, alerts, medications, lots, cima) | Infra | ampliar `src/test/mocks/handlers.ts` | 2h |

**Resultado esperado:** Web ≥ 80% cobertura

---

### Fase 3: Mobile — Base de tests (Objetivo: 2% → 60%)

> El móvil tiene menor prioridad operativa; el objetivo es más modesto pero debe cubrir los flujos críticos.

| # | Tarea | Tipo | Archivos | Estimación |
|---|---|---|---|---|
| 3.1 | Tests de `api/client.ts` apiFetch + refresh flow | Unitarios | ampliar `src/api/client.test.ts` | 2h |
| 3.2 | Tests de `context/AuthContext.tsx` | Unitarios | `src/context/AuthContext.test.tsx` (nuevo) | 2h |
| 3.3 | Tests de `hooks/use-debounce.ts` y `hooks/use-toast.ts` | Unitarios | `src/hooks/*.test.ts` (nuevos) | 1h |
| 3.4 | Tests de `app/login.tsx` | Integración | `src/app/login.test.tsx` (nuevo) | 3h |
| 3.5 | Tests de `app/(tabs)/inventory.tsx` | Integración | `src/app/(tabs)/inventory.test.tsx` (nuevo) | 3h |
| 3.6 | Tests de `app/(tabs)/search.tsx` | Integración | `src/app/(tabs)/search.test.tsx` (nuevo) | 2h |
| 3.7 | Tests de `components/` (AddLotModal, ErrorView, ToastSnackbar) | Unitarios | `src/components/*.test.tsx` (nuevos) | 2h |

**Resultado esperado:** Mobile ≥ 60% cobertura

---

### Fase 4: E2E — Flujos completos (Objetivo: 7 → 20+ tests)

| # | Tarea | Tipo | Archivos | Estimación |
|---|---|---|---|---|
| 4.1 | E2E: CRUD completo de medicamentos | E2E | `e2e/medications.spec.ts` (nuevo) | 3h |
| 4.2 | E2E: CRUD completo de lotes | E2E | `e2e/lots.spec.ts` (nuevo) | 3h |
| 4.3 | E2E: Alertas (caducidad + agotamiento) | E2E | `e2e/alerts.spec.ts` (nuevo) | 2h |
| 4.4 | E2E: Settings (ver + actualizar) | E2E | `e2e/settings.spec.ts` (nuevo) | 1h |
| 4.5 | E2E: Búsqueda de medicamentos | E2E | `e2e/search.spec.ts` (nuevo) | 2h |
| 4.6 | E2E: Escáner de código de barras (mock cámara) | E2E | `e2e/barcode.spec.ts` (nuevo) | 2h |
| 4.7 | Añadir Firefox + Mobile viewport a proyectos Playwright | Config | `e2e/playwright.config.ts` | 1h |

**Resultado esperado:** E2E con cobertura de todos los flujos principales

---

### Fase 5: CI/CD + Calidad (Objetivo: gates de calidad)

| # | Tarea | Tipo | Archivos | Estimación |
|---|---|---|---|---|
| 5.1 | Añadir gate de coverage mínimo en CI (API ≥ 80%, web ≥ 70%) | Config | `.github/workflows/ci.yml` | 1h |
| 5.2 | Añadir `pytest --cov-fail-under=80` en pyproject.toml | Config | `apps/api/pyproject.toml` | 0.5h |
| 5.3 | Configurar `coverage.thresholds` en vitest configs | Config | `vitest.config.ts` (web + mobile) | 0.5h |
| 5.4 | Añadir badge de coverage en README | Docs | `README.md` | 0.5h |
| 5.5 | Añadir job de mutación testing (opcional, con mutmut) | Infra | nuevo workflow | 4h |

**Resultado esperado:** CI impide merges que bajen el coverage

---

## 6. Métricas Objetivo

| Capa | Coverage actual | Objetivo Fase 1-2 | Objetivo final |
|---|---|---|---|
| **API** | 73% | ≥ 90% | ≥ 90% |
| **Web** | 17% | ≥ 80% | ≥ 85% |
| **Mobile** | 2% | — | ≥ 60% |
| **E2E** | 7 tests | — | ≥ 20 tests |
| **Total tests** | 130 (83+27+13+7) | — | ≥ 300+ |

### Métricas por tipo de test (objetivo)

| Tipo de test | Actual | Objetivo | % del total |
|---|---|---|---|
| **Smoke** | 1 (API) | 4 (API+web+mobile+E2E) | ~5% |
| **Unitarios** | 23 (API) + 11 (web) + 13 (mobile) = 47 | ≥ 160 | ~50% |
| **Integración** | 59 (API) + 16 (web) = 75 | ≥ 100 | ~30% |
| **E2E** | 7 | ≥ 20 | ~15% |

---

## 7. Priorización y Roadmap

### Sprint 1 (Semana 1-2): API crítica
- [ ] 1.1 Tests de `routers/cima.py` — **el gap más grande de todo el repo**
- [ ] 1.2 Tests de `schemas_cima.py`
- [ ] 1.3 Tests de `app.py`
- [ ] 1.4 Tests de notificación ntfy
- [ ] 1.5-1.7 Tests de deps, seed, database

**Entregable:** API ≥ 90% coverage

### Sprint 2 (Semana 3-4): Web crítica
- [ ] 2.1 Tests de hooks
- [ ] 2.2-2.5 Tests de páginas (Inventory, Search, Settings, Dashboard)
- [ ] 2.9 Ampliar mocks MSW

**Entregable:** Web ≥ 80% coverage

### Sprint 3 (Semana 5): E2E
- [ ] 4.1-4.5 E2E de CRUD y flujos principales
- [ ] 4.7 Multi-browser

**Entregable:** E2E con cobertura de flujos críticos

### Sprint 4 (Semana 6): Mobile + CI gates
- [ ] 3.1-3.7 Tests móviles
- [ ] 5.1-5.4 CI coverage gates + badges

**Entregable:** Mobile ≥ 60%, CI con gates de calidad

---

## 8. Riesgos y Consideraciones

| Riesgo | Mitigación |
|---|---|
| `routers/cima.py` tiene lógica compleja de barcode/búsqueda multi-palabra | Empezar con tests del router usando `patch_cima` (ya existe el mock) |
| `BarcodeScannerModal` usa APIs de cámara (`@zxing/browser`) | Mockear `@zxing/browser` en vitest |
| E2E de código de barras requiere cámara real | Usar `page.route()` para interceptar la llamada API tras el escaneo |
| Mobile testing con Expo puede ser lento | Priorizar tests lógicos (hooks, api client) sobre tests de pantalla |
| CI con coverage gates puede romper builds existentes | Empezar con thresholds bajos e ir subiendo gradualmente |

---

## 9. Resumen de Archivos a Crear

### API (Python)
```
apps/api/tests/
├── test_cima_router.py      (nuevo — routers/cima.py)
├── test_schemas_cima.py     (nuevo — schemas_cima.py)
├── test_app.py              (nuevo — app.py lifespan + health)
└── test_seed.py             (nuevo — seed.py)
```

### Web (React)
```
apps/web/src/
├── api/hooks.test.ts            (nuevo)
├── pages/InventoryPage.test.tsx  (nuevo)
├── pages/SearchPage.test.tsx     (nuevo)
├── pages/SettingsPage.test.tsx   (nuevo)
├── pages/DashboardPage.test.tsx  (nuevo)
├── pages/AppDownloadPage.test.tsx (nuevo)
├── components/BarcodeScannerModal.test.tsx (nuevo)
└── routes/AppRoutes.test.tsx     (nuevo)
```

### Mobile (React Native)
```
apps/mobile/src/
├── context/AuthContext.test.tsx          (nuevo)
├── hooks/use-debounce.test.ts           (nuevo)
├── hooks/use-toast.test.ts              (nuevo)
├── app/login.test.tsx                   (nuevo)
├── app/(tabs)/inventory.test.tsx        (nuevo)
├── app/(tabs)/search.test.tsx           (nuevo)
├── components/AddLotModal.test.tsx      (nuevo)
├── components/ErrorView.test.tsx         (nuevo)
└── components/ToastSnackbar.test.tsx     (nuevo)
```

### E2E (Playwright)
```
e2e/
├── medications.spec.ts   (nuevo)
├── lots.spec.ts          (nuevo)
├── alerts.spec.ts        (nuevo)
├── settings.spec.ts      (nuevo)
├── search.spec.ts        (nuevo)
└── barcode.spec.ts       (nuevo)
```

---

## 10. Configuración de Coverage Gates

### API — `apps/api/pyproject.toml`
```toml
[tool.coverage.run]
source = ["src/apotheca_api"]
branch = true

[tool.pytest.ini_options]
testpaths = ["tests"]
asyncio_mode = "auto"
addopts = "--cov --cov-fail-under=80"
```

### Web — `apps/web/vitest.config.ts`
```ts
coverage: {
  provider: 'v8',
  reporter: ['lcov', 'text'],
  include: ['src/**/*.{ts,tsx}'],
  exclude: ['src/test/**', 'src/**/*.test.*', 'src/main.tsx'],
  thresholds: {
    statements: 70,
    branches: 70,
    functions: 70,
    lines: 70,
  },
},
```

### Mobile — `apps/mobile/vitest.config.ts`
```ts
coverage: {
  provider: 'v8',
  reporter: ['lcov', 'text'],
  include: ['src/**/*.{ts,tsx}'],
  exclude: ['src/test/**', 'src/**/*.test.*'],
  thresholds: {
    statements: 50,
    branches: 50,
    functions: 50,
    lines: 50,
  },
},
```

---

*Documento generado como parte del análisis de cobertura de tests de Apotheca.*
