import { timingSafeEqual } from 'node:crypto'

// Gate for the cron-triggered resolution endpoint. Vercel Cron
// automatically sends `Authorization: Bearer <CRON_SECRET>` on requests it
// triggers when the CRON_SECRET env var is configured — this rejects any
// request that doesn't present that exact value, so the endpoint can't be
// hit publicly to force an early resolution.
export function requireCronSecret(req, res) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('CRON_SECRET is not configured')
    res.status(500).json({ error: 'Cron endpoint is not configured' })
    return false
  }

  const header = req.headers.authorization ?? ''
  const expected = `Bearer ${secret}`

  const headerBuf = Buffer.from(header)
  const expectedBuf = Buffer.from(expected)

  if (headerBuf.length !== expectedBuf.length || !timingSafeEqual(headerBuf, expectedBuf)) {
    res.status(401).json({ error: 'Unauthorized' })
    return false
  }

  return true
}
