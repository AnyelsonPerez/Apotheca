/**
 * Lightweight test utilities that avoid loading @testing-library/react-native
 * (which requires react-native and hits Flow syntax errors in vitest/node).
 *
 * We use react-test-renderer directly and provide renderHook + render helpers.
 */
import { type ReactNode } from 'react'
import TestRenderer, { act as rtrAct } from 'react-test-renderer'

/* ------------------------------------------------------------------ */
/*  renderHook                                                         */
/* ------------------------------------------------------------------ */

type RenderHookResult<T> = {
  result: { current: T }
  rerender: (props?: unknown) => void
  unmount: () => void
}

export function renderHook<T>(
  hookFn: (props: unknown) => T,
  options?: { initialProps?: unknown }
): RenderHookResult<T> {
  const initialProps = options?.initialProps
  const result: { current: T } = { current: undefined as unknown as T }

  function HookWrapper(props: { hookProps: unknown }) {
    result.current = hookFn(props.hookProps)
    return null
  }

  let testRenderer: TestRenderer.ReactTestRenderer | undefined
  let lastProps = initialProps

  rtrAct(() => {
    testRenderer = TestRenderer.create(
      <HookWrapper hookProps={initialProps} />
    )
  })

  function rerender(props?: unknown) {
    lastProps = props !== undefined ? props : lastProps
    rtrAct(() => {
      testRenderer?.update(<HookWrapper hookProps={lastProps} />)
    })
  }

  function unmount() {
    rtrAct(() => {
      testRenderer?.unmount()
    })
  }

  return { result, rerender, unmount }
}

export const act = rtrAct

/* ------------------------------------------------------------------ */
/*  render — component testing with react-test-renderer                */
/* ------------------------------------------------------------------ */

type RenderResult = {
  root: TestRenderer.ReactTestRenderer
  toJSON: () => any
  rerender: (ui: ReactNode) => void
  unmount: () => void
  /** Search the rendered tree for any text node matching `text`. */
  queryByText: (text: string) => string | null
  /** Get the text node or throw. */
  getByText: (text: string) => string
  /** Return all text nodes in the tree. */
  getAllText: () => string[]
  /** Find an element whose rendered text contains `substring`. */
  queryByTextContaining: (substring: string) => string | null
  /** Find an element by testID. */
  getByTestId: (id: string) => any
}

function collectText(node: any, acc: string[]): string[] {
  if (node == null) return acc
  if (typeof node === 'string' || typeof node === 'number') {
    acc.push(String(node))
    return acc
  }
  if (Array.isArray(node)) {
    for (const child of node) collectText(child, acc)
    return acc
  }
  if (typeof node === 'object') {
    if (typeof node.children === 'string') {
      acc.push(node.children)
    } else if (typeof node.children === 'number') {
      acc.push(String(node.children))
    } else if (Array.isArray(node.children)) {
      for (const child of node.children) collectText(child, acc)
    }
  }
  return acc
}

export function render(ui: ReactNode): RenderResult {
  let renderer: TestRenderer.ReactTestRenderer

  rtrAct(() => {
    renderer = TestRenderer.create(ui as any)
  })

  function toJSON(): any {
    return renderer.toJSON()
  }

  function getAllText(): string[] {
    const tree = renderer.toJSON()
    return collectText(tree, [])
  }

  function queryByText(text: string): string | null {
    const all = getAllText()
    return all.find((t) => t === text) ?? null
  }

  function queryByTextContaining(substring: string): string | null {
    const all = getAllText()
    // Check each individual entry
    const found = all.find((t) => t.includes(substring))
    if (found) return found
    // Also check the joined text (for JSX that splits text into multiple nodes)
    const joined = all.join('')
    return joined.includes(substring) ? joined : null
  }

  function getByText(text: string): string {
    const result = queryByText(text)
    if (result === null) {
      throw new Error(`Unable to find text "${text}" in:\n${JSON.stringify(toJSON(), null, 2)}`)
    }
    return result
  }

  function getByTestId(id: string): any {
    const root = renderer.root
    return root.findByProps({ testID: id })
  }

  function rerender(nextUi: ReactNode) {
    rtrAct(() => {
      renderer.update(nextUi as any)
    })
  }

  function unmount() {
    rtrAct(() => {
      renderer.unmount()
    })
  }

  return {
    get root() { return renderer },
    toJSON,
    rerender,
    unmount,
    queryByText,
    getByText,
    getAllText,
    queryByTextContaining,
    getByTestId,
  }
}

/* ------------------------------------------------------------------ */
/*  waitFor — deterministic async assertion helper                     */
/* ------------------------------------------------------------------ */

/** Polls `fn` until it returns a non-null value or `timeout` ms elapse.
 *  Yields to the event loop between checks so React state updates flush.
 *  Throws an assertion error on timeout so missing UI cannot pass silently. */
export async function waitFor<T>(
  fn: () => T | null,
  options: { timeout?: number; interval?: number } = {},
): Promise<T> {
  const { timeout = 3000, interval = 50 } = options
  const start = Date.now()
  let last: T | null = null
  while (Date.now() - start < timeout) {
    rtrAct(() => {})
    last = fn()
    if (last !== null && last !== undefined) return last
    await new Promise((r) => setTimeout(r, interval))
  }
  throw new Error(
    `waitFor timed out after ${timeout}ms. Last value: ${JSON.stringify(last)}`,
  )
}

export { TestRenderer }
