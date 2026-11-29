import { describe, it, expect, vi } from 'vitest'
import { ToastSnackbar } from './ToastSnackbar'
import { render } from '../test/test-utils'
import type { Toast } from '@/hooks/use-toast'

describe('ToastSnackbar', () => {
  it('renders nothing visible when toast is null', () => {
    const { toJSON } = render(<ToastSnackbar toast={null} onDismiss={vi.fn()} />)
    const tree = toJSON()
    // Snackbar renders null when visible=false
    expect(tree).toBeNull()
  })

  it('renders the toast message when toast is provided', () => {
    const toast: Toast = { message: 'Guardado!', type: 'success' }
    const { queryByText } = render(<ToastSnackbar toast={toast} onDismiss={vi.fn()} />)
    expect(queryByText('Guardado!')).not.toBeNull()
  })

  it('calls onDismiss when the snackbar dismisses', () => {
    const onDismiss = vi.fn()
    const toast: Toast = { message: 'Hello', type: 'info' }
    const { root } = render(<ToastSnackbar toast={toast} onDismiss={onDismiss} />)
    // Find the Snackbar element and simulate onDismiss
    const snackbars = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && typeof props.onDismiss === 'function' && props.visible === true
    })
    expect(snackbars.length).toBe(1)
    ;(snackbars[0] as any).props.onDismiss()
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('renders error-type toast message', () => {
    const toast: Toast = { message: 'Algo falló', type: 'error' }
    const { queryByText } = render(<ToastSnackbar toast={toast} onDismiss={vi.fn()} />)
    expect(queryByText('Algo falló')).not.toBeNull()
  })
})
