import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'

// Drops a player: records it in dropped_players (waiver pool) with the true
// original owner/salary preserved for later auction-refund math, refunds
// the current holder's cap by the salary they were paying, then removes
// the live roster row. dropped_players.roster_id is left null here rather
// than pointed at the row we're about to delete — ON DELETE SET NULL would
// just null it out again once the roster row is gone, so setting it would
// be misleading.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'commissioner')
  if (!session) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { rosterId } = req.body ?? {}

  if (!rosterId) {
    return res.status(400).json({ error: 'rosterId is required' })
  }

  const { data: roster, error: fetchError } = await supabaseAdmin
    .from('rosters')
    .select('*')
    .eq('id', rosterId)
    .maybeSingle()

  if (fetchError) {
    console.error('drop lookup failed', fetchError)
    return res.status(500).json({ error: 'Drop failed' })
  }
  if (!roster) {
    return res.status(404).json({ error: 'Roster entry not found' })
  }

  const { error: dropError } = await supabaseAdmin.from('dropped_players').insert({
    season_id: roster.season_id,
    player_name: roster.player_name,
    position: roster.position,
    orig_salary: roster.orig_salary ?? roster.salary,
    orig_owner_id: roster.orig_owner_id ?? roster.manager_id,
    dropped_by_id: roster.manager_id,
  })

  if (dropError) {
    console.error('drop insert failed', dropError)
    return res.status(500).json({ error: 'Drop failed' })
  }

  const { error: deleteError } = await supabaseAdmin.from('rosters').delete().eq('id', rosterId)

  if (deleteError) {
    console.error('drop roster delete failed', deleteError)
    return res.status(500).json({ error: 'Drop failed' })
  }

  const { data: cap, error: capFetchError } = await supabaseAdmin
    .from('caps')
    .select('amount')
    .eq('season_id', roster.season_id)
    .eq('manager_id', roster.manager_id)
    .maybeSingle()

  if (capFetchError) {
    console.error('drop cap lookup failed', capFetchError)
  } else if (cap) {
    const { error: capUpdateError } = await supabaseAdmin
      .from('caps')
      .update({ amount: cap.amount + roster.salary })
      .eq('season_id', roster.season_id)
      .eq('manager_id', roster.manager_id)

    if (capUpdateError) {
      console.error('drop cap refund failed', capUpdateError)
    }
  }

  await supabaseAdmin.from('history').insert({
    season_id: roster.season_id,
    manager_id: roster.manager_id,
    type: 'commissioner_drop',
    description: `Commissioner dropped ${roster.player_name} to the waiver pool`,
  })

  return res.status(200).json({ ok: true })
}
