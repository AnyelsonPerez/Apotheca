import { test, expect } from '@playwright/test'

const mockCimaSearchResponse = {
  inventory: [],
  cima: [
    {
      nregistro: '789013',
      nombre: 'Paracetamol 500mg',
      pactivos: 'Paracetamol',
      labtitular: 'Lab D',
      dosis: '500 mg',
      cpresc: 'Sin Receta',
      comerc: true,
      in_inventory: false,
    },
  ],
  total_cima: 1,
  page: 1,
  page_size: 25,
}

/** Intercept CIMA search at the browser level for deterministic results.
 *  The backend's CIMA call for medication creation goes to the mock server
 *  configured via APOTHECA_CIMA_BASE_URL in docker-compose.test.yml. */
function mockCimaSearch(page: import('@playwright/test').Page) {
  return page.route('**/api/cima/search**', (route) =>
    route.fulfill({ json: mockCimaSearchResponse }),
  )
}

test.beforeEach(async ({ page }) => {
  // Login as the seeded user before each search test
  await page.goto('/')
  await page.fill('input[placeholder="tu@email.com"]', 'e2e@example.com')
  await page.fill('input[placeholder="••••••••"]', 'e2etestpassword123')
  await page.getByRole('button', { name: /entrar/i }).click()
  await expect(page.getByRole('main').getByText('Dashboard')).toBeVisible({ timeout: 15_000 })
})

test.describe('Search', () => {
  test('search input is visible and accepts text', async ({ page }) => {
    await page.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/.*\/search/, { timeout: 10_000 })

    const searchInput = page.getByPlaceholder(/Busca por nombre o principio activo/)
    await expect(searchInput).toBeVisible({ timeout: 10_000 })
    await searchInput.fill('paracetamol')
    await expect(searchInput).toHaveValue('paracetamol')
  })

  test('search results appear after typing', async ({ page }) => {
    await mockCimaSearch(page)

    await page.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/.*\/search/, { timeout: 10_000 })

    const searchInput = page.getByPlaceholder(/Busca por nombre o principio activo/)
    await searchInput.fill('paracetamol')

    // CIMA results section should render from the mocked response
    await expect(page.getByText(/Resultados de CIMA/)).toBeVisible({ timeout: 15_000 })
  })

  test('add a CIMA result to inventory', async ({ page }) => {
    await mockCimaSearch(page)

    await page.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/.*\/search/, { timeout: 10_000 })
    await page.getByPlaceholder(/Busca por nombre o principio activo/).fill('paracetamol')

    const addBtn = page.getByRole('button', { name: /^Añadir$/ }).first()
    await expect(addBtn).toBeVisible({ timeout: 15_000 })
    await addBtn.click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Añadir lote')).toBeVisible({ timeout: 15_000 })
    await dialog.getByLabel('Cantidad').fill('10')
    await dialog.getByRole('button', { name: /^Guardar$/ }).click()
    await expect(page.getByText('Lote guardado')).toBeVisible({ timeout: 15_000 })

    // The mocked search always returns inventory: [], so we can't verify
    // via the search page's "En tu inventario" section. Instead, navigate
    // to the inventory page (real backend) to verify the medication was added,
    // then clean it up so it doesn't affect other tests.
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })
    const medRow = page.locator('tr').filter({ hasText: 'Paracetamol 500mg' })
    await expect(medRow).toBeVisible({ timeout: 15_000 })
    await medRow.getByRole('button').filter({ hasNotText: 'Lote' }).click()
    await expect(page.getByText('Medicamento eliminado')).toBeVisible({ timeout: 15_000 })
  })
})
