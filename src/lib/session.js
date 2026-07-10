const STORAGE_KEY = 'jkfa_session'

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
