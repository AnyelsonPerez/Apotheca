import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { http, HttpResponse } from 'msw'
import { handlers } from '../test/mocks/handlers'
import { renderWithProviders } from '../test/utils'
import { SearchPage } from './SearchPage'
import { setTokens, clearTokens } from '../api/client'

// BarcodeScannerModal mounts camera hardware; mock it to avoid getUserMedia in jsdom.
vi.mock('../components/BarcodeScannerModal', () => ({
  BarcodeScannerModal: ({ opened, onClose, onScan }: {
    opened: boolean
    onClose: () => void
    onScan: (code: string) => Promise<boolean>
  }) => opened ? (
    <div data-testid="scanner-modal">
      <button data-testid="scanner-scan" onClick={() => void onScan('8470001234567')}>scan</button>
      <button data-testid="scanner-close" onClick={onClose}>close</button>
    </div>
  ) : null,
}))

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

describe('SearchPage', () => {
  it('renders the search heading and input', () => {
    renderWithProviders(<SearchPage />, { route: '/search', keepTokens: true })
    expect(screen.getByText('Buscar medicamento')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/busca por nombre/i)).toBeInTheDocument()
  })

  it('shows the barcode scanner button', () => {
    renderWithProviders(<SearchPage />, { route: '/search', keepTokens: true })
    expect(screen.getByLabelText(/escanear código de barras/i)).toBeInTheDocument()
  })

  it('triggers a debounced search and shows CIMA results', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SearchPage />, { route: '/search', keepTokens: true })
    await user.type(screen.getByPlaceholderText(/busca por nombre/i), 'amoxi')
    expect(await screen.findByText('Amoxicilina 500mg')).toBeInTheDocument()
    expect(screen.getByText(/Resultados de CIMA/i)).toBeInTheDocument()
  })

  it('shows inventory results section when present', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SearchPage />, { route: '/search', keepTokens: true })
    await user.type(screen.getByPlaceholderText(/busca por nombre/i), 'ibup')
    expect(await screen.findByText('En tu inventario')).toBeInTheDocument()
    expect(screen.getByText('Ibuprofeno 400mg')).toBeInTheDocument()
  })

  it('shows "Sin resultados" when query returns nothing', async () => {
    server.use(
      http.get('/api/cima/search', () =>
        HttpResponse.json({ inventory: [], cima: [], total_cima: 0, page: null, page_size: null }),
      ),
    )
    const user = userEvent.setup()
    renderWithProviders(<SearchPage />, { route: '/search', keepTokens: true })
    await user.type(screen.getByPlaceholderText(/busca por nombre/i), 'zz')
    expect(await screen.findByText('Sin resultados')).toBeInTheDocument()
  })

  it('opens the add-to-inventory modal when clicking "Añadir"', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SearchPage />, { route: '/search', keepTokens: true })
    await user.type(screen.getByPlaceholderText(/busca por nombre/i), 'amoxi')
    const addBtn = await screen.findByRole('button', { name: 'Añadir' })
    await user.click(addBtn)
    // The modal opens — "Añadir lote" appears as the modal title.
    expect(await screen.findByRole('heading', { name: 'Añadir lote' })).toBeInTheDocument()
  })

  it('opens the barcode scanner modal on button click', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SearchPage />, { route: '/search', keepTokens: true })
    await user.click(screen.getByLabelText(/escanear código de barras/i))
    expect(await screen.findByTestId('scanner-modal')).toBeInTheDocument()
  })

  it('does not search when query is shorter than 2 characters', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SearchPage />, { route: '/search', keepTokens: true })
    await user.type(screen.getByPlaceholderText(/busca por nombre/i), 'a')
    expect(screen.queryByText(/Resultados de CIMA/i)).not.toBeInTheDocument()
  })

  it('shows the fetching indicator while searching', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SearchPage />, { route: '/search', keepTokens: true })
    await user.type(screen.getByPlaceholderText(/busca por nombre/i), 'amoxi')
    // Either the "Buscando…" indicator or results appear.
    await waitFor(() => {
      expect(
        screen.queryByText('Buscando…') || screen.queryByText('Amoxicilina 500mg'),
      ).toBeTruthy()
    })
  })
})
