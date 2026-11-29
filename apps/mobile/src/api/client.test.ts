import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { storage, mockFetch } from '../test/setup'
import {
  normaliseApiUrl,
  getApiUrl,
  setApiUrl,
  hasServerUrl,
  clearApiUrl,
  getStoredApiUrl,
  onApiUrlChange,
  getAccessToken,
  setTokens,
  clearTokens,
  apiFetch,
} from './client'
import type { TokenResponse } from './types'

const TOKENS: TokenResponse = {
  access_token: 'access-123',
  refresh_token: 'refresh-456',
  token_type: 'bearer',
}

beforeEach(() => {
  storage.clear()
  mockFetch.mockReset()
})

afterEach(() => {
  clearApiUrl()
})

describe('normaliseApiUrl', () => {
  it('appends /api if missing', () => {
    expect(normaliseApiUrl('http://192.168.1.1')).toBe('http://192.168.1.1/api')
    expect(normaliseApiUrl('https://example.com')).toBe('https://example.com/api')
  })

  it('does not append /api if already present', () => {
    expect(normaliseApiUrl('http://192.168.1.1/api')).toBe('http://192.168.1.1/api')
    expect(normaliseApiUrl('https://example.com/api')).toBe('https://example.com/api')
  })

  it('strips trailing slashes', () => {
    expect(normaliseApiUrl('http://192.168.1.1/')).toBe('http://192.168.1.1/api')
    expect(normaliseApiUrl('http://192.168.1.1/api/')).toBe('http://192.168.1.1/api')
  })

  it('throws on non-http protocol', () => {
    expect(() => normaliseApiUrl('ftp://example.com')).toThrow('URL inválida')
    expect(() => normaliseApiUrl('example.com')).toThrow('URL inválida')
  })

  it('throws on empty string', () => {
    expect(() => normaliseApiUrl('')).toThrow('URL inválida')
  })

  it('handles case-insensitive /api suffix', () => {
    expect(normaliseApiUrl('http://192.168.1.1/API')).toBe('http://192.168.1.1/API')
    expect(normaliseApiUrl('http://192.168.1.1/Api')).toBe('http://192.168.1.1/Api')
  })
})

describe('getApiUrl', () => {
  it('returns cached value on subsequent calls', async () => {
    await setApiUrl('http://10.0.0.1')
    const url1 = await getApiUrl()
    const url2 = await getApiUrl()
    expect(url1).toBe('http://10.0.0.1/api')
    expect(url2).toBe(url1)
  })

  it('returns default when nothing stored', async () => {
    clearApiUrl()
    const url = await getApiUrl()
    expect(url).toContain('/api')
  })
})

describe('setApiUrl', () => {
  it('stores normalised URL in AsyncStorage', async () => {
    await setApiUrl('http://192.168.50.8')
    expect(storage.get('apotheca_api_url')).toBe('http://192.168.50.8/api')
    expect(await hasServerUrl()).toBe(true)
  })

  it('caches the URL for subsequent getApiUrl calls', async () => {
    await setApiUrl('https://myserver.com')
    expect(await getApiUrl()).toBe('https://myserver.com/api')
  })
})

describe('hasServerUrl', () => {
  it('returns false when nothing stored', async () => {
    expect(await hasServerUrl()).toBe(false)
  })

  it('returns true after setApiUrl', async () => {
    await setApiUrl('http://192.168.1.100')
    expect(await hasServerUrl()).toBe(true)
  })
})

describe('clearApiUrl', () => {
  it('removes stored URL and cache', async () => {
    await setApiUrl('http://192.168.1.100')
    clearApiUrl()
    expect(await hasServerUrl()).toBe(false)
  })
})

describe('getStoredApiUrl', () => {
  it('returns null when nothing stored', async () => {
    expect(await getStoredApiUrl()).toBeNull()
  })

  it('returns normalised URL when stored', async () => {
    await setApiUrl('http://192.168.1.100')
    const stored = await getStoredApiUrl()
    expect(stored).toBe('http://192.168.1.100/api')
  })
})

describe('onApiUrlChange', () => {
  it('callback is called when setApiUrl is called', async () => {
    const cb = vi.fn()
    const unsub = onApiUrlChange(cb)
    await setApiUrl('http://10.0.0.5')
    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenCalledWith('http://10.0.0.5/api')
    unsub()
  })

  it('unsubscribe stops further callbacks', async () => {
    const cb = vi.fn()
    const unsub = onApiUrlChange(cb)
    await setApiUrl('http://10.0.0.6')
    unsub()
    await setApiUrl('http://10.0.0.7')
    expect(cb).toHaveBeenCalledTimes(1)
  })
})

describe('token helpers', () => {
  it('setTokens stores both tokens in AsyncStorage', async () => {
    await setTokens(TOKENS)
    expect(storage.get('apotheca_token')).toBe('access-123')
    expect(storage.get('apotheca_refresh')).toBe('refresh-456')
  })

  it('clearTokens removes both tokens', async () => {
    await setTokens(TOKENS)
    await clearTokens()
    expect(storage.get('apotheca_token')).toBeUndefined()
    expect(storage.get('apotheca_refresh')).toBeUndefined()
  })

  it('getAccessToken returns the stored access token', async () => {
    expect(await getAccessToken()).toBeNull()
    await setTokens(TOKENS)
    expect(await getAccessToken()).toBe('access-123')
  })

  it('getAccessToken returns null when nothing stored', async () => {
    expect(await getAccessToken()).toBeNull()
  })
})

describe('apiFetch', () => {
  beforeEach(async () => {
    // Prime the cache so apiBase() resolves immediately
    await setApiUrl('http://test.local')
    clearApiUrl()
    await setApiUrl('http://test.local')
  })

  it('makes a GET request to the correct URL with auth header', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true }) })
    await setTokens(TOKENS)

    await apiFetch('/health')

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, init] = mockFetch.mock.calls[0]
    expect(url).toBe('http://test.local/api/health')
    expect(init.method).toBeUndefined()
    expect(init.headers['Authorization']).toBe('Bearer access-123')
    expect(init.headers['Content-Type']).toBe('application/json')
  })

  it('returns JSON on success', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ hello: 'world' }) })
    const result = await apiFetch<{ hello: string }>('/data')
    expect(result).toEqual({ hello: 'world' })
  })

  it('omits Authorization header when no token is stored', async () => {
    await clearTokens()
    mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true }) })
    await apiFetch('/public')
    const [, init] = mockFetch.mock.calls[0]
    expect(init.headers['Authorization']).toBeUndefined()
  })

  it('throws with detail message on error response', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ detail: 'Bad request body' }),
    })
    await expect(apiFetch('/bad')).rejects.toThrow('Bad request body')
  })

  it('falls back to statusText when detail is missing', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      json: async () => { throw new Error('not json') },
    })
    await expect(apiFetch('/boom')).rejects.toThrow('Internal Server Error')
  })

  it('returns undefined for 204 No Content', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, status: 204, json: async () => undefined })
    await setTokens(TOKENS)
    const result = await apiFetch('/no-content')
    await expect(result).toBeUndefined()
  })

  it('attempts token refresh on 401 and retries with new token', async () => {
    await setTokens(TOKENS)
    // First call: 401
    mockFetch.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ detail: 'Unauthorized' }) })
    // Refresh call: returns new tokens
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ access_token: 'new-access', refresh_token: 'new-refresh', token_type: 'bearer' }),
    })
    // Retry call: success
    mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ refreshed: true }) })

    const result = await apiFetch<{ refreshed: boolean }>('/protected')
    expect(result).toEqual({ refreshed: true })

    // Three fetch calls: original, refresh, retry
    expect(mockFetch).toHaveBeenCalledTimes(3)
    // The retry (third call) should carry the refreshed token
    const retryInit = mockFetch.mock.calls[2][1]
    expect(retryInit.headers['Authorization']).toBe('Bearer new-access')
    // The new token should have been persisted
    expect(storage.get('apotheca_token')).toBe('new-access')
    expect(storage.get('apotheca_refresh')).toBe('new-refresh')
  })

  it('throws when refresh also fails with 401', async () => {
    await setTokens(TOKENS)
    // First call: 401
    mockFetch.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ detail: 'Unauthorized' }) })
    // Refresh call: also 401 -> returns non-ok
    mockFetch.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ detail: 'Unauthorized' }) })

    await expect(apiFetch('/protected')).rejects.toThrow()

    // Tokens should be cleared on refresh failure
    expect(storage.get('apotheca_token')).toBeUndefined()
    expect(storage.get('apotheca_refresh')).toBeUndefined()
  })

  it('throws when refresh fails without refresh token', async () => {
    // No tokens stored -> refreshAccessToken returns null
    mockFetch.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ detail: 'Unauthorized' }) })

    await expect(apiFetch('/protected')).rejects.toThrow()
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })
})
