import { describe, it, expect, beforeEach, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AddLotModal } from './AddLotModal'
import { render, act } from '../test/test-utils'
import { storage, mockFetch } from '../test/setup'

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
}

function renderWithProvider(ui: React.ReactNode) {
  const qc = makeQueryClient()
  return render(
    <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
  )
}

function renderModal(props: Partial<React.ComponentProps<typeof AddLotModal>> = {}) {
  return renderWithProvider(
    <AddLotModal
      visible={true}
      medicationId="med-1"
      medicationName="Ibuprofeno"
      onClose={vi.fn()}
      {...props}
    />
  )
}

describe('AddLotModal', () => {
  beforeEach(() => {
    storage.clear()
    mockFetch.mockReset()
  })

  it('renders form fields when visible', () => {
    const { queryByText, root } = renderModal({ medicationName: 'Paracetamol' })
    expect(queryByText('Añadir lote')).not.toBeNull()
    expect(queryByText('Paracetamol')).not.toBeNull()
    // "Cantidad" is a TextInput label prop, check it exists in the tree
    const quantityInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Cantidad'
    })
    expect(quantityInput.length).toBe(1)
    expect(queryByText('Cancelar')).not.toBeNull()
    expect(queryByText('Guardar')).not.toBeNull()
  })

  it('does not render content when not visible', () => {
    const { toJSON } = renderWithProvider(
      <AddLotModal visible={false} medicationId="m1" medicationName="Paracetamol" onClose={vi.fn()} />,
    )
    expect(toJSON()).toBeNull()
  })

  it('renders the medication name', () => {
    const { queryByText } = renderModal({ medicationName: 'Amoxicilina' })
    expect(queryByText('Amoxicilina')).not.toBeNull()
  })

  it('disables save button when quantity is empty', () => {
    const { root } = renderModal()
    const guardarBtn = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.children === 'Guardar' && props.disabled !== undefined
    })
    expect(guardarBtn.length).toBe(1)
    expect((guardarBtn[0] as any).props.disabled).toBe(true)
  })

  it('calls onClose when Cancelar button is pressed', () => {
    const onClose = vi.fn()
    const { root } = renderModal({ onClose })
    const cancelarBtn = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.children === 'Cancelar' && typeof props.onPress === 'function'
    })
    expect(cancelarBtn.length).toBe(1)
    act(() => {
      ;(cancelarBtn[0] as any).props.onPress()
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('submits the lot with correct data via apiFetch', async () => {
    const onClose = vi.fn()
    mockFetch.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ id: 'lot-1', medication_id: 'med-1', user_id: 'u1', quantity: 10 }),
    })

    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>
    )

    const { root } = render(
      <Wrapper>
        <AddLotModal visible={true} medicationId="med-1" medicationName="Ibuprofeno" onClose={onClose} />
      </Wrapper>
    )

    // Find the quantity TextInput and set its value
    const quantityInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Cantidad' && typeof props.onChangeText === 'function'
    })
    expect(quantityInput.length).toBe(1)

    await act(async () => {
      ;(quantityInput[0] as any).props.onChangeText('10')
    })

    // Find and press the Guardar button (now enabled since quantity > 0)
    const guardarBtn = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.children === 'Guardar' && typeof props.onPress === 'function'
    })
    expect(guardarBtn.length).toBe(1)

    await act(async () => {
      ;(guardarBtn[0] as any).props.onPress()
    })

    // Wait for the mutation to complete
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/inventory/lots'),
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"medication_id":"med-1"'),
      }),
    )
    const callArgs = mockFetch.mock.calls[0][1] as RequestInit
    const body = JSON.parse(callArgs.body as string)
    expect(body.medication_id).toBe('med-1')
    expect(body.quantity).toBe(10)
  })

  it('shows error toast when submission fails', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({ detail: 'Invalid quantity' }),
    })

    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>
    )

    const { root, queryByText } = render(
      <Wrapper>
        <AddLotModal visible={true} medicationId="med-1" medicationName="Ibuprofeno" onClose={vi.fn()} />
      </Wrapper>
    )

    const quantityInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Cantidad' && typeof props.onChangeText === 'function'
    })

    await act(async () => {
      ;(quantityInput[0] as any).props.onChangeText('5')
    })

    const guardarBtn = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.children === 'Guardar' && typeof props.onPress === 'function'
    })

    await act(async () => {
      ;(guardarBtn[0] as any).props.onPress()
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    // Error toast should show the error message
    expect(queryByText('Invalid quantity')).not.toBeNull()
  })
})
