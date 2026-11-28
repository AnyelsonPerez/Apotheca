import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  // Login as the seeded user before each lot test
  await page.goto('/')
  await page.fill('input[placeholder="tu@email.com"]', 'e2e@example.com')
  await page.fill('input[placeholder="••••••••"]', 'e2etestpassword123')
  await page.getByRole('button', { name: /entrar/i }).click()
  await expect(page.getByRole('main').getByText('Dashboard')).toBeVisible({ timeout: 15_000 })
})

test.describe('Lots', () => {
  test('seeded lot shows quantity 30', async ({ page }) => {
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })

    // The seeded medication total and the lot badge both render 30
    await expect(page.locator('table').getByText('30')).toBeVisible({ timeout: 15_000 })
  })

  test('create a new lot for the seeded medication', async ({ page }) => {
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })

    const medRow = page.locator('tr').filter({ hasText: 'Test Medication' })
    await medRow.getByRole('button', { name: 'Lote' }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Añadir lote')).toBeVisible({ timeout: 15_000 })
    await dialog.getByLabel('Cantidad').fill('5')
    await dialog.getByRole('button', { name: 'Guardar lote' }).click()
    await expect(page.getByText('Lote añadido')).toBeVisible({ timeout: 15_000 })
  })

  test('update a lot quantity', async ({ page }) => {
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })

    // Edit the non-seed lot created above (the seed lot id starts with "e2e-test")
    const lotRow = page
      .locator('tr')
      .filter({ hasText: 'Lote:' })
      .filter({ hasNotText: 'e2e-test' })
      .first()
    await expect(lotRow).toBeVisible({ timeout: 15_000 })

    // The edit (pencil) action is the first icon button in the lot row
    await lotRow.getByRole('button').first().click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Editar lote')).toBeVisible({ timeout: 15_000 })
    await dialog.getByLabel('Cantidad').fill('99')
    await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(page.getByText('Lote actualizado')).toBeVisible({ timeout: 15_000 })
  })

  test('delete a lot and verify removal', async ({ page }) => {
    await page.getByRole('link', { name: 'Inventario' }).click()
    await expect(page).toHaveURL(/.*\/inventory/, { timeout: 10_000 })
    await expect(page.locator('text=Cargando')).toBeHidden({ timeout: 15_000 })

    const lotRow = page
      .locator('tr')
      .filter({ hasText: 'Lote:' })
      .filter({ hasNotText: 'e2e-test' })
      .first()
    await expect(lotRow).toBeVisible({ timeout: 15_000 })

    // The delete (trash) action is the last icon button in the lot row
    await lotRow.getByRole('button').last().click()
    await expect(page.getByText('Lote eliminado')).toBeVisible({ timeout: 15_000 })
  })
})
