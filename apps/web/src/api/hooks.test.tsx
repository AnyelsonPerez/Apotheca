import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactNode } from 'react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { handlers, mockInventory, mockMedications } from '../test/mocks/handlers'
import { setTokens, clearTokens } from './client'
import {
  useLogin,
  useRegister,
  useCimaSearch,
  useCimaDetail,
  useCimaBarcodeLookup,
  useInventory,
  useMedications,
  useAddMedication,
  useDeleteMedication,
  useCreateLot,
  useUpdateLot,
  useDeleteLot,
  useSettings,
  useUpdateSetting,
  useAlerts,
} from './hooks'

const server = setupServer(...handlers)

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

function wrapper(qc?: QueryClient) {
  const client = qc ?? new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
}

beforeEach(() => {
  localStorage.clear()
})

describe('useLogin', () => {
  it('posts credentials and returns tokens on success', async () => {
    const { result } = renderHook(() => useLogin(), { wrapper: wrapper() })
    act(() => {
      result.current.mutate({ email: 'test@example.com', password: 'testpassword123' })
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.access_token).toBe('mock-access-token')
    expect(result.current.data?.token_type).toBe('bearer')
  })

  it('surfaces an error on bad credentials', async () => {
    const { result } = renderHook(() => useLogin(), { wrapper: wrapper() })
    act(() => {
      result.current.mutate({ email: 'wrong@example.com', password: 'nope' })
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.message).toMatch(/incorrectos/i)
  })
})

describe('useRegister', () => {
  it('returns tokens for a new email', async () => {
    const { result } = renderHook(() => useRegister(), { wrapper: wrapper() })
    act(() => {
      result.current.mutate({ email: 'newuser@example.com', name: 'New User', password: 'password123' })
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.access_token).toBe('mock-access-token')
  })

  it('errors on an existing email', async () => {
    const { result } = renderHook(() => useRegister(), { wrapper: wrapper() })
    act(() => {
      result.current.mutate({ email: 'existing@example.com', name: 'Dup', password: 'password123' })
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.message).toMatch(/already registered/i)
  })
})

describe('useInventory', () => {
  it('fetches inventory items', async () => {
    setTokens('tok', 'ref')
    const { result } = renderHook(() => useInventory(), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(mockInventory)
    expect(result.current.data?.length).toBe(2)
    clearTokens()
  })

  it('returns empty array when no inventory', async () => {
    setTokens('tok', 'ref')
    server.use(http.get('/api/inventory', () => HttpResponse.json([])))
    const { result } = renderHook(() => useInventory(), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual([])
    clearTokens()
  })
})

describe('useMedications', () => {
  it('fetches medications list', async () => {
    setTokens('tok', 'ref')
    const { result } = renderHook(() => useMedications(), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(mockMedications)
    clearTokens()
  })
})

describe('useCimaSearch', () => {
  it('is disabled when query is shorter than 2 chars', () => {
    setTokens('tok', 'ref')
    const { result } = renderHook(() => useCimaSearch('a'), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe('idle')
    clearTokens()
  })

  it('fetches results when query has 2+ chars', async () => {
    setTokens('tok', 'ref')
    const { result } = renderHook(() => useCimaSearch('amoxi'), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.cima.length).toBe(1)
    expect(result.current.data?.inventory.length).toBe(1)
    expect(result.current.data?.total_cima).toBe(1)
    clearTokens()
  })
})

describe('useCimaDetail', () => {
  it('is disabled when nregistro is null', () => {
    const { result } = renderHook(() => useCimaDetail(null), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe('idle')
  })

  it('fetches detail for a given nregistro', async () => {
    setTokens('tok', 'ref')
    const { result } = renderHook(() => useCimaDetail('789012'), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.nregistro).toBe('789012')
    expect(result.current.data?.presentaciones?.length).toBe(1)
    clearTokens()
  })
})

describe('useCimaBarcodeLookup', () => {
  it('looks up a barcode and returns the CIMA result', async () => {
    setTokens('tok', 'ref')
    const { result } = renderHook(() => useCimaBarcodeLookup(), { wrapper: wrapper() })
    act(() => {
      result.current.mutate('8470001234567')
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.nregistro).toBe('789012')
    expect(result.current.data?.in_inventory).toBe(false)
    clearTokens()
  })
})

describe('useAddMedication', () => {
  it('creates a medication by nregistro and invalidates queries', async () => {
    setTokens('tok', 'ref')
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    qc.setQueryData(['inventory'], [])
    qc.setQueryData(['medications'], [])
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries')
    const { result } = renderHook(() => useAddMedication(), { wrapper: wrapper(qc) })
    act(() => {
      result.current.mutate('789012')
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.national_code).toBe('789012')
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['inventory'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['medications'] })
    clearTokens()
  })
})

describe('useDeleteMedication', () => {
  it('deletes a medication by id and invalidates queries', async () => {
    setTokens('tok', 'ref')
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries')
    const { result } = renderHook(() => useDeleteMedication(), { wrapper: wrapper(qc) })
    act(() => {
      result.current.mutate('med-1')
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['inventory'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['medications'] })
    clearTokens()
  })
})

describe('useCreateLot', () => {
  it('creates a lot and invalidates inventory', async () => {
    setTokens('tok', 'ref')
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries')
    const { result } = renderHook(() => useCreateLot(), { wrapper: wrapper(qc) })
    act(() => {
      result.current.mutate({ medication_id: 'med-1', quantity: 10 })
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.medication_id).toBe('med-1')
    expect(result.current.data?.quantity).toBe(10)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['inventory'] })
    clearTokens()
  })
})

describe('useUpdateLot', () => {
  it('updates a lot by id and invalidates inventory', async () => {
    setTokens('tok', 'ref')
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries')
    const { result } = renderHook(() => useUpdateLot(), { wrapper: wrapper(qc) })
    act(() => {
      result.current.mutate({ id: 'lot-1', quantity: 99 })
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.id).toBe('lot-1')
    expect(result.current.data?.quantity).toBe(99)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['inventory'] })
    clearTokens()
  })
})

describe('useDeleteLot', () => {
  it('deletes a lot by id and invalidates inventory', async () => {
    setTokens('tok', 'ref')
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries')
    const { result } = renderHook(() => useDeleteLot(), { wrapper: wrapper(qc) })
    act(() => {
      result.current.mutate('lot-1')
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['inventory'] })
    clearTokens()
  })
})

describe('useSettings', () => {
  it('fetches settings', async () => {
    setTokens('tok', 'ref')
    const { result } = renderHook(() => useSettings(), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.length).toBe(4)
    expect(result.current.data?.[0].key).toBe('expiry_warning_days')
    clearTokens()
  })
})

describe('useUpdateSetting', () => {
  it('updates a setting by key and invalidates settings', async () => {
    setTokens('tok', 'ref')
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries')
    const { result } = renderHook(() => useUpdateSetting(), { wrapper: wrapper(qc) })
    act(() => {
      result.current.mutate({ key: 'expiry_warning_days', value: '60' })
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.key).toBe('expiry_warning_days')
    expect(result.current.data?.value).toBe('60')
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['settings'] })
    clearTokens()
  })
})

describe('useAlerts', () => {
  it('fetches alerts', async () => {
    setTokens('tok', 'ref')
    const { result } = renderHook(() => useAlerts(), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.expiry).toEqual([])
    expect(result.current.data?.depletion).toEqual([])
    clearTokens()
  })
})
