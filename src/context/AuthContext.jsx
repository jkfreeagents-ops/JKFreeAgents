import { createContext, useCallback, useContext, useState } from 'react'
import {
  clearCommissionerSession,
  clearSession,
  getCommissionerSession,
  getSession,
  saveCommissionerSession,
  saveSession,
} from '../lib/session'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => getSession())
  const [commissionerSession, setCommissionerSession] = useState(() => getCommissionerSession())

  const login = useCallback((token, manager) => {
    saveSession(token, manager)
    setSession({ token, manager })
  }, [])

  const logout = useCallback(() => {
    clearSession()
    setSession(null)
  }, [])

  const loginCommissioner = useCallback((token) => {
    saveCommissionerSession(token)
    setCommissionerSession({ token })
  }, [])

  const logoutCommissioner = useCallback(() => {
    clearCommissionerSession()
    setCommissionerSession(null)
  }, [])

  const value = {
    manager: session?.manager ?? null,
    token: session?.token ?? null,
    login,
    logout,
    isCommissioner: Boolean(commissionerSession?.token),
    commissionerToken: commissionerSession?.token ?? null,
    loginCommissioner,
    logoutCommissioner,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
