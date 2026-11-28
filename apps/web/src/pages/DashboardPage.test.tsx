import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { setupServer } from 'msw/node'
import { http, HttpResponse } from 'msw'
import { handlers, mockInventory } from '../test/mocks/handlers'
import { renderWithProviders } from '../test/utils'
import { DashboardPage } from './DashboardPage'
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

describe('DashboardPage', () => {
  it('renders the Dashboard heading', () => {
    renderWithProviders(<DashboardPage />, { route: '/', keepTokens: true })
    expect(screen.getByText('Dashboard')).toBeInTheDocument()
  })

  it('renders stat cards with labels', async () => {
    renderWithProviders(<DashboardPage />, { route: '/', keepTokens: true })
    expect(await screen.findByText('Medicamentos')).toBeInTheDocument()
    expect(screen.getByText('Unidades totales')).toBeInTheDocument()
    expect(screen.getByText('Alertas caducidad')).toBeInTheDocument()
    expect(screen.getByText('Alertas agotamiento')).toBeInTheDocument()
  })

  it('shows the inventory count from mocked API', async () => {
    renderWithProviders(<DashboardPage />, { route: '/', keepTokens: true })
    await screen.findByText('Medicamentos')
    // mockInventory has 2 medications and 20 total units; wait for them to render.
    await waitFor(() => {
      expect(screen.getByText('2')).toBeInTheDocument()
    })
    expect(screen.getByText('20')).toBeInTheDocument()
  })

  it('shows the "Sin alertas" banner when there are no alerts', async () => {
    renderWithProviders(<DashboardPage />, { route: '/', keepTokens: true })
    expect(await screen.findByText('Sin alertas')).toBeInTheDocument()
  })

  it('shows an expiry alert summary when alerts exist', async () => {
    server.use(
      http.get('/api/alerts', () =>
        HttpResponse.json({
          expiry: [
            {
              lot_id: 'lot-1',
              medication_name: 'Ibuprofeno 400mg',
              national_code: '123456',
              quantity: 20,
              expiry_date: '2025-12-31',
              daily_dose: 2,
              treatment_days: 10,
              dose_start_date: '2025-01-01',
              effective_quantity: 18,
              days_until_expiry: 10,
              days_until_depleted: null,
              alert_type: 'expiry',
            },
          ],
          depletion: [],
        }),
      ),
    )
    renderWithProviders(<DashboardPage />, { route: '/', keepTokens: true })
    expect(await screen.findByText('Caducidades próximas')).toBeInTheDocument()
    expect(screen.getByText(/1 lote\(s\) próximo\(s\) a caducar/i)).toBeInTheDocument()
  })

  it('shows both alert summaries when expiry and depletion exist', async () => {
    server.use(
      http.get('/api/alerts', () =>
        HttpResponse.json({
          expiry: [
            {
              lot_id: 'lot-1',
              medication_name: 'Ibuprofeno 400mg',
              national_code: '123456',
              quantity: 20,
              expiry_date: '2025-12-31',
              daily_dose: 2,
              treatment_days: 10,
              dose_start_date: '2025-01-01',
              effective_quantity: 18,
              days_until_expiry: 10,
              days_until_depleted: null,
              alert_type: 'expiry',
            },
          ],
          depletion: [
            {
              lot_id: 'lot-2',
              medication_name: 'Paracetamol 500mg',
              national_code: '654321',
              quantity: 1,
              expiry_date: null,
              daily_dose: 2,
              treatment_days: 5,
              dose_start_date: '2025-01-01',
              effective_quantity: 1,
              days_until_expiry: null,
              days_until_depleted: 3,
              alert_type: 'depletion',
            },
          ],
        }),
      ),
    )
    renderWithProviders(<DashboardPage />, { route: '/', keepTokens: true })
    expect(await screen.findByText('Caducidades próximas')).toBeInTheDocument()
    expect(screen.getByText('Agotamiento próximo')).toBeInTheDocument()
  })

  it('renders zero stats when inventory is empty', async () => {
    server.use(http.get('/api/inventory', () => HttpResponse.json([])))
    renderWithProviders(<DashboardPage />, { route: '/', keepTokens: true })
    await screen.findByText('Medicamentos')
    expect(screen.getAllByText('0').length).toBeGreaterThan(0)
    // Silence unused-var lint for mockInventory import alias.
    expect(mockInventory).toBeDefined()
  })
})
