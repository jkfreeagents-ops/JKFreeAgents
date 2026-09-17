import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'

// Tools for fixing up a resolution after the fact — Reverse Award and $2
// consolation pickup tracking. Combined into one file (GET for the two
// list views, POST dispatched on body.action) to stay well under Vercel's
// Hobby-plan 12-serverless-function cap rather than adding two more files.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'commissioner')
  if (!session) return

  if (req.method === 'GET') {
    const { seasonId, type } = req.query ?? {}
    if (!seasonId || typeof seasonId !== 'string') {
      return res.status(400).json({ error: 'seasonId is required' })
    }
    if (type === 'reverse-candidates') return listReverseCandidates(req, res, seasonId)
    if (type === 'consolation') return listConsolationEligible(req, res, seasonId)
    return res.status(400).json({ error: 'type must be "reverse-candidates" or "consolation"' })
  }

  if (req.method === 'POST') {
    const { action } = req.body ?? {}
    if (action === 'reverse-award') return reverseAward(req, res)
    if (action === 'consolation-award') return consolationAward(req, res)
    if (action === 'consolation-waive') return consolationWaive(req, res)
    return res.status(400).json({ error: 'action must be one of: reverse-award, consolation-award, consolation-waive' })
  }

  res.setHeader('Allow', 'GET, POST')
  return res.status(405).json({ error: 'Method not allowed' })
}

async function listReverseCandidates(req, res, seasonId) {
  const { data: bids, error } = await supabaseAdmin
    .from('bids')
    .select('id, player_name, position, manager_id, amount, resolved_at')
    .eq('season_id', seasonId)
    .eq('status', 'won')
    .order('resolved_at', { ascending: false })
    .limit(50)

  if (error) {
    console.error('reverse-candidates lookup failed', error)
    return res.status(500).json({ error: 'Could not load recently resolved players' })
  }

  const { data: managers, error: managersError } = await supabaseAdmin.from('managers').select('id, name')
  if (managersError) {
    console.error('reverse-candidates managers lookup failed', managersError)
    return res.status(500).json({ error: 'Could not load recently resolved players' })
  }
  const nameById = new Map(managers.map((m) => [m.id, m.name]))

  const candidates = bids.map((b) => ({
    bidId: b.id,
    playerName: b.player_name,
    position: b.position,
    managerId: b.manager_id,
    managerName: nameById.get(b.manager_id) ?? 'Unknown',
    amount: b.amount,
    resolvedAt: b.resolved_at,
  }))

  return res.status(200).json({ candidates })
}

// "Most recent resolution" = the max resolved_at among this season's
// resolved bids. Returns null if nothing has ever been resolved.
async function getMostRecentResolvedAt(seasonId) {
  const { data, error } = await supabaseAdmin
    .from('bids')
    .select('resolved_at')
    .eq('season_id', seasonId)
    .not('resolved_at', 'is', null)
    .order('resolved_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw error
  return data?.resolved_at ?? null
}

async function listConsolationEligible(req, res, seasonId) {
  let mostRecentResolvedAt
  try {
    mostRecentResolvedAt = await getMostRecentResolvedAt(seasonId)
  } catch (error) {
    console.error('consolation most-recent-resolution lookup failed', error)
    return res.status(500).json({ error: 'Could not load consolation eligibility' })
  }

  if (!mostRecentResolvedAt) {
    return res.status(200).json({ eligible: [] })
  }

  const { data: lostBids, error } = await supabaseAdmin
    .from('bids')
    .select('manager_id, player_name')
    .eq('season_id', seasonId)
    .eq('status', 'lost')
    .eq('resolved_at', mostRecentResolvedAt)
    .eq('consolation_status', 'pending')

  if (error) {
    console.error('consolation eligible lookup failed', error)
    return res.status(500).json({ error: 'Could not load consolation eligibility' })
  }

  const { data: managers, error: managersError } = await supabaseAdmin.from('managers').select('id, name')
  if (managersError) {
    console.error('consolation managers lookup failed', managersError)
    return res.status(500).json({ error: 'Could not load consolation eligibility' })
  }
  const nameById = new Map(managers.map((m) => [m.id, m.name]))

  const byManager = new Map()
  for (const bid of lostBids) {
    if (!byManager.has(bid.manager_id)) byManager.set(bid.manager_id, [])
    byManager.get(bid.manager_id).push(bid.player_name)
  }

  const eligible = [...byManager.entries()].map(([managerId, lostPlayers]) => ({
    managerId,
    managerName: nameById.get(managerId) ?? 'Unknown',
    lostPlayers,
  }))

  return res.status(200).json({ eligible })
}

// Undoes a winning award: removes the player from the winner's roster,
// refunds the winning bid to their cap, reverses any waiver-refund the
// original dropper was paid, and reopens every bid in that resolution
// batch for the same player so the commissioner can re-resolve correctly.
async function reverseAward(req, res) {
  const { bidId, reason } = req.body ?? {}

  if (!bidId || !reason || typeof reason !== 'string' || !reason.trim()) {
    return res.status(400).json({ error: 'bidId and a non-empty reason are required' })
  }

  const { data: bid, error: bidError } = await supabaseAdmin.from('bids').select('*').eq('id', bidId).maybeSingle()

  if (bidError) {
    console.error('reverse-award bid lookup failed', bidError)
    return res.status(500).json({ error: 'Reversal failed' })
  }
  if (!bid || bid.status !== 'won') {
    return res.status(400).json({ error: 'That bid is not a resolved win' })
  }

  const { data: rosterRow, error: rosterFetchError } = await supabaseAdmin
    .from('rosters')
    .select('id')
    .eq('season_id', bid.season_id)
    .eq('manager_id', bid.manager_id)
    .eq('player_name', bid.player_name)
    .eq('salary', bid.amount)
    .maybeSingle()

  if (rosterFetchError) {
    console.error('reverse-award roster lookup failed', rosterFetchError)
    return res.status(500).json({ error: 'Reversal failed' })
  }

  if (rosterRow) {
    const { error: rosterDeleteError } = await supabaseAdmin.from('rosters').delete().eq('id', rosterRow.id)
    if (rosterDeleteError) {
      console.error('reverse-award roster delete failed', rosterDeleteError)
      return res.status(500).json({ error: 'Reversal failed' })
    }
  } else {
    console.error(`reverse-award: no matching roster row for bid ${bidId} — refunding cap anyway`)
  }

  const { data: winnerCap, error: winnerCapError } = await supabaseAdmin
    .from('caps')
    .select('amount')
    .eq('season_id', bid.season_id)
    .eq('manager_id', bid.manager_id)
    .maybeSingle()

  if (winnerCapError) {
    console.error('reverse-award winner cap lookup failed', winnerCapError)
  } else if (winnerCap) {
    await supabaseAdmin
      .from('caps')
      .update({ amount: winnerCap.amount + bid.amount })
      .eq('season_id', bid.season_id)
      .eq('manager_id', bid.manager_id)
  }

  if (bid.dropped_player_id) {
    const { data: droppedPlayer, error: droppedPlayerError } = await supabaseAdmin
      .from('dropped_players')
      .select('orig_salary, dropped_by_id, picked_up')
      .eq('id', bid.dropped_player_id)
      .maybeSingle()

    if (droppedPlayerError) {
      console.error('reverse-award dropped_player lookup failed', droppedPlayerError)
    } else if (droppedPlayer && droppedPlayer.picked_up) {
      const refundAmount = Math.min(bid.amount, droppedPlayer.orig_salary)

      const { data: dropperCap, error: dropperCapError } = await supabaseAdmin
        .from('caps')
        .select('amount')
        .eq('season_id', bid.season_id)
        .eq('manager_id', droppedPlayer.dropped_by_id)
        .maybeSingle()

      if (dropperCapError) {
        console.error('reverse-award dropper cap lookup failed', dropperCapError)
      } else if (dropperCap) {
        await supabaseAdmin
          .from('caps')
          .update({ amount: dropperCap.amount - refundAmount })
          .eq('season_id', bid.season_id)
          .eq('manager_id', droppedPlayer.dropped_by_id)
      }

      await supabaseAdmin.from('dropped_players').update({ picked_up: false }).eq('id', bid.dropped_player_id)
    }
  }

  const { data: reopened, error: reopenError } = await supabaseAdmin
    .from('bids')
    .update({ status: 'open', resolved_at: null, consolation_status: null })
    .eq('season_id', bid.season_id)
    .eq('player_name', bid.player_name)
    .eq('resolved_at', bid.resolved_at)
    .select('id')

  if (reopenError) {
    console.error('reverse-award reopen failed', reopenError)
    return res.status(500).json({ error: 'Reversal failed partway through — check bid statuses manually' })
  }

  const { data: manager } = await supabaseAdmin.from('managers').select('name').eq('id', bid.manager_id).maybeSingle()

  await supabaseAdmin.from('history').insert({
    season_id: bid.season_id,
    manager_id: bid.manager_id,
    type: 'commissioner_reverse_award',
    description: `Commissioner reversed the award of ${bid.player_name} to ${manager?.name ?? 'Unknown'} ($${bid.amount}) — ${reason.trim()}. ${reopened.length} bid(s) reopened for re-resolution.`,
  })

  return res.status(200).json({ ok: true, playerName: bid.player_name, reopenedBids: reopened.length })
}

async function findPendingConsolationBids(seasonId, managerId) {
  const mostRecentResolvedAt = await getMostRecentResolvedAt(seasonId)
  if (!mostRecentResolvedAt) return []

  const { data, error } = await supabaseAdmin
    .from('bids')
    .select('id, player_name')
    .eq('season_id', seasonId)
    .eq('manager_id', managerId)
    .eq('status', 'lost')
    .eq('resolved_at', mostRecentResolvedAt)
    .eq('consolation_status', 'pending')

  if (error) throw error
  return data
}

async function consolationAward(req, res) {
  const { seasonId, managerId, playerName, position } = req.body ?? {}

  if (!seasonId || !managerId || !playerName) {
    return res.status(400).json({ error: 'seasonId, managerId, and playerName are required' })
  }

  let pendingBids
  try {
    pendingBids = await findPendingConsolationBids(seasonId, managerId)
  } catch (error) {
    console.error('consolation-award eligibility lookup failed', error)
    return res.status(500).json({ error: 'Consolation pickup failed' })
  }

  if (pendingBids.length === 0) {
    return res.status(400).json({ error: 'That manager is not eligible for a consolation pickup' })
  }

  const { error: rosterError } = await supabaseAdmin.from('rosters').insert({
    season_id: seasonId,
    manager_id: managerId,
    player_name: playerName,
    position: position ?? null,
    salary: 2,
  })

  if (rosterError) {
    console.error('consolation-award roster insert failed', rosterError)
    return res.status(500).json({ error: 'Consolation pickup failed' })
  }

  const { data: cap, error: capError } = await supabaseAdmin
    .from('caps')
    .select('amount')
    .eq('season_id', seasonId)
    .eq('manager_id', managerId)
    .maybeSingle()

  if (capError) {
    console.error('consolation-award cap lookup failed', capError)
  } else if (cap) {
    await supabaseAdmin
      .from('caps')
      .update({ amount: cap.amount - 2 })
      .eq('season_id', seasonId)
      .eq('manager_id', managerId)
  }

  await supabaseAdmin
    .from('bids')
    .update({ consolation_status: 'claimed' })
    .in(
      'id',
      pendingBids.map((b) => b.id),
    )

  const { data: manager } = await supabaseAdmin.from('managers').select('name').eq('id', managerId).maybeSingle()

  await supabaseAdmin.from('history').insert({
    season_id: seasonId,
    manager_id: managerId,
    type: 'consolation_claimed',
    description: `Commissioner awarded ${manager?.name ?? 'Unknown'} a $2 consolation pickup: ${playerName}`,
  })

  return res.status(200).json({ ok: true })
}

async function consolationWaive(req, res) {
  const { seasonId, managerId } = req.body ?? {}

  if (!seasonId || !managerId) {
    return res.status(400).json({ error: 'seasonId and managerId are required' })
  }

  let pendingBids
  try {
    pendingBids = await findPendingConsolationBids(seasonId, managerId)
  } catch (error) {
    console.error('consolation-waive eligibility lookup failed', error)
    return res.status(500).json({ error: 'Waive failed' })
  }

  if (pendingBids.length === 0) {
    return res.status(400).json({ error: 'That manager is not eligible for a consolation pickup' })
  }

  await supabaseAdmin
    .from('bids')
    .update({ consolation_status: 'waived' })
    .in(
      'id',
      pendingBids.map((b) => b.id),
    )

  const { data: manager } = await supabaseAdmin.from('managers').select('name').eq('id', managerId).maybeSingle()

  await supabaseAdmin.from('history').insert({
    season_id: seasonId,
    manager_id: managerId,
    type: 'consolation_waived',
    description: `Commissioner recorded ${manager?.name ?? 'Unknown'} waiving their $2 consolation pickup`,
  })

  return res.status(200).json({ ok: true })
}
