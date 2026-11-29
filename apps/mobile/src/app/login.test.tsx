import { describe, it, expect, beforeEach, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Text } from 'react-native'
import LoginScreen from './login'
import { render, act } from '@/test/test-utils'
import { storage, mockFetch } from '@/test/setup'
import { AuthProvider } from '@/context/AuthContext'

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
}

function renderLogin() {
  const qc = makeQueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <LoginScreen />
      </AuthProvider>
    </QueryClientProvider>
  )
}

async function flushPromises() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50))
  })
}

describe('LoginScreen', () => {
  beforeEach(() => {
    storage.clear()
    mockFetch.mockReset()
  })

  it('renders the app title and login form', () => {
    const { queryByText, root } = renderLogin()
    expect(queryByText('Apotheca')).not.toBeNull()
    expect(queryByText('Inicia sesión')).not.toBeNull()
    expect(queryByText('Entrar')).not.toBeNull()
    // Email and Password inputs exist
    const emailInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Email'
    })
    expect(emailInput.length).toBe(1)
    const pwdInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Contraseña'
    })
    expect(pwdInput.length).toBe(1)
  })

  it('disables the submit button when email and password are empty', () => {
    const { root } = renderLogin()
    const submitBtn = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.children === 'Entrar' && props.disabled !== undefined
    })
    expect(submitBtn.length).toBe(1)
    expect((submitBtn[0] as any).props.disabled).toBe(true)
  })

  it('enables submit when email and password are valid', async () => {
    const { root } = renderLogin()

    const emailInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Email'
    })
    const pwdInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Contraseña'
    })

    await act(async () => {
      ;(emailInput[0] as any).props.onChangeText('user@example.com')
    })
    await act(async () => {
      ;(pwdInput[0] as any).props.onChangeText('password123')
    })

    const submitBtn = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.children === 'Entrar' && props.disabled !== undefined
    })
    expect((submitBtn[0] as any).props.disabled).toBe(false)
  })

  it('shows error message on failed login', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ detail: 'Credenciales inválidas' }),
    })

    const { root, queryByText } = renderLogin()

    const emailInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Email'
    })
    const pwdInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Contraseña'
    })

    await act(async () => {
      ;(emailInput[0] as any).props.onChangeText('user@example.com')
    })
    await act(async () => {
      ;(pwdInput[0] as any).props.onChangeText('password123')
    })

    const submitBtn = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.children === 'Entrar' && typeof props.onPress === 'function'
    })

    await act(async () => {
      ;(submitBtn[0] as any).props.onPress()
    })

    await flushPromises()

    expect(queryByText('Credenciales inválidas')).not.toBeNull()
  })

  it('calls apiFetch and stores tokens on successful login', async () => {
    const mockTokens = { access_token: 'atk', refresh_token: 'rtk', token_type: 'bearer' }
    const mockUser = { id: 'u1', email: 'user@example.com', name: 'User', is_admin: false }
    // /auth/login returns tokens
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockTokens,
    })
    // /auth/me returns user (called by AuthContext.login)
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockUser,
    })

    const { root } = renderLogin()

    const emailInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Email'
    })
    const pwdInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Contraseña'
    })

    await act(async () => {
      ;(emailInput[0] as any).props.onChangeText('user@example.com')
    })
    await act(async () => {
      ;(pwdInput[0] as any).props.onChangeText('password123')
    })

    const submitBtn = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.children === 'Entrar' && typeof props.onPress === 'function'
    })

    await act(async () => {
      ;(submitBtn[0] as any).props.onPress()
    })

    await flushPromises()

    // Verify /auth/login was called
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/auth/login'),
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"email":"user@example.com"'),
      }),
    )
    // Verify tokens were stored
    expect(storage.get('apotheca_token')).toBe('atk')
    expect(storage.get('apotheca_refresh')).toBe('rtk')
  })

  it('switches to register mode', async () => {
    const { queryByText, root } = renderLogin()

    // Click "Regístrate" link
    const registerLink = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && typeof props.onPress === 'function' &&
        props.children === '¿No tienes cuenta? Regístrate'
    })
    expect(registerLink.length).toBe(1)

    await act(async () => {
      ;(registerLink[0] as any).props.onPress()
    })

    expect(queryByText('Crea tu cuenta')).not.toBeNull()
    expect(queryByText('Crear cuenta')).not.toBeNull()
    // Name input should appear in register mode
    const nameInput = root.root.findAll((node: any) => {
      const props = (node as any).props
      return props && props.label === 'Nombre'
    })
    expect(nameInput.length).toBe(1)
  })
})
