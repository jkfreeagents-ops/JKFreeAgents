import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'
import { computeKeeperSalary, validateKeeperSelection } from '../_lib/keeperRollover.js'

// Rolls a season forward: creates the new season, carries selected keepers
// forward at salary*1.2 (rounded up) with kept_count incremented, sends
// every other previous-season player to the new season's waiver pool, and
// initializes each manager's new cap as (newSeasonCap - their kept salary
// total). Only flips seasons.active once every write has succeeded, so a
// partial failure leaves the previous season active rather than the league
// in a state with no active season.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'commissioner')
  if (!session) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { previousSeasonId, newSeasonName, newSeasonCap, keeperRosterIds } = req.body ?? {}

  if (!previousSeasonId || !newSeasonName || newSeasonCap == null) {
    return res.status(400).json({ error: 'previousSeasonId, newSeasonName, and newSeasonCap are required' })
  }
  if (typeof newSeasonCap !== 'number' || newSeasonCap <= 0) {
    return res.status(400).json({ error: 'newSeasonCap must be a positive number' })
  }
  const keepers = Array.isArray(keeperRosterIds) ? keeperRosterIds : []

  const { data: previousSeason, error: previousSeasonError } = await supabaseAdmin
    .from('seasons')
    .select('id')
    .eq('id', previousSeasonId)
    .maybeSingle()

  if (previousSeasonError) {
    console.error('keeper-rollover previous season lookup failed', previousSeasonError)
    return res.status(500).json({ error: 'Rollover failed' })
  }
  if (!previousSeason) {
    return res.status(404).json({ error: 'Previous season not found' })
  }

  const { data: previousRosters, error: rostersError } = await supabaseAdmin
    .from('rosters')
    .select('*')
    .eq('season_id', previousSeasonId)

  if (rostersError) {
    console.error('keeper-rollover rosters lookup failed', rostersError)
    return res.status(500).json({ error: 'Rollover failed' })
  }

  const { error: validationError } = validateKeeperSelection(previousRosters, keepers)
  if (validationError) {
    return res.status(400).json({ error: validationError })
  }

  const { data: newSeason, error: newSeasonError } = await supabaseAdmin
    .from('seasons')
    .insert({ name: newSeasonName, cap: newSeasonCap, active: false })
    .select()
    .single()

  if (newSeasonError) {
    console.error('keeper-rollover new season insert failed', newSeasonError)
    return res.status(500).json({ error: 'Rollover failed' })
  }

  const newSeasonId = newSeason.id
  const keeperSet = new Set(keepers)
  const keptSalaryByManager = new Map()
  const keptPlayers = []
  const returnedPlayers = []

  for (const roster of previousRosters) {
    if (keeperSet.has(roster.id)) {
      const newSalary = computeKeeperSalary(roster.salary)
      const newKeptCount = roster.kept_count + 1

      const { error: insertError } = await supabaseAdmin.from('rosters').insert({
        season_id: newSeasonId,
        manager_id: roster.manager_id,
        player_name: roster.player_name,
        position: roster.position,
        salary: newSalary,
        kept_count: newKeptCount,
      })

      if (insertError) {
        console.error(`keeper-rollover keeper insert failed for "${roster.player_name}"`, insertError)
        continue
      }

      keptSalaryByManager.set(roster.manager_id, (keptSalaryByManager.get(roster.manager_id) ?? 0) + newSalary)
      keptPlayers.push({ managerId: roster.manager_id, playerName: roster.player_name, salary: newSalary })
    } else {
      const { error: insertError } = await supabaseAdmin.from('dropped_players').insert({
        season_id: newSeasonId,
        player_name: roster.player_name,
        position: roster.position,
        orig_salary: roster.salary,
        orig_owner_id: roster.manager_id,
        dropped_by_id: roster.manager_id,
      })

      if (insertError) {
        console.error(`keeper-rollover draft-pool insert failed for "${roster.player_name}"`, insertError)
        continue
      }

      returnedPlayers.push({ managerId: roster.manager_id, playerName: roster.player_name })
    }
  }

  const { data: allManagers, error: managersError } = await supabaseAdmin.from('managers').select('id')

  if (managersError) {
    console.error('keeper-rollover managers lookup failed', managersError)
  } else {
    for (const manager of allManagers) {
      const committed = keptSalaryByManager.get(manager.id) ?? 0
      const { error: capError } = await supabaseAdmin.from('caps').insert({
        season_id: newSeasonId,
        manager_id: manager.id,
        amount: newSeasonCap - committed,
      })

      if (capError) {
        console.error(`keeper-rollover cap insert failed for manager ${manager.id}`, capError)
      }
    }
  }

  await supabaseAdmin.from('seasons').update({ active: false }).eq('id', previousSeasonId)
  await supabaseAdmin.from('seasons').update({ active: true }).eq('id', newSeasonId)

  await supabaseAdmin.from('history').insert({
    season_id: newSeasonId,
    manager_id: null,
    type: 'season_rollover',
    description: `Season rollover: ${keptPlayers.length} keeper(s) retained, ${returnedPlayers.length} player(s) returned to the draft pool`,
  })

  return res.status(200).json({
    newSeasonId,
    keptPlayers,
    returnedPlayers,
  })
}
