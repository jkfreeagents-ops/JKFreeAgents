import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'

export default async function handler(req, res) {
  const session = requireRole(req, res, 'commissioner')
  if (!session) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { seasonId, managerId, amount } = req.body ?? {}

  if (!seasonId || !managerId || amount == null) {
    return res.status(400).json({ error: 'seasonId, managerId, and amount are required' })
  }
  if (typeof amount !== 'number') {
    return res.status(400).json({ error: 'amount must be a number' })
  }

  const { data, error } = await supabaseAdmin
    .from('caps')
    .upsert({ season_id: seasonId, manager_id: managerId, amount }, { onConflict: 'season_id,manager_id' })
    .select()
    .single()

  if (error) {
    console.error('cap adjust failed', error)
    return res.status(500).json({ error: 'Failed to update cap' })
  }

  await supabaseAdmin.from('history').insert({
    season_id: seasonId,
    manager_id: managerId,
    type: 'commissioner_cap_adjust',
    description: `Commissioner set cap to $${amount}`,
  })

  return res.status(200).json({ cap: data })
}
