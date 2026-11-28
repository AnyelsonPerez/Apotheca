import { describe, it, expect } from 'vitest'
import { renderHook, act } from '../test/test-utils'
import { useToast } from './use-toast'

describe('useToast', () => {
  it('starts with no toast', () => {
    const { result } = renderHook(() => useToast())
    expect(result.current.toast).toBeNull()
  })

  it('shows a toast with default type success', () => {
    const { result } = renderHook(() => useToast())
    act(() => {
      result.current.show('Saved!')
    })
    expect(result.current.toast).toEqual({ message: 'Saved!', type: 'success' })
  })

  it('shows a toast with the specified type', () => {
    const { result } = renderHook(() => useToast())
    act(() => {
      result.current.show('Something went wrong', 'error')
    })
    expect(result.current.toast).toEqual({ message: 'Something went wrong', type: 'error' })
  })

  it('can show an info toast', () => {
    const { result } = renderHook(() => useToast())
    act(() => {
      result.current.show('Heads up', 'info')
    })
    expect(result.current.toast).toEqual({ message: 'Heads up', type: 'info' })
  })

  it('hides the toast when hide is called', () => {
    const { result } = renderHook(() => useToast())
    act(() => {
      result.current.show('Visible')
    })
    expect(result.current.toast).not.toBeNull()
    act(() => {
      result.current.hide()
    })
    expect(result.current.toast).toBeNull()
  })

  it('replaces the current toast when show is called again', () => {
    const { result } = renderHook(() => useToast())
    act(() => {
      result.current.show('First', 'success')
    })
    act(() => {
      result.current.show('Second', 'error')
    })
    expect(result.current.toast).toEqual({ message: 'Second', type: 'error' })
  })
})
