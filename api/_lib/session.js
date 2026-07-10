import { createHmac, timingSafeEqual } from 'node:crypto'

// Minimal HMAC-signed session token — payload.signature, both base64url.
// Deliberately not a full JWT: there's only ever one algorithm (HS256 via
// SESSION_SECRET), so there's no "alg" field to spoof and less surface
// area than pulling in a general-purpose JWT library.
const SECRET = process.env.SESSION_SECRET
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30

function requireSecret() {
  if (!SECRET) throw new Error('Missing SESSION_SECRET')
  return SECRET
}

export function signSession(payload, expiresInSeconds = THIRTY_DAYS_SECONDS) {
  const secret = requireSecret()
  const body = JSON.stringify({
    ...payload,
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
  })
  const payloadB64 = Buffer.from(body).toString('base64url')
  const signature = createHmac('sha256', secret).update(payloadB64).digest('base64url')
  return `${payloadB64}.${signature}`
}

export function verifySession(token) {
  const secret = requireSecret()
  if (!token || typeof token !== 'string' || !token.includes('.')) return null

  const [payloadB64, signature] = token.split('.')
  const expectedSignature = createHmac('sha256', secret).update(payloadB64).digest('base64url')

  const signatureBuf = Buffer.from(signature)
  const expectedBuf = Buffer.from(expectedSignature)
  if (signatureBuf.length !== expectedBuf.length || !timingSafeEqual(signatureBuf, expectedBuf)) {
    return null
  }

  let payload
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString())
  } catch {
    return null
  }

  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null
  return payload
}

// Pulls a bearer token out of an incoming request's Authorization header.
// Use with verifySession() to gate protected /api endpoints.
export function getBearerToken(req) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) return null
  return header.slice('Bearer '.length).trim()
}
