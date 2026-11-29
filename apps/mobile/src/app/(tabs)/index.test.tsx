import { describe, it, expect, beforeEach, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import HomeScreen from './index'
import { render, act } from '@/test/test-utils'
import { storage, mockFetch } from '@/test/setup'
import { AuthProvider } from '@/context/AuthContext'

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
}

function renderHome() {
  const qc = makeQueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <HomeScreen />
      </AuthProvider>
    </QueryClientProvider>
  )
}

async function flushPromises() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50))
  })
}

const mockInventory = [
  { id: 'm1', national_code: 'NC1', name: 'Ibuprofeno', laboratory: null, dosage: null, active_ingredient_name: 'Ibuprofen', presentation_name: null, total_quantity: 30, lots: [] },
]
const mockAlerts = { expiry: [], depletion: [] }

/** Set up mockFetch to return appropriate data based on the URL path. */
function setupMockFetch(inventory: any = mockInventory, alerts: any = mockAlerts) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url.includes('/inventory')) {
      return { ok: true, status: 200, json: async () => inventory }
    }
    if (url.includes('/alerts')) {
      return { ok: true, status: 200, json: async () => alerts }
    }
    return { ok: false, status: 404, statusText: 'Not Found', json: async () => ({ detail: 'Not found' }) }
  })
}

describe('HomeScreen', () => {
  beforeEach(() => {
    storage.clear()
    mockFetch.mockReset()
  })

  it('renders the app title and summary after loading', async () => {
    setupMockFetch()

    const { queryByText } = renderHome()
    await flushPromises()

    expect(queryByText('Apotheca')).not.toBeNull()
    expect(queryByText('Resumen')).not.toBeNull()
    expect(queryByText('Medicamentos')).not.toBeNull()
  })

  it('shows empty state when no medications', async () => {
    setupMockFetch([], mockAlerts)

    const { queryByText } = renderHome()
    await flushPromises()

    expect(queryByText('Sin medicamentos')).not.toBeNull()
  })

  it('renders summary with medication count when data loads', async () => {
    setupMockFetch(mockInventory, { expiry: [], depletion: [] })

    const { queryByText } = renderHome()
    await flushPromises()

    // Summary card is always rendered
    expect(queryByText('Resumen')).not.toBeNull()
    expect(queryByText('Medicamentos')).not.toBeNull()
    expect(queryByText('Unidades')).not.toBeNull()
  })

  it('shows expiry alerts when present', async () => {
    setupMockFetch(mockInventory, {
      expiry: [{
        lot_id: 'lot1', medication_name: 'Ibuprofeno', national_code: 'NC1', quantity: 5,
        expiry_date: '2025-01-01', daily_dose: null, treatment_days: null, dose_start_date: null,
        effective_quantity: null, days_until_expiry: -5, days_until_depleted: null, alert_type: 'expiry',
      }],
      depletion: [],
    })

    const { queryByTextContaining } = renderHome()
    await flushPromises()

    expect(queryByTextContaining('Caducidades')).not.toBeNull()
    expect(queryByTextContaining('Caducado hace')).not.toBeNull()
  })

  it('shows depletion alerts when present', async () => {
    setupMockFetch(mockInventory, {
      expiry: [],
      depletion: [{
        lot_id: 'lot2', medication_name: 'Paracetamol', national_code: 'NC2', quantity: 2,
        expiry_date: null, daily_dose: 1, treatment_days: null, dose_start_date: null,
        effective_quantity: 2, days_until_expiry: null, days_until_depleted: 3, alert_type: 'depletion',
      }],
    })

    const { queryByTextContaining } = renderHome()
    await flushPromises()

    expect(queryByTextContaining('Agotamiento')).not.toBeNull()
    expect(queryByTextContaining('stock')).not.toBeNull()
  })

  it('shows error view when inventory fetch fails', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/inventory')) {
        return { ok: false, status: 500, statusText: 'Server Error', json: async () => ({ detail: 'Error' }) }
      }
      return { ok: true, status: 200, json: async () => mockAlerts }
    })

    const { queryByText } = renderHome()
    await flushPromises()

    expect(queryByText('No se pudo cargar el inventario')).not.toBeNull()
  })
})
