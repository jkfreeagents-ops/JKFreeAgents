import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'

// Single endpoint for all sealed-bid actions a manager can take — merged
// from separate submit/cancel/mine files to stay under Vercel's Hobby
// plan's 12-serverless-function-per-deployment limit. GET = list your own
// bids, POST = submit a bid, DELETE = cancel your own open bid.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'manager')
  if (!session) return

  if (req.method === 'GET') return listMine(req, res, session)
  if (req.method === 'POST') return submitBid(req, res, session)
  if (req.method === 'DELETE') return cancelBid(req, res, session)

  res.setHeader('Allow', 'GET, POST, DELETE')
  return res.status(405).json({ error: 'Method not allowed' })
}

async function listMine(req, res, session) {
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

// A bid targets either a waiver-pool player (droppedPlayerId set, refund
// math keyed off that row's orig_salary) or a pure free agent nobody has
// rostered this season (droppedPlayerId omitted).
async function submitBid(req, res, session) {
  const managerId = session.sub
  const { seasonId, playerName, position, amount, droppedPlayerId } = req.body ?? {}

  if (!seasonId || !playerName || amount == null) {
    return res.status(400).json({ error: 'seasonId, playerName, and amount are required' })
  }
  if (typeof amount !== 'number' || amount <= 0) {
    return res.status(400).json({ error: 'amount must be a positive number' })
  }

  let origSalary = null

  if (droppedPlayerId) {
    const { data: droppedPlayer, error: droppedPlayerError } = await supabaseAdmin
      .from('dropped_players')
      .select('id, season_id, player_name, picked_up, orig_salary')
      .eq('id', droppedPlayerId)
      .maybeSingle()

    if (droppedPlayerError) {
      console.error('bid submit dropped_player lookup failed', droppedPlayerError)
      return res.status(500).json({ error: 'Bid submission failed' })
    }
    if (!droppedPlayer || droppedPlayer.season_id !== seasonId) {
      return res.status(404).json({ error: 'Waiver pool player not found' })
    }
    if (droppedPlayer.picked_up) {
      return res.status(400).json({ error: 'That player has already been claimed' })
    }

    origSalary = droppedPlayer.orig_salary
  } else {
    const { data: existingRosterEntry, error: rosterCheckError } = await supabaseAdmin
      .from('rosters')
      .select('id')
      .eq('season_id', seasonId)
      .eq('player_name', playerName)
      .maybeSingle()

    if (rosterCheckError) {
      console.error('bid submit roster check failed', rosterCheckError)
      return res.status(500).json({ error: 'Bid submission failed' })
    }
    if (existingRosterEntry) {
      return res.status(400).json({ error: 'That player is already rostered' })
    }
  }

  const { data: existingBid, error: existingBidError } = await supabaseAdmin
    .from('bids')
    .select('id')
    .eq('season_id', seasonId)
    .eq('manager_id', managerId)
    .eq('player_name', playerName)
    .eq('status', 'open')
    .maybeSingle()

  if (existingBidError) {
    console.error('bid submit duplicate check failed', existingBidError)
    return res.status(500).json({ error: 'Bid submission failed' })
  }
  if (existingBid) {
    return res.status(400).json({ error: 'You already have an open bid on that player — cancel it first' })
  }

  const { data: cap, error: capError } = await supabaseAdmin
    .from('caps')
    .select('amount')
    .eq('season_id', seasonId)
    .eq('manager_id', managerId)
    .maybeSingle()

  if (capError) {
    console.error('bid submit cap lookup failed', capError)
    return res.status(500).json({ error: 'Bid submission failed' })
  }

  const { data: openBids, error: openBidsError } = await supabaseAdmin
    .from('bids')
    .select('amount')
    .eq('season_id', seasonId)
    .eq('manager_id', managerId)
    .eq('status', 'open')

  if (openBidsError) {
    console.error('bid submit open bids lookup failed', openBidsError)
    return res.status(500).json({ error: 'Bid submission failed' })
  }

  const committedAmount = (openBids ?? []).reduce((sum, bid) => sum + Number(bid.amount), 0)
  const availableCap = (cap?.amount ?? 0) - committedAmount

  if (amount > availableCap) {
    return res.status(400).json({
      error: `Bid exceeds available cap space ($${availableCap} left after your other open bids)`,
    })
  }

  const { data: bid, error: insertError } = await supabaseAdmin
    .from('bids')
    .insert({
      season_id: seasonId,
      manager_id: managerId,
      player_name: playerName,
      position: position ?? null,
      amount,
      orig_salary: origSalary,
      dropped_player_id: droppedPlayerId ?? null,
      status: 'open',
    })
    .select()
    .single()

  if (insertError) {
    console.error('bid submit insert failed', insertError)
    return res.status(500).json({ error: 'Bid submission failed' })
  }

  return res.status(201).json({ bid })
}

// Managers can cancel their own bids any time before resolution — once a
// bid is 'won'/'lost'/'cancelled' it's no longer eligible.
async function cancelBid(req, res, session) {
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
