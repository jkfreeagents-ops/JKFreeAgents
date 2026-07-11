import { getBearerToken, verifySession } from './session.js'

// Gate for protected /api endpoints. Verifies the bearer session token and
// checks its role; writes the 401 response itself on failure. Callers
// should `return` immediately when this returns null.
export function requireRole(req, res, role) {
  const token = getBearerToken(req)
  const payload = token ? verifySession(token) : null

  if (!payload || payload.role !== role) {
    res.status(401).json({ error: 'Unauthorized' })
    return null
  }

  return payload
}
