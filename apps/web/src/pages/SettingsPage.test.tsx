import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { http, HttpResponse } from 'msw'
import { handlers, mockSettings } from '../test/mocks/handlers'
import { renderWithProviders } from '../test/utils'
import { SettingsPage } from './SettingsPage'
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

describe('SettingsPage', () => {
  it('renders the Ajustes heading', () => {
    renderWithProviders(<SettingsPage />, { route: '/settings', keepTokens: true })
    expect(screen.getByText('Ajustes')).toBeInTheDocument()
  })

  it('shows a loader while settings load', () => {
    renderWithProviders(<SettingsPage />, { route: '/settings', keepTokens: true })
    // Mantine Loader renders as an svg with role presentation inside a Loader.
    expect(document.querySelector('.mantine-Loader-root')).toBeInTheDocument()
  })

  it('renders settings from the mocked API', async () => {
    renderWithProviders(<SettingsPage />, { route: '/settings', keepTokens: true })
    expect(await screen.findByText('Días de aviso de caducidad')).toBeInTheDocument()
    expect(screen.getByText('Días de aviso de agotamiento')).toBeInTheDocument()
    expect(screen.getByText('Topic de ntfy')).toBeInTheDocument()
    expect(screen.getByText('URL de ntfy')).toBeInTheDocument()
  })

  it('pre-fills input values from the API', async () => {
    renderWithProviders(<SettingsPage />, { route: '/settings', keepTokens: true })
    await screen.findByText('Días de aviso de caducidad')
    const inputs = screen.getAllByRole('textbox') as HTMLInputElement[]
    // The settings inputs hold the mock values.
    const values = inputs.map((i) => i.value)
    expect(values).toContain('30')
    expect(values).toContain('7')
  })

  it('shows a Guardar button for each setting', async () => {
    renderWithProviders(<SettingsPage />, { route: '/settings', keepTokens: true })
    await screen.findByText('Días de aviso de caducidad')
    expect(screen.getAllByRole('button', { name: /guardar/i }).length).toBe(mockSettings.length)
  })

  it('updates a setting and shows a success notification', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SettingsPage />, { route: '/settings', keepTokens: true })
    await screen.findByText('Días de aviso de caducidad')
    const firstInput = screen.getAllByRole('textbox')[0] as HTMLInputElement
    await user.clear(firstInput)
    await user.type(firstInput, '60')
    await user.click(screen.getAllByRole('button', { name: /guardar/i })[0])
    await waitFor(() => {
      expect(screen.getByText('Configuración guardada')).toBeInTheDocument()
    })
  })

  it('shows an error alert when settings fail to load', async () => {
    server.use(http.get('/api/settings', () => HttpResponse.json({ detail: 'fail' }, { status: 500 })))
    renderWithProviders(<SettingsPage />, { route: '/settings', keepTokens: true })
    expect(await screen.findByText('Error')).toBeInTheDocument()
  })
})
