import { test, expect } from '@playwright/test'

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
    await expect(page.locator('table').getByText('30')).toBeVisible({ timeout: 15_000 })
  })

  test('delete a medication and verify it disappears', async ({ page }) => {
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })

    // The main medication row contains the medication name (lot rows do not)
    const medRow = page.locator('tr').filter({ hasText: 'Test Medication' })
    await expect(medRow).toBeVisible({ timeout: 15_000 })

    // The delete (trash) button is the icon-only action in the row
    await medRow.getByRole('button').filter({ hasNotText: 'Lote' }).click()

    await expect(page.getByText('Medicamento eliminado')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText('Test Medication', { exact: true })).toBeHidden({ timeout: 15_000 })
  })

  test('add a medication from search to inventory', async ({ page }) => {
    await page.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/.*\/search/, { timeout: 10_000 })
    await page.getByPlaceholder(/Busca por nombre o principio activo/).fill('ibuprofeno')

    // CIMA results can take a while to load
    const addBtn = page.getByRole('button', { name: /^Añadir$/ }).first()
    await expect(addBtn).toBeVisible({ timeout: 30_000 })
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
  })
})
