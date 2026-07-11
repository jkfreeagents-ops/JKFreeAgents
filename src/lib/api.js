// Fetch wrapper for commissioner-only /api endpoints — attaches the bearer
// token and normalizes error handling so call sites don't repeat it.
export async function commissionerFetch(path, token, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  })

  const body = await res.json().catch(() => ({}))

  if (!res.ok) {
    throw new Error(body.error || `Request failed (${res.status})`)
  }

  return body
}
