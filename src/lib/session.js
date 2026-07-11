const STORAGE_KEY = 'jkfa_session'
const COMMISSIONER_STORAGE_KEY = 'jkfa_commissioner_session'

export function saveSession(token, manager) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, manager }))
}

export function getSession() {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEY)
}

export function saveCommissionerSession(token) {
  localStorage.setItem(COMMISSIONER_STORAGE_KEY, JSON.stringify({ token }))
}

export function getCommissionerSession() {
  const raw = localStorage.getItem(COMMISSIONER_STORAGE_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function clearCommissionerSession() {
  localStorage.removeItem(COMMISSIONER_STORAGE_KEY)
}
