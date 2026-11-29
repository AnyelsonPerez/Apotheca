import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  // Login as the seeded user before each lot test
  await page.goto('/')
  await page.fill('input[placeholder="tu@email.com"]', 'e2e@example.com')
  await page.fill('input[placeholder="••••••••"]', 'e2etestpassword123')
  await page.getByRole('button', { name: /entrar/i }).click()
  await expect(page.getByRole('main').getByText('Dashboard')).toBeVisible({ timeout: 15_000 })
})

async function openLotDialogForSeededMed(page: import('@playwright/test').Page) {
  await page.getByRole('link', { name: 'Inventario' }).click()
  await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
  await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })

  const medRow = page.locator('tr').filter({ hasText: 'Test Medication' })
  await medRow.getByRole('button', { name: 'Lote' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Añadir lote')).toBeVisible({ timeout: 15_000 })
  return dialog
}

test.describe('Lots', () => {
  test('seeded lot shows quantity 30', async ({ page }) => {
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })

    // The seeded medication total and the lot badge both render 30
    await expect(page.locator('table').getByText('30').first()).toBeVisible({ timeout: 15_000 })
  })

  test('create a new lot for the seeded medication', async ({ page }) => {
    const dialog = await openLotDialogForSeededMed(page)
    await dialog.getByLabel('Cantidad').fill('55')
    await dialog.getByRole('button', { name: 'Guardar lote' }).click()
    await expect(page.getByText('Lote añadido')).toBeVisible({ timeout: 15_000 })

    // Clean up the lot we just created so it doesn't affect other tests
    const lotRow = page
      .locator('tr')
      .filter({ hasText: '55' })
      .filter({ hasNotText: 'e2e-test' })
    if (await lotRow.isVisible()) {
      await lotRow.getByRole('button').last().click()
      await expect(page.getByText('Lote eliminado')).toBeVisible({ timeout: 15_000 })
    }
  })

  test('update a lot quantity', async ({ page }) => {
    const createDialog = await openLotDialogForSeededMed(page)
    // Use a distinctive quantity so we can target this exact lot later
    await createDialog.getByLabel('Cantidad').fill('51')
    await createDialog.getByRole('button', { name: 'Guardar lote' }).click()
    await expect(page.getByText('Lote añadido')).toBeVisible({ timeout: 15_000 })

    // Target the lot we just created by its unique quantity (seed lot has 30)
    const lotRow = page
      .locator('tr')
      .filter({ hasText: '51' })
      .filter({ hasNotText: 'e2e-test' })
    await expect(lotRow).toBeVisible({ timeout: 15_000 })

    await lotRow.getByRole('button').first().click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Editar lote')).toBeVisible({ timeout: 15_000 })
    await dialog.getByLabel('Cantidad').fill('99')
    await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(page.getByText('Lote actualizado')).toBeVisible({ timeout: 15_000 })

    // Clean up the lot we created (now shows quantity 99 after the update)
    const updatedLotRow = page
      .locator('tr')
      .filter({ hasText: '99' })
      .filter({ hasNotText: 'e2e-test' })
    if (await updatedLotRow.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await updatedLotRow.getByRole('button').last().click()
      await expect(page.getByText('Lote eliminado')).toBeVisible({ timeout: 15_000 })
    }
  })

  test('delete a lot and verify removal', async ({ page }) => {
    const createDialog = await openLotDialogForSeededMed(page)
    // Use a distinctive quantity so we can target this exact lot later
    await createDialog.getByLabel('Cantidad').fill('37')
    await createDialog.getByRole('button', { name: 'Guardar lote' }).click()
    await expect(page.getByText('Lote añadido')).toBeVisible({ timeout: 15_000 })

    // Target the lot we just created by its unique quantity (seed lot has 30)
    const lotRow = page
      .locator('tr')
      .filter({ hasText: '37' })
      .filter({ hasNotText: 'e2e-test' })
    await expect(lotRow).toBeVisible({ timeout: 15_000 })

    await lotRow.getByRole('button').last().click()
    await expect(page.getByText('Lote eliminado')).toBeVisible({ timeout: 15_000 })
    await expect(lotRow).toBeHidden({ timeout: 15_000 })
  })
})
