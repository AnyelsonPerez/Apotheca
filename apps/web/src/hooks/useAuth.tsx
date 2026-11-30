import { createContext, useContext, useMemo, useState, useEffect, type ReactNode } from 'react'
import { clearTokens, getAccessToken, setTokens as persistTokens } from '../api/client'
import type { TokenResponse, User } from '../api/types'

interface AuthContextValue {
  isAuthenticated: boolean
  user: User | null
  login: (user: User, tokens: TokenResponse) => void
  logout: () => void
}

const AuthContext = createContext<AuthContextValue>({
  isAuthenticated: false,
  user: null,
  login: () => {},
  logout: () => {},
})

export function AuthProvider({ children }: { readonly children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(!!getAccessToken())
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    const onUnauthorized = () => logout()
    window.addEventListener('apotheca:unauthorized', onUnauthorized)
    return () => window.removeEventListener('apotheca:unauthorized', onUnauthorized)
  }, [])

  const login = (user: User, tokens: TokenResponse) => {
    persistTokens(tokens.access_token, tokens.refresh_token)
    setUser(user)
    setIsAuthenticated(true)
  }

  const logout = () => {
    clearTokens()
    setUser(null)
    setIsAuthenticated(false)
  }

  const contextValue = useMemo(
    () => ({ isAuthenticated, user, login, logout }),
    [isAuthenticated, user, login, logout],
  )

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
