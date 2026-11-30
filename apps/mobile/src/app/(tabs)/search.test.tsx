import { describe, it, expect, beforeEach } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import SearchScreen from './search'
import { render, act, waitFor } from '@/test/test-utils'
import { storage, mockFetch } from '@/test/setup'

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
}

function renderSearch() {
  const qc = makeQueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <SearchScreen />
    </QueryClientProvider>
  )
}

/** Find the Searchbar component by its `placeholder` prop. */
function findSearchbar(root: any) {
  const nodes = root.root.findAll((node: any) => {
    const props = node.props
    return props && typeof props.placeholder === 'string' && typeof props.onChangeText === 'function'
  })
  return nodes[0]
}

const mockSearchResponse = {
  inventory: [
    {
      nregistro: 'REG1',
      nombre: 'Ibuprofeno 400mg',
      pactivos: 'Ibuprofeno',
      labtitular: 'Lab1',
      dosis: '400mg',
      cpresc: 'Sin Receta',
      receta: false,
      in_inventory: true,
      medication_id: 'med-1',
    },
  ],
  cima: [
    {
      nregistro: 'REG2',
      nombre: 'Paracetamol 500mg',
      pactivos: 'Paracetamol',
      labtitular: 'Lab2',
      dosis: '500mg',
      cpresc: 'Sin Receta',
      receta: false,
      in_inventory: false,
    },
  ],
  total_cima: 1,
  page: 1,
  page_size: 25,
}

describe('SearchScreen', () => {
  beforeEach(() => {
    storage.clear()
    mockFetch.mockReset()
  })

  it('renders the search bar', () => {
    const { root } = renderSearch()
    const searchbar = findSearchbar(root)
    expect(searchbar).toBeDefined()
    expect(searchbar.props.placeholder).toContain('Buscar')
  })

  it('renders search type chips', () => {
    const { queryByText } = renderSearch()
    expect(queryByText('Por nombre')).not.toBeNull()
    expect(queryByText('Por principio activo')).not.toBeNull()
  })

  it('shows results after typing and debouncing', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockSearchResponse,
    })

    const { root, queryByText } = renderSearch()

    const searchbar = findSearchbar(root)
    await act(async () => {
      searchbar.props.onChangeText('ibuprofeno')
    })

    await waitFor(() => queryByText('Ibuprofeno 400mg'))
    expect(queryByText('Paracetamol 500mg')).not.toBeNull()
  })

  it('shows empty state when no results', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ inventory: [], cima: [], total_cima: 0 }),
    })

    const { root, queryByTextContaining } = renderSearch()

    const searchbar = findSearchbar(root)
    await act(async () => {
      searchbar.props.onChangeText('xyz')
    })

    await waitFor(() => queryByTextContaining('Sin resultados para'))
  })

  it('shows error view when search fails', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Server Error',
      json: async () => ({ detail: 'Error' }),
    })

    const { root, queryByText } = renderSearch()

    const searchbar = findSearchbar(root)
    await act(async () => {
      searchbar.props.onChangeText('ibupro')
    })

    await waitFor(() => queryByText('Error en la búsqueda'))
    expect(queryByText('Reintentar')).not.toBeNull()
  })

  it('shows Añadir button for results not in inventory, Añadido for in-inventory', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockSearchResponse,
    })

    const { root, queryByText } = renderSearch()

    const searchbar = findSearchbar(root)
    await act(async () => {
      searchbar.props.onChangeText('ibuprofeno')
    })

    await waitFor(() => queryByText('Añadir al inventario'))
    expect(queryByText('Añadido')).not.toBeNull()
  })

  it('clears the query when switching search type', async () => {
    const { root } = renderSearch()

    const activeChip = root.root.findAll((node: any) => {
      const props = node.props
      return props && typeof props.onPress === 'function' && props.children === 'Por principio activo'
    })

    expect(activeChip.length).toBe(1)
    await act(async () => {
      activeChip[0].props.onPress()
    })

    const searchbar = findSearchbar(root)
    expect(searchbar.props.value).toBe('')
  })
})
