import { describe, it, expect, beforeEach, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import InventoryScreen from './inventory'
import { render, act } from '@/test/test-utils'
import { storage, mockFetch } from '@/test/setup'
import { Alert } from 'react-native'

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
}

function renderInventory() {
  const qc = makeQueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <InventoryScreen />
    </QueryClientProvider>
  )
}

async function flushPromises() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50))
  })
}

const mockInventory = [
  {
    id: 'med-1',
    national_code: 'NC1',
    name: 'Ibuprofeno',
    laboratory: 'Lab1',
    dosage: '400mg',
    active_ingredient_name: 'Ibuprofen',
    presentation_name: 'Comprimidos',
    total_quantity: 30,
    lots: [
      {
        id: 'lot-1',
        medication_id: 'med-1',
        user_id: 'u1',
        quantity: 30,
        expiry_date: '2026-12-31T00:00:00.000Z',
        daily_dose: 2,
        treatment_days: 15,
        dose_start_date: null,
        effective_quantity: 28,
        acquired_at: null,
        created_at: '2024-01-01T00:00:00.000Z',
        updated_at: '2024-01-01T00:00:00.000Z',
      },
    ],
  },
  {
    id: 'med-2',
    national_code: 'NC2',
    name: 'Paracetamol',
    laboratory: 'Lab2',
    dosage: '500mg',
    active_ingredient_name: 'Paracetamol',
    presentation_name: 'Comprimidos',
    total_quantity: 10,
    lots: [],
  },
]

describe('InventoryScreen', () => {
  beforeEach(() => {
    storage.clear()
    mockFetch.mockReset()
    vi.mocked(Alert.alert).mockClear()
  })

  it('shows loading state initially', () => {
    mockFetch.mockReturnValue(new Promise(() => {})) // never resolves
    const { root } = renderInventory()
    // The root View wraps a FlatList; find it by checking for data + renderItem props
    const flatLists = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && Array.isArray(props.data) && typeof props.renderItem === 'function' && 'refreshing' in props
    })
    expect(flatLists.length).toBe(1)
    expect((flatLists[0] as any).props.refreshing).toBe(true)
  })

  it('renders the inventory list after loading', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockInventory,
    })

    const { queryByText } = renderInventory()
    await flushPromises()

    expect(queryByText('Ibuprofeno')).not.toBeNull()
    expect(queryByText('Paracetamol')).not.toBeNull()
    expect(queryByText('Ibuprofen')).not.toBeNull()
  })

  it('shows quantity chip for each medication', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockInventory,
    })

    const { queryByText } = renderInventory()
    await flushPromises()

    expect(queryByText('30')).not.toBeNull()
    expect(queryByText('10')).not.toBeNull()
  })

  it('shows empty state when inventory is empty', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [],
    })

    const { queryByText } = renderInventory()
    await flushPromises()

    expect(queryByText('Sin medicamentos. Usa Buscar o Escanear para añadir.')).not.toBeNull()
  })

  it('shows error view when fetch fails', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      json: async () => ({ detail: 'Server error' }),
    })

    const { queryByText } = renderInventory()
    await flushPromises()

    expect(queryByText('No se pudo cargar el inventario')).not.toBeNull()
    expect(queryByText('Reintentar')).not.toBeNull()
  })

  it('shows lot information for medications with lots', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockInventory,
    })

    const { queryByTextContaining } = renderInventory()
    await flushPromises()

    // Lot info includes "Lote #1" and "30 u"
    expect(queryByTextContaining('Lote #1')).not.toBeNull()
    expect(queryByTextContaining('30 u')).not.toBeNull()
  })

  it('renders Añadir lote button for each medication', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockInventory,
    })

    const { queryByText } = renderInventory()
    await flushPromises()

    const addLotButtons = queryByText('Añadir lote')
    expect(addLotButtons).not.toBeNull()
  })
})
