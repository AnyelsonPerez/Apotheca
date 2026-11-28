import { describe, it, expect, vi } from 'vitest'
import { ErrorView } from './ErrorView'
import { render } from '../test/test-utils'

describe('ErrorView', () => {
  it('renders the default message when no message is provided', () => {
    const { queryByText } = render(<ErrorView />)
    expect(queryByText('Algo salió mal')).not.toBeNull()
  })

  it('renders a custom error message', () => {
    const { queryByText } = render(<ErrorView message="No se pudo cargar el inventario" />)
    expect(queryByText('No se pudo cargar el inventario')).not.toBeNull()
  })

  it('does not render a retry button when onRetry is not provided', () => {
    const { queryByText } = render(<ErrorView />)
    expect(queryByText('Reintentar')).toBeNull()
  })

  it('renders a retry button when onRetry is provided', () => {
    const { queryByText } = render(<ErrorView onRetry={() => {}} />)
    expect(queryByText('Reintentar')).not.toBeNull()
  })

  it('calls the onRetry handler when the retry button is pressed', () => {
    const onRetry = vi.fn()
    const { root } = render(<ErrorView onRetry={onRetry} />)
    // Find the Button element and simulate onPress
    const buttons = root.root.findAllByType('Button')
    // Our mock Button is a function component, so findByProps with onPress
    const retryBtn = root.root.findAll((node) => {
      const props = (node as any).props
      return props && typeof props.onPress === 'function' && props.children === 'Reintentar'
    })
    expect(retryBtn.length).toBe(1)
    ;(retryBtn[0] as any).props.onPress()
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
