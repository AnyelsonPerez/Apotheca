import { describe, it, expect, beforeEach, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import SettingsScreen from './settings'
import { render, act } from '@/test/test-utils'
import { storage, mockFetch } from '@/test/setup'

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
}

function renderSettings() {
  const qc = makeQueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <SettingsScreen />
    </QueryClientProvider>
  )
}

async function flushPromises() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50))
  })
}

const mockSettings = [
  { key: 'expiry_warning_days', value: '30' },
  { key: 'ntfy_topic', value: 'apotheca' },
]

/** Set up mockFetch to return settings on GET /settings. */
function setupSettingsFetch(settings: any = mockSettings) {
  mockFetch.mockImplementation(async (url: string, opts?: any) => {
    if (url.includes('/settings') && (!opts || opts.method === undefined || opts.method === 'GET')) {
      return { ok: true, status: 200, json: async () => settings }
    }
    if (url.includes('/settings') && opts?.method === 'PUT') {
      return { ok: true, status: 200, json: async () => ({ key: 'updated', value: 'val' }) }
    }
    return { ok: false, status: 404, statusText: 'Not Found', json: async () => ({ detail: 'Not found' }) }
  })
}

describe('SettingsScreen', () => {
  beforeEach(() => {
    storage.clear()
    mockFetch.mockReset()
  })

  it('renders the API URL section and settings section', async () => {
    setupSettingsFetch()

    const { queryByText } = renderSettings()
    await flushPromises()

    expect(queryByText('URL de la API')).not.toBeNull()
    expect(queryByText('Ajustes')).not.toBeNull()
    expect(queryByText('Guardar y verificar URL')).not.toBeNull()
  })

  it('renders setting labels from server data', async () => {
    setupSettingsFetch()

    const { root } = renderSettings()
    await flushPromises()

    // Labels are TextInput label props, not rendered text. Check they exist.
    const numericLabel = root.root.findAll((node: any) => {
      const props = node.props
      return props && props.label === 'Días de aviso de caducidad'
    })
    expect(numericLabel.length).toBe(1)

    const topicLabel = root.root.findAll((node: any) => {
      const props = node.props
      return props && props.label === 'Topic de ntfy'
    })
    expect(topicLabel.length).toBe(1)
  })

  it('shows loading text while settings are loading', () => {
    mockFetch.mockReturnValue(new Promise(() => {}))
    const { queryByText } = renderSettings()
    expect(queryByText('Cargando…')).not.toBeNull()
  })

  it('shows error view when settings fetch fails', async () => {
    mockFetch.mockImplementation(async () => ({
      ok: false, status: 500, statusText: 'Server Error', json: async () => ({ detail: 'Error' }),
    }))

    const { queryByText } = renderSettings()
    await flushPromises()

    expect(queryByText('No se pudieron cargar los ajustes')).not.toBeNull()
    expect(queryByText('Reintentar')).not.toBeNull()
  })

  it('shows error toast when saving invalid numeric setting', async () => {
    setupSettingsFetch()

    const { root, queryByText } = renderSettings()
    await flushPromises()

    const numericInput = root.root.findAll((node: any) => {
      const props = node.props
      return props && props.label === 'Días de aviso de caducidad' && typeof props.onChangeText === 'function'
    })
    expect(numericInput.length).toBe(1)

    await act(async () => {
      numericInput[0].props.onChangeText('abc')
    })

    const saveBtns = root.root.findAll((node: any) => {
      const props = node.props
      return props && props.children === 'Guardar' && typeof props.onPress === 'function'
    })

    await act(async () => {
      saveBtns[0].props.onPress()
    })

    expect(queryByText('El valor debe ser un número entero')).not.toBeNull()
  })

  it('saves a valid setting via the API', async () => {
    setupSettingsFetch()

    const { root } = renderSettings()
    await flushPromises()

    // Find the ntfy_topic input
    const topicInput = root.root.findAll((node: any) => {
      const props = node.props
      return props && props.label === 'Topic de ntfy' && typeof props.onChangeText === 'function'
    })
    expect(topicInput.length).toBe(1)

    await act(async () => {
      topicInput[0].props.onChangeText('new-topic')
    })

    const saveBtns = root.root.findAll((node: any) => {
      const props = node.props
      return props && props.children === 'Guardar' && typeof props.onPress === 'function'
    })

    await act(async () => {
      saveBtns[saveBtns.length - 1].props.onPress()
    })

    await flushPromises()

    // Verify a PUT request was made
    const putCall = mockFetch.mock.calls.find(
      (call: any[]) => call[1]?.method === 'PUT'
    )
    expect(putCall).toBeDefined()
  })
})
