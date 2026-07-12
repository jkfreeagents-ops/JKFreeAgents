import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'

// Managers can cancel their own bids any time before resolution — once a
// bid is 'won'/'lost'/'cancelled' it's no longer eligible.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'manager')
  if (!session) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const managerId = session.sub
  const { bidId } = req.body ?? {}

  if (!bidId) {
    return res.status(400).json({ error: 'bidId is required' })
  }

  const { data: bid, error: fetchError } = await supabaseAdmin
    .from('bids')
    .select('id, manager_id, status')
    .eq('id', bidId)
    .maybeSingle()

  if (fetchError) {
    console.error('bid cancel lookup failed', fetchError)
    return res.status(500).json({ error: 'Cancel failed' })
  }
  if (!bid || bid.manager_id !== managerId) {
    return res.status(404).json({ error: 'Bid not found' })
  }
  if (bid.status !== 'open') {
    return res.status(400).json({ error: 'Only open bids can be cancelled' })
  }

  const { error: updateError } = await supabaseAdmin.from('bids').update({ status: 'cancelled' }).eq('id', bidId)

  if (updateError) {
    console.error('bid cancel update failed', updateError)
    return res.status(500).json({ error: 'Cancel failed' })
  }

  return res.status(200).json({ ok: true })
}
