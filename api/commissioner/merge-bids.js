import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'
import { groupOpenBidsByPlayer } from '../_lib/bidResolution.js'

// Fixes typo'd free-agent bids ("Alvin Kamara" vs "Alvin Camara") that the
// resolver would otherwise treat as two separate auctions. GET lists
// current open bid groups for the dropdowns; POST reassigns every open bid
// under duplicateName to canonicalName. Only ever touches 'open' bids —
// won/lost/cancelled bids are historical record and are left alone.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'commissioner')
  if (!session) return

  if (req.method === 'GET') return listGroups(req, res)
  if (req.method === 'POST') return mergeBids(req, res)

  res.setHeader('Allow', 'GET, POST')
  return res.status(405).json({ error: 'Method not allowed' })
}

async function listGroups(req, res) {
  const { seasonId } = req.query ?? {}

  if (!seasonId || typeof seasonId !== 'string') {
    return res.status(400).json({ error: 'seasonId is required' })
  }

  const groups = await fetchGroupSummary(seasonId)
  if (groups.error) {
    return res.status(500).json({ error: groups.error })
  }

  return res.status(200).json({ groups: groups.data })
}

async function mergeBids(req, res) {
  const { seasonId, duplicateName, canonicalName } = req.body ?? {}

  if (!seasonId || !duplicateName || !canonicalName) {
    return res.status(400).json({ error: 'seasonId, duplicateName, and canonicalName are required' })
  }
  if (duplicateName === canonicalName) {
    return res.status(400).json({ error: 'duplicateName and canonicalName must be different' })
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('bids')
    .update({ player_name: canonicalName })
    .eq('season_id', seasonId)
    .eq('player_name', duplicateName)
    .eq('status', 'open')
    .select('id')

  if (updateError) {
    console.error('merge-bids update failed', updateError)
    return res.status(500).json({ error: 'Merge failed' })
  }
  if (!updated || updated.length === 0) {
    return res.status(404).json({ error: `No open bids found for "${duplicateName}"` })
  }

  await supabaseAdmin.from('history').insert({
    season_id: seasonId,
    manager_id: null,
    type: 'commissioner_merge_bids',
    description: `Commissioner merged bids for "${duplicateName}" into "${canonicalName}" (${updated.length} bid(s))`,
  })

  const groups = await fetchGroupSummary(seasonId)
  if (groups.error) {
    // The merge itself already succeeded and is recorded in history —
    // don't report failure for a secondary read.
    return res.status(200).json({ merged: updated.length, groups: [] })
  }

  return res.status(200).json({ merged: updated.length, groups: groups.data })
}

async function fetchGroupSummary(seasonId) {
  const { data: openBids, error } = await supabaseAdmin
    .from('bids')
    .select('player_name, amount, submitted_at')
    .eq('season_id', seasonId)
    .eq('status', 'open')

  if (error) {
    console.error('merge-bids group lookup failed', error)
    return { error: 'Could not load bid groups' }
  }

  const groups = groupOpenBidsByPlayer(openBids ?? [])
  const summary = [...groups.entries()]
    .map(([playerName, bids]) => ({ playerName, bidCount: bids.length }))
    .sort((a, b) => a.playerName.localeCompare(b.playerName))

  return { data: summary }
}
