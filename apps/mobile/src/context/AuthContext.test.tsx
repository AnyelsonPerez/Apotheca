import { describe, it, expect, beforeEach } from 'vitest'
import { Text } from 'react-native'
import { AuthProvider, useAuth } from './AuthContext'
import { render, act } from '../test/test-utils'
import { storage, mockFetch } from '../test/setup'
import { getAccessToken, clearTokens } from '../api/client'

/**
 * Helper: flush all pending microtasks/promises so async effects settle.
 */
async function flushPromises() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50))
  })
}

function makeAuthConsumer() {
  let authRef: ReturnType<typeof useAuth> | null = null
  function Consumer() {
    authRef = useAuth()
    return <Text>{JSON.stringify({
      isAuthenticated: authRef.isAuthenticated,
      userName: authRef.user?.name ?? null,
      isAuthLoading: authRef.isAuthLoading,
    })}</Text>
  }
  return { Consumer, getAuth: () => authRef }
}

function renderAuth() {
  const { Consumer, getAuth } = makeAuthConsumer()
  const result = render(
    <AuthProvider>
      <Consumer />
    </AuthProvider>
  )
  return { ...result, getAuth }
}

describe('AuthContext', () => {
  beforeEach(() => {
    storage.clear()
    mockFetch.mockReset()
    clearTokens()
  })

  it('starts unauthenticated when no token is stored', async () => {
    const { getAuth } = renderAuth()
    await flushPromises()
    const auth = getAuth()!
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.user).toBeNull()
    expect(auth.isAuthLoading).toBe(false)
  })

  it('starts authenticated when a token exists and /auth/me succeeds', async () => {
    storage.set('apotheca_token', 'tok123')
    const mockUser = { id: 'u1', email: 'a@b.com', name: 'Alice', is_admin: false }
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockUser,
    })

    const { getAuth } = renderAuth()
    await flushPromises()

    const auth = getAuth()!
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user?.name).toBe('Alice')
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/auth/me'),
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer tok123' }) })
    )
  })

  it('login() stores tokens and sets authenticated', async () => {
    const mockUser = { id: 'u2', email: 'b@c.com', name: 'Bob', is_admin: true }
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockUser,
    })

    const { getAuth } = renderAuth()
    await flushPromises()

    expect(await getAccessToken()).toBeNull()

    await act(async () => {
      await getAuth()!.login({ access_token: 'atk', refresh_token: 'rtk', token_type: 'bearer' })
    })

    expect(await getAccessToken()).toBe('atk')
    expect(getAuth()!.isAuthenticated).toBe(true)
    expect(getAuth()!.user?.name).toBe('Bob')
  })

  it('logout() clears tokens and user', async () => {
    storage.set('apotheca_token', 'tok123')
    storage.set('apotheca_refresh', 'rtok')
    const mockUser = { id: 'u1', email: 'a@b.com', name: 'Alice', is_admin: false }
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockUser,
    })

    const { getAuth } = renderAuth()
    await flushPromises()

    expect(await getAccessToken()).toBe('tok123')
    expect(getAuth()!.isAuthenticated).toBe(true)

    await act(async () => {
      await getAuth()!.logout()
    })

    expect(await getAccessToken()).toBeNull()
    expect(storage.has('apotheca_token')).toBe(false)
    expect(storage.has('apotheca_refresh')).toBe(false)
    expect(getAuth()!.isAuthenticated).toBe(false)
    expect(getAuth()!.user).toBeNull()
  })

  it('clears tokens when /auth/me fails on mount', async () => {
    storage.set('apotheca_token', 'badtoken')
    storage.set('apotheca_refresh', 'badrefresh')
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ detail: 'Invalid token' }),
    })
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ detail: 'Invalid refresh token' }),
    })

    renderAuth()
    await flushPromises()

    expect(storage.has('apotheca_token')).toBe(false)
    expect(storage.has('apotheca_refresh')).toBe(false)
  })
})
