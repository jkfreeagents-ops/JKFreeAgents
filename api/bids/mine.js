import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'

// The only way a manager can see bid data at all — bids is locked to
// service-role in RLS, and this only ever returns the caller's own rows.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'manager')
  if (!session) return

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const managerId = session.sub
  const { seasonId } = req.query ?? {}

  if (!seasonId || typeof seasonId !== 'string') {
    return res.status(400).json({ error: 'seasonId is required' })
  }

  const { data, error } = await supabaseAdmin
    .from('bids')
    .select('*')
    .eq('season_id', seasonId)
    .eq('manager_id', managerId)
    .order('submitted_at', { ascending: false })

  if (error) {
    console.error('bids/mine lookup failed', error)
    return res.status(500).json({ error: 'Could not load bids' })
  }

  return res.status(200).json({ bids: data })
}
