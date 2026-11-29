import { test, expect } from '@playwright/test'

/** Mock CIMA search response at the browser level. The backend CIMA
 *  base URL points to the mock server in Docker, but we also intercept
 *  the search endpoint here to keep tests deterministic regardless of
 *  timing or network conditions inside the Docker stack. */
const mockCimaSearchResponse = {
  inventory: [],
  cima: [
    {
      nregistro: '789012',
      nombre: 'Ibuprofeno 400mg',
      pactivos: 'Ibuprofeno',
      labtitular: 'Lab C',
      dosis: '400 mg',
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
  // Login as the seeded user before each medications test
  await page.goto('/')
  await page.fill('input[placeholder="tu@email.com"]', 'e2e@example.com')
  await page.fill('input[placeholder="••••••••"]', 'e2etestpassword123')
  await page.getByRole('button', { name: /entrar/i }).click()
  await expect(page.getByRole('main').getByText('Dashboard')).toBeVisible({ timeout: 15_000 })
})

test.describe('Medications', () => {
  test('inventory table shows the seeded medication', async ({ page }) => {
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })
    await expect(page.locator('table')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Test Medication', { exact: true })).toBeVisible({ timeout: 15_000 })
  })

  test('seeded medication details are visible', async ({ page }) => {
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })

    // Name, laboratory and total quantity are all rendered in the medication row
    await expect(page.getByText('Test Medication', { exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('TestLab')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('table').getByText('30').first()).toBeVisible({ timeout: 15_000 })
  })

  test('delete a medication and verify it disappears', async ({ page }) => {
    await mockCimaSearch(page)

    // First, add a medication from search so we don't delete the seeded one
    await page.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/.*\/search/, { timeout: 10_000 })
    await page.getByPlaceholder(/Busca por nombre o principio activo/).fill('ibuprofeno')
    const addBtn = page.getByRole('button', { name: /^Añadir$/ }).first()
    await expect(addBtn).toBeVisible({ timeout: 15_000 })
    await addBtn.click()
    const addDialog = page.getByRole('dialog')
    await expect(addDialog.getByText('Añadir lote')).toBeVisible({ timeout: 15_000 })
    await addDialog.getByLabel('Cantidad').fill('5')
    await addDialog.getByRole('button', { name: /^Guardar$/ }).click()
    await expect(page.getByText('Lote guardado')).toBeVisible({ timeout: 15_000 })

    // Navigate to inventory and delete the added medication
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })

    const medRow = page.locator('tr').filter({ hasText: 'Ibuprofeno 400mg' })
    await expect(medRow).toBeVisible({ timeout: 15_000 })

    // The delete (trash) button is the icon-only action in the row
    await medRow.getByRole('button').filter({ hasNotText: 'Lote' }).click()

    await expect(page.getByText('Medicamento eliminado')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText('Ibuprofeno 400mg', { exact: true })).toBeHidden({ timeout: 15_000 })
  })

  test('add a medication from search to inventory', async ({ page }) => {
    await mockCimaSearch(page)

    await page.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/.*\/search/, { timeout: 10_000 })
    await page.getByPlaceholder(/Busca por nombre o principio activo/).fill('ibuprofeno')

    // CIMA results from the mocked response
    const addBtn = page.getByRole('button', { name: /^Añadir$/ }).first()
    await expect(addBtn).toBeVisible({ timeout: 15_000 })
    await addBtn.click()

    // The lot modal opens to capture quantity/expiry before saving
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Añadir lote')).toBeVisible({ timeout: 15_000 })
    await dialog.getByLabel('Cantidad').fill('10')
    await dialog.getByRole('button', { name: /^Guardar$/ }).click()
    await expect(page.getByText('Lote guardado')).toBeVisible({ timeout: 15_000 })

    // The added medication should now appear in the inventory list
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })
    await expect(page.getByText('Sin medicamentos')).toBeHidden({ timeout: 15_000 })

    // Clean up the medication we added so it doesn't affect other tests
    const medRow = page.locator('tr').filter({ hasText: 'Ibuprofeno 400mg' })
    if (await medRow.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await medRow.getByRole('button').filter({ hasNotText: 'Lote' }).click()
      await expect(page.getByText('Medicamento eliminado')).toBeVisible({ timeout: 15_000 })
    }
  })
})
