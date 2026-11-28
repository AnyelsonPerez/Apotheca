import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  // Login as the seeded user before each barcode test
  await page.goto('/')
  await page.fill('input[placeholder="tu@email.com"]', 'e2e@example.com')
  await page.fill('input[placeholder="••••••••"]', 'e2etestpassword123')
  await page.getByRole('button', { name: /entrar/i }).click()
  await expect(page.getByRole('main').getByText('Dashboard')).toBeVisible({ timeout: 15_000 })
})

test.describe('Barcode scanner', () => {
  test('barcode scanner button is present on the search page', async ({ page }) => {
    await page.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/.*\/search/, { timeout: 10_000 })
    await expect(page.getByRole('button', { name: 'Escanear código de barras' })).toBeVisible({ timeout: 15_000 })
  })

  test('clicking the scanner button opens the scanner dialog', async ({ page }) => {
    await page.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/.*\/search/, { timeout: 10_000 })

    await page.getByRole('button', { name: 'Escanear código de barras' }).click()

    // The scanner modal opens (camera access itself can't be exercised in CI)
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 15_000 })

    // Close it to leave a clean state
    await page.getByRole('button', { name: 'Cerrar' }).click()
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 10_000 })
  })
})
