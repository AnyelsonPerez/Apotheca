import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '../test/utils'
import { AppDownloadPage } from './AppDownloadPage'
import { setTokens, clearTokens } from '../api/client'

describe('AppDownloadPage', () => {
  beforeEach(() => {
    setTokens('mock-access-token', 'mock-refresh-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, headers: new Headers({ 'content-length': '1' }) }))
  })

  afterEach(() => {
    clearTokens()
    vi.unstubAllGlobals()
  })

  it('renders the download heading', () => {
    renderWithProviders(<AppDownloadPage />, { route: '/app', keepTokens: true })
    expect(screen.getByText('Descargar app Android')).toBeInTheDocument()
  })

  it('renders a QR code', () => {
    renderWithProviders(<AppDownloadPage />, { route: '/app', keepTokens: true })
    const svg = document.querySelector('svg')
    expect(svg).toBeInTheDocument()
  })

  it('renders a download button', async () => {
    renderWithProviders(<AppDownloadPage />, { route: '/app', keepTokens: true })
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /descargar/i })).toBeInTheDocument()
    })
  })

  it('links to the local APK path when the APK is ready', async () => {
    renderWithProviders(<AppDownloadPage />, { route: '/app', keepTokens: true })
    await waitFor(() => {
      const link = screen.getByRole('link', { name: /descargar/i })
      expect(link).toHaveAttribute('href', '/downloads/apotheca.apk')
    })
  })

  it('falls back to GitHub releases when APK is not ready', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, headers: new Headers() }))
    renderWithProviders(<AppDownloadPage />, { route: '/app', keepTokens: true })
    await waitFor(() => {
      const link = screen.getByRole('link', { name: /descargar/i })
      expect(link.getAttribute('href')).toContain('github.com')
    })
  })

  it('shows install instructions', () => {
    renderWithProviders(<AppDownloadPage />, { route: '/app', keepTokens: true })
    expect(screen.getByText('Instrucciones')).toBeInTheDocument()
  })
})
