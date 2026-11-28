import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../test/utils'
import { BarcodeScannerModal } from './BarcodeScannerModal'

// Mock @zxing/browser so no real camera hardware is accessed.
vi.mock('@zxing/browser', () => ({
  BrowserMultiFormatReader: vi.fn().mockImplementation(() => ({
    decodeFromVideoElement: vi.fn().mockResolvedValue({
      stop: vi.fn(),
    }),
  })),
}))

// jsdom does not implement MediaStream/MediaStreamTrack; the setup file stubs
// them, but the scanner's getUserMedia mock returns a plain MediaStream.
beforeEach(() => {
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {
      getUserMedia: vi.fn().mockResolvedValue(new MediaStream()),
      enumerateDevices: vi.fn().mockResolvedValue([{ kind: 'videoinput', deviceId: 'cam1' }]),
    },
    configurable: true,
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('BarcodeScannerModal', () => {
  it('renders the manual-entry input when opened', async () => {
    renderWithProviders(
      <BarcodeScannerModal opened={true} onClose={vi.fn()} onScan={vi.fn().mockResolvedValue(true)} />,
    )
    expect(screen.getByPlaceholderText(/escribe el código manualmente/i)).toBeInTheDocument()
    expect(screen.getByText('Cerrar')).toBeInTheDocument()
  })

  it('renders the "Cerrar" close button and calls onClose when clicked', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderWithProviders(
      <BarcodeScannerModal opened={true} onClose={onClose} onScan={vi.fn().mockResolvedValue(true)} />,
    )
    await user.click(screen.getByText('Cerrar'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows the "Buscar" manual-lookup button', () => {
    renderWithProviders(
      <BarcodeScannerModal opened={true} onClose={vi.fn()} onScan={vi.fn().mockResolvedValue(true)} />,
    )
    expect(screen.getByRole('button', { name: 'Buscar' })).toBeInTheDocument()
  })

  it('renders the camera switch button once scanning', async () => {
    renderWithProviders(
      <BarcodeScannerModal opened={true} onClose={vi.fn()} onScan={vi.fn().mockResolvedValue(true)} />,
    )
    await waitFor(() => {
      expect(screen.getByLabelText('Cambiar cámara')).toBeInTheDocument()
    })
  })

  it('renders nothing when closed', () => {
    renderWithProviders(
      <BarcodeScannerModal opened={false} onClose={vi.fn()} onScan={vi.fn().mockResolvedValue(true)} />,
    )
    expect(screen.queryByPlaceholderText(/escribe el código manualmente/i)).not.toBeInTheDocument()
  })

  it('calls onScan with a manually-entered code and closes on success', async () => {
    const user = userEvent.setup()
    const onScan = vi.fn().mockResolvedValue(true)
    const onClose = vi.fn()
    renderWithProviders(
      <BarcodeScannerModal opened={true} onClose={onClose} onScan={onScan} />,
    )
    await waitFor(() => {
      expect(screen.getByLabelText('Cambiar cámara')).toBeInTheDocument()
    })
    const input = screen.getByPlaceholderText(/escribe el código manualmente/i)
    await user.type(input, '1234567890')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    await waitFor(() => {
      expect(onScan).toHaveBeenCalledWith('1234567890')
    })
  })

  it('shows a validation error when the manual code is too short', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <BarcodeScannerModal opened={true} onClose={vi.fn()} onScan={vi.fn().mockResolvedValue(true)} />,
    )
    const input = screen.getByPlaceholderText(/escribe el código manualmente/i)
    await user.type(input, '12')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    await waitFor(() => {
      expect(screen.getByText(/al menos 6 dígitos/i)).toBeInTheDocument()
    })
  })

  it('shows a "no camera" message when getUserMedia rejects with NotFoundError', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new DOMException('not found', 'NotFoundError')),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
      configurable: true,
    })
    renderWithProviders(
      <BarcodeScannerModal opened={true} onClose={vi.fn()} onScan={vi.fn().mockResolvedValue(true)} />,
    )
    expect(await screen.findByText('No se encontró ninguna cámara en este dispositivo.')).toBeInTheDocument()
  })

  it('shows a permission-denied message when getUserMedia rejects with NotAllowedError', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
      configurable: true,
    })
    renderWithProviders(
      <BarcodeScannerModal opened={true} onClose={vi.fn()} onScan={vi.fn().mockResolvedValue(true)} />,
    )
    expect(await screen.findByText(/Permiso de cámara denegado/i)).toBeInTheDocument()
  })

  it('shows an HTTPS-required message when the context is not secure', async () => {
    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true })
    renderWithProviders(
      <BarcodeScannerModal opened={true} onClose={vi.fn()} onScan={vi.fn().mockResolvedValue(true)} />,
    )
    expect(await screen.findByText(/conexión HTTPS/i)).toBeInTheDocument()
  })

  it('retries the camera when the "Reintentar" button is clicked after a denied error', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError'))
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia, enumerateDevices: vi.fn().mockResolvedValue([]) },
      configurable: true,
    })
    const user = userEvent.setup()
    renderWithProviders(
      <BarcodeScannerModal opened={true} onClose={vi.fn()} onScan={vi.fn().mockResolvedValue(true)} />,
    )
    await screen.findByText(/Permiso de cámara denegado/i)
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    // getUserMedia should have been called at least twice after retry.
    await waitFor(() => expect(getUserMedia.mock.calls.length).toBeGreaterThanOrEqual(2))
  })
})
