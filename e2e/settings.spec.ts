import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  // Login as the seeded user before each settings test
  await page.goto('/')
  await page.fill('input[placeholder="tu@email.com"]', 'e2e@example.com')
  await page.fill('input[placeholder="••••••••"]', 'e2etestpassword123')
  await page.getByRole('button', { name: /entrar/i }).click()
  await expect(page.getByRole('main').getByText('Dashboard')).toBeVisible({ timeout: 15_000 })
})

test.describe('Settings', () => {
  test('settings list is visible', async ({ page }) => {
    await page.getByRole('link', { name: 'Ajustes' }).click()
    await expect(page).toHaveURL(/.*\/settings/, { timeout: 10_000 })
    await expect(page.getByRole('main').getByText('Ajustes')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByLabel('Días de aviso de caducidad')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByLabel('Días de aviso de agotamiento')).toBeVisible({ timeout: 15_000 })
  })

  test('update a setting value and verify it persists', async ({ page }) => {
    await page.getByRole('link', { name: 'Ajustes' }).click()
    await expect(page).toHaveURL(/.*\/settings/, { timeout: 10_000 })

    const expiryField = page.getByLabel('Días de aviso de caducidad')
    await expect(expiryField).toBeVisible({ timeout: 15_000 })
    await expiryField.fill('45')

    // The "Guardar" button next to the first setting saves it
    await page.getByRole('button', { name: 'Guardar' }).first().click()
    await expect(page.getByText('Configuración guardada')).toBeVisible({ timeout: 15_000 })

    // Reload and confirm the value persisted
    await page.reload()
    await expect(page.getByLabel('Días de aviso de caducidad')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByLabel('Días de aviso de caducidad')).toHaveValue('45')
  })
})
