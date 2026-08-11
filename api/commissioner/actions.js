import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'
import { resolveCashParties, buildTradeDescription } from '../_lib/tradeCash.js'

// Single endpoint for cap/drop/trade commissioner actions — merged from
// separate files to stay under Vercel's Hobby plan's 12-serverless-function
// limit. Dispatches on body.action rather than method/path since all three
// were already POST-only with different body shapes.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'commissioner')
  if (!session) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { action } = req.body ?? {}

  if (action === 'cap') return adjustCap(req, res)
  if (action === 'drop') return dropPlayer(req, res)
  if (action === 'trade') return tradePlayer(req, res)

  return res.status(400).json({ error: 'action must be one of: cap, drop, trade' })
}

async function adjustCap(req, res) {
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

// Drops a player: records it in dropped_players (waiver pool) with the true
// original owner/salary preserved for later auction-refund math, refunds
// the current holder's cap by the salary they were paying, then removes
// the live roster row. dropped_players.roster_id is left null here rather
// than pointed at the row we're about to delete — ON DELETE SET NULL would
// just null it out again once the roster row is gone, so setting it would
// be misleading.
async function dropPlayer(req, res) {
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

// Cap hit stays with whoever originally paid for the player: a trade only
// reassigns manager_id. orig_owner_id/orig_salary are set once (on the
// first trade) and never overwritten by later trades, so they always point
// back to the true original owner/salary for keeper and drop-refund math.
//
// Optional cash: cashDirection 'b_pays_a' is the classic "cash for player"
// (the manager receiving the player pays); 'a_pays_b' is the giving
// manager sweetening the deal. Unless force is true, the paying manager's
// cap is validated *before* any write happens — a rejected trade leaves
// nothing in the database. force skips that check but always leaves an
// audit trail in the history description.
async function tradePlayer(req, res) {
  const { rosterId, toManagerId, cashAmount, cashDirection, force } = req.body ?? {}

  if (!rosterId || !toManagerId) {
    return res.status(400).json({ error: 'rosterId and toManagerId are required' })
  }

  let cash = 0
  if (cashAmount != null && cashAmount !== '') {
    const parsed = Number(cashAmount)
    if (!Number.isFinite(parsed) || parsed < 0) {
      return res.status(400).json({ error: 'cashAmount must be a non-negative number' })
    }
    cash = parsed
  }
  if (cash > 0 && cashDirection !== 'a_pays_b' && cashDirection !== 'b_pays_a') {
    return res.status(400).json({ error: 'cashDirection must be "a_pays_b" or "b_pays_a" when cashAmount is set' })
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

  const fromManagerId = roster.manager_id
  const { payingManagerId, receivingManagerId } = resolveCashParties(fromManagerId, toManagerId, cashDirection)

  if (cash > 0 && !force) {
    const { data: payingCap, error: capError } = await supabaseAdmin
      .from('caps')
      .select('amount')
      .eq('season_id', roster.season_id)
      .eq('manager_id', payingManagerId)
      .maybeSingle()

    if (capError) {
      console.error('trade cap check failed', capError)
      return res.status(500).json({ error: 'Trade failed' })
    }

    const available = payingCap?.amount ?? 0
    if (available < cash) {
      const { data: payingManager } = await supabaseAdmin
        .from('managers')
        .select('name')
        .eq('id', payingManagerId)
        .maybeSingle()

      return res.status(400).json({
        error: `Trade rejected — ${payingManager?.name ?? 'That manager'} only has $${available} available and cannot send $${cash}.`,
      })
    }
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

  if (cash > 0) {
    const { data: payingCap } = await supabaseAdmin
      .from('caps')
      .select('amount')
      .eq('season_id', roster.season_id)
      .eq('manager_id', payingManagerId)
      .maybeSingle()

    if (payingCap) {
      await supabaseAdmin
        .from('caps')
        .update({ amount: payingCap.amount - cash })
        .eq('season_id', roster.season_id)
        .eq('manager_id', payingManagerId)
    }

    const { data: receivingCap } = await supabaseAdmin
      .from('caps')
      .select('amount')
      .eq('season_id', roster.season_id)
      .eq('manager_id', receivingManagerId)
      .maybeSingle()

    if (receivingCap) {
      await supabaseAdmin
        .from('caps')
        .update({ amount: receivingCap.amount + cash })
        .eq('season_id', roster.season_id)
        .eq('manager_id', receivingManagerId)
    }
  }

  const { data: fromManager } = await supabaseAdmin.from('managers').select('name').eq('id', fromManagerId).maybeSingle()
  const { data: toManager } = await supabaseAdmin.from('managers').select('name').eq('id', toManagerId).maybeSingle()

  const description = buildTradeDescription({
    fromName: fromManager?.name ?? 'Unknown',
    toName: toManager?.name ?? 'Unknown',
    playerName: roster.player_name,
    cash,
    cashDirection,
    force: Boolean(force),
  })

  await supabaseAdmin.from('history').insert({
    season_id: roster.season_id,
    manager_id: toManagerId,
    type: 'commissioner_trade',
    description,
  })

  return res.status(200).json({ roster: updated })
}
