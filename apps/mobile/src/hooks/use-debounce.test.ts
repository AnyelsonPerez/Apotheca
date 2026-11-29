import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '../test/test-utils'
import { useDebounce } from './use-debounce'

describe('useDebounce', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the initial value immediately', () => {
    const { result } = renderHook(() => useDebounce('hello', 400))
    expect(result.current).toBe('hello')
  })

  it('returns the debounced value after the delay', () => {
    const { result, rerender } = renderHook((props: any) => useDebounce(props.value, props.delay), {
      initialProps: { value: 'hello', delay: 400 },
    })

    rerender({ value: 'world', delay: 400 })
    // Before the timer fires, the old value is still returned
    expect(result.current).toBe('hello')

    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(result.current).toBe('world')
  })

  it('does not update when the value changes before the delay elapses', () => {
    const { result, rerender } = renderHook((props: any) => useDebounce(props.value, 400), {
      initialProps: { value: 'a' },
    })

    rerender({ value: 'b' })
    act(() => {
      vi.advanceTimersByTime(200)
    })
    // Halfway through — should still be 'a'
    expect(result.current).toBe('a')

    // Change again — resets the timer
    rerender({ value: 'c' })
    act(() => {
      vi.advanceTimersByTime(200)
    })
    // Only 200ms since the last change — should still be 'a'
    expect(result.current).toBe('a')

    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(result.current).toBe('c')
  })

  it('uses the default delay of 400ms when not specified', () => {
    const { result, rerender } = renderHook((props: any) => useDebounce(props.value), {
      initialProps: { value: 'first' },
    })

    rerender({ value: 'second' })
    act(() => {
      vi.advanceTimersByTime(399)
    })
    expect(result.current).toBe('first')
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(result.current).toBe('second')
  })

  it('updates immediately when value changes but delay has not been reached if value stays the same', () => {
    const { result } = renderHook(() => useDebounce('stable', 400))
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(result.current).toBe('stable')
  })
})
