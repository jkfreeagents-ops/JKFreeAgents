import { requireRole } from '../_lib/requireRole.js'
import { resolveAuction } from '../_lib/resolveAuction.js'

// Manual "Resolve Auction Now" trigger from the commissioner dashboard.
// The same resolution logic also runs on a schedule via api/cron/resolve.js.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'commissioner')
  if (!session) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { seasonId } = req.body ?? {}
  if (!seasonId) {
    return res.status(400).json({ error: 'seasonId is required' })
  }

  try {
    const result = await resolveAuction(seasonId)
    return res.status(200).json(result)
  } catch (err) {
    console.error('resolve failed', err)
    return res.status(500).json({ error: 'Resolution failed' })
  }
}
