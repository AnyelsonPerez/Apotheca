import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { render } from '@testing-library/react'
import App from './App'
import { setTokens, clearTokens } from './api/client'

// BrowserRouter reads window.location; render under jsdom's default origin.
describe('App', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/')
    // Mantine Notifications / color scheme read localStorage; start clean.
    localStorage.clear()
  })

  afterEach(() => {
    clearTokens()
    vi.clearAllMocks()
  })

  it('renders the auth page (login form) when no token is present', () => {
    clearTokens()
    render(<App />)
    expect(screen.getByText('Apotheca')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('tu@email.com')).toBeInTheDocument()
  })

  it('renders the dashboard when a token is present', async () => {
    setTokens('mock-access-token', 'mock-refresh-token')
    render(<App />)
    await waitFor(() => {
      expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0)
    })
    clearTokens()
  })

  it('renders the app shell (brand name) for authenticated users', async () => {
    setTokens('mock-access-token', 'mock-refresh-token')
    render(<App />)
    expect(screen.getAllByText('Apotheca').length).toBeGreaterThan(0)
    clearTokens()
  })
})
