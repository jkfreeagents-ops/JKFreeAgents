import { createContext, useCallback, useContext, useState } from 'react'
import { clearSession, getSession, saveSession } from '../lib/session'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => getSession())

  const login = useCallback((token, manager) => {
    saveSession(token, manager)
    setSession({ token, manager })
  }, [])

  const logout = useCallback(() => {
    clearSession()
    setSession(null)
  }, [])

  const value = {
    manager: session?.manager ?? null,
    token: session?.token ?? null,
    login,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
