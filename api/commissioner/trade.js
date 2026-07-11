import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'

// Cap hit stays with whoever originally paid for the player: a trade only
// reassigns manager_id. orig_owner_id/orig_salary are set once (on the
// first trade) and never overwritten by later trades, so they always point
// back to the true original owner/salary for keeper and drop-refund math.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'commissioner')
  if (!session) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { rosterId, toManagerId } = req.body ?? {}

  if (!rosterId || !toManagerId) {
    return res.status(400).json({ error: 'rosterId and toManagerId are required' })
  }

  const { data: roster, error: fetchError } = await supabaseAdmin
    .from('rosters')
    .select('*')
    .eq('id', rosterId)
    .maybeSingle()

  if (fetchError) {
    console.error('trade lookup failed', fetchError)
    return res.status(500).json({ error: 'Trade failed' })
  }
  if (!roster) {
    return res.status(404).json({ error: 'Roster entry not found' })
  }
  if (roster.manager_id === toManagerId) {
    return res.status(400).json({ error: 'Player is already on that roster' })
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('rosters')
    .update({
      manager_id: toManagerId,
      traded: true,
      orig_owner_id: roster.orig_owner_id ?? roster.manager_id,
      orig_salary: roster.orig_salary ?? roster.salary,
    })
    .eq('id', rosterId)
    .select()
    .single()

  if (updateError) {
    console.error('trade update failed', updateError)
    return res.status(500).json({ error: 'Trade failed' })
  }

  await supabaseAdmin.from('history').insert({
    season_id: roster.season_id,
    manager_id: toManagerId,
    type: 'commissioner_trade',
    description: `Commissioner traded ${roster.player_name} to a new roster`,
  })

  return res.status(200).json({ roster: updated })
}
