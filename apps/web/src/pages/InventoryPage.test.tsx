import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { http, HttpResponse } from 'msw'
import { handlers, mockInventory } from '../test/mocks/handlers'
import { renderWithProviders } from '../test/utils'
import { InventoryPage } from './InventoryPage'
import { setTokens, clearTokens } from '../api/client'

const server = setupServer(...handlers)

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

beforeEach(() => {
  setTokens('mock-access-token', 'mock-refresh-token')
})

afterEach(() => {
  clearTokens()
})

describe('InventoryPage', () => {
  it('renders the Inventario heading', async () => {
    renderWithProviders(<InventoryPage />, { route: '/inventory', keepTokens: true })
    expect(await screen.findByText('Inventario')).toBeInTheDocument()
  })

  it('shows loading state before data resolves', async () => {
    server.use(
      http.get('/api/inventory', async () => {
        await new Promise((r) => setTimeout(r, 200))
        return HttpResponse.json(mockInventory)
      }),
    )
    renderWithProviders(<InventoryPage />, { route: '/inventory', keepTokens: true })
    expect(await screen.findByText('Cargando…')).toBeInTheDocument()
  })

  it('shows medications from the mocked API', async () => {
    renderWithProviders(<InventoryPage />, { route: '/inventory', keepTokens: true })
    expect(await screen.findByText('Ibuprofeno 400mg')).toBeInTheDocument()
    expect(screen.getByText('Paracetamol 500mg')).toBeInTheDocument()
    expect(screen.getByText('Ibuprofeno')).toBeInTheDocument()
  })

  it('renders the filter select with alert counts', async () => {
    renderWithProviders(<InventoryPage />, { route: '/inventory', keepTokens: true })
    await screen.findByText('Ibuprofeno 400mg')
    expect(screen.getByText('Todos los lotes')).toBeInTheDocument()
  })

  it('shows empty state when inventory is empty', async () => {
    server.use(http.get('/api/inventory', () => HttpResponse.json([])))
    renderWithProviders(<InventoryPage />, { route: '/inventory', keepTokens: true })
    expect(await screen.findByText(/Sin medicamentos/i)).toBeInTheDocument()
  })

  it('deletes a medication on trash button click', async () => {
    const user = userEvent.setup()
    renderWithProviders(<InventoryPage />, { route: '/inventory', keepTokens: true })
    await screen.findByText('Ibuprofeno 400mg')
    // The trash ActionIcon has an empty aria-label; target it via role
    // within the Ibuprofeno row. The mutation calls the mocked DELETE endpoint
    // and shows a success notification on resolve.
    const rows = screen.getAllByRole('row')
    const ibuRow = rows.find((r) => r.textContent?.includes('Ibuprofeno 400mg'))!
    const deleteBtn = within(ibuRow).getAllByRole('button').pop()!
    await user.click(deleteBtn)
    await waitFor(() => {
      expect(screen.getByText('Medicamento eliminado')).toBeInTheDocument()
    })
  })

  it('opens the add-lot modal when the Lote button is clicked', async () => {
    const user = userEvent.setup()
    renderWithProviders(<InventoryPage />, { route: '/inventory', keepTokens: true })
    const ibuRow = await screen.findByText('Ibuprofeno 400mg')
    const row = ibuRow.closest('tr')!
    await user.click(within(row).getByRole('button', { name: /lote/i }))
    expect(await screen.findByText('Añadir lote')).toBeInTheDocument()
    expect(screen.getByText('Cantidad')).toBeInTheDocument()
  })
})
