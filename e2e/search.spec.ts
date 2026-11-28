import { test, expect } from '@playwright/test'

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
    await page.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/.*\/search/, { timeout: 10_000 })

    const searchInput = page.getByPlaceholder(/Busca por nombre o principio activo/)
    await searchInput.fill('paracetamol')

    // CIMA results can be slow; wait for the results section to render
    await expect(page.getByText(/Resultados de CIMA/)).toBeVisible({ timeout: 30_000 })
  })

  test('add a CIMA result to inventory', async ({ page }) => {
    await page.getByRole('link', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/.*\/search/, { timeout: 10_000 })
    await page.getByPlaceholder(/Busca por nombre o principio activo/).fill('paracetamol')

    const addBtn = page.getByRole('button', { name: /^Añadir$/ }).first()
    await expect(addBtn).toBeVisible({ timeout: 30_000 })
    await addBtn.click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Añadir lote')).toBeVisible({ timeout: 15_000 })
    await dialog.getByLabel('Cantidad').fill('10')
    await dialog.getByRole('button', { name: /^Guardar$/ }).click()
    await expect(page.getByText('Lote guardado')).toBeVisible({ timeout: 15_000 })

    // Re-running the same search should now list the item under the inventory section
    await page.getByPlaceholder(/Busca por nombre o principio activo/).fill('paracetamol')
    await expect(page.getByText('En tu inventario')).toBeVisible({ timeout: 30_000 })
  })
})
