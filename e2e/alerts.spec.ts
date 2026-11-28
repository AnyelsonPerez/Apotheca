import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  // Login as the seeded user before each alerts test
  await page.goto('/')
  await page.fill('input[placeholder="tu@email.com"]', 'e2e@example.com')
  await page.fill('input[placeholder="••••••••"]', 'e2etestpassword123')
  await page.getByRole('button', { name: /entrar/i }).click()
  await expect(page.getByRole('main').getByText('Dashboard')).toBeVisible({ timeout: 15_000 })
})

test.describe('Alerts', () => {
  test('dashboard shows the alerts/stats section', async ({ page }) => {
    // Already on the dashboard after login
    await expect(page.getByRole('main').getByText('Dashboard')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('main').getByText('Alertas caducidad')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('main').getByText('Alertas agotamiento')).toBeVisible({ timeout: 15_000 })
  })

  test('no alerts shown when stock is healthy', async ({ page }) => {
    // Seeded medication: 30 units, dose 2.0, expiry 2027-12-31 (far future)
    await expect(page.getByText('No hay alertas activas en este momento.')).toBeVisible({ timeout: 15_000 })
    // The active alert banners only render when there are alerts
    await expect(page.getByText('Caducidades próximas')).toBeHidden({ timeout: 15_000 })
    await expect(page.getByText('Agotamiento próximo')).toBeHidden({ timeout: 15_000 })
  })

  test('dashboard shows alert counts', async ({ page }) => {
    // The stat cards always render with a numeric value next to their label
    await expect(page.getByRole('main').getByText('Alertas caducidad')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('main').getByText('Alertas agotamiento')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('main').getByText('Medicamentos')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('main').getByText('Unidades totales')).toBeVisible({ timeout: 15_000 })
  })
})
