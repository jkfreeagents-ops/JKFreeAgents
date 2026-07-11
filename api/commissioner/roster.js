import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'

export default async function handler(req, res) {
  const session = requireRole(req, res, 'commissioner')
  if (!session) return

  if (req.method === 'POST') return addRoster(req, res)
  if (req.method === 'PATCH') return editRoster(req, res)
  if (req.method === 'DELETE') return deleteRoster(req, res)

  res.setHeader('Allow', 'POST, PATCH, DELETE')
  return res.status(405).json({ error: 'Method not allowed' })
}

async function addRoster(req, res) {
  const { seasonId, managerId, playerName, position, salary } = req.body ?? {}

  if (!seasonId || !managerId || !playerName || salary == null) {
    return res.status(400).json({ error: 'seasonId, managerId, playerName, and salary are required' })
  }
  if (typeof salary !== 'number' || salary < 0) {
    return res.status(400).json({ error: 'salary must be a non-negative number' })
  }

  const { data, error } = await supabaseAdmin
    .from('rosters')
    .insert({
      season_id: seasonId,
      manager_id: managerId,
      player_name: playerName,
      position: position ?? null,
      salary,
    })
    .select()
    .single()

  if (error) {
    console.error('addRoster failed', error)
    return res.status(500).json({ error: 'Failed to add roster entry' })
  }

  await supabaseAdmin.from('history').insert({
    season_id: seasonId,
    manager_id: managerId,
    type: 'commissioner_add_roster',
    description: `Commissioner added ${playerName} ($${salary}) to roster`,
  })

  return res.status(201).json({ roster: data })
}

async function editRoster(req, res) {
  const { id, playerName, position, salary, keptCount, managerId } = req.body ?? {}

  if (!id) {
    return res.status(400).json({ error: 'id is required' })
  }

  const updates = {}
  if (playerName !== undefined) updates.player_name = playerName
  if (position !== undefined) updates.position = position
  if (salary !== undefined) {
    if (typeof salary !== 'number' || salary < 0) {
      return res.status(400).json({ error: 'salary must be a non-negative number' })
    }
    updates.salary = salary
  }
  if (keptCount !== undefined) updates.kept_count = keptCount
  if (managerId !== undefined) updates.manager_id = managerId

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No fields to update' })
  }

  const { data, error } = await supabaseAdmin.from('rosters').update(updates).eq('id', id).select().maybeSingle()

  if (error) {
    console.error('editRoster failed', error)
    return res.status(500).json({ error: 'Failed to update roster entry' })
  }
  if (!data) {
    return res.status(404).json({ error: 'Roster entry not found' })
  }

  await supabaseAdmin.from('history').insert({
    season_id: data.season_id,
    manager_id: data.manager_id,
    type: 'commissioner_edit_roster',
    description: `Commissioner edited ${data.player_name}`,
  })

  return res.status(200).json({ roster: data })
}

async function deleteRoster(req, res) {
  const { id } = req.body ?? {}

  if (!id) {
    return res.status(400).json({ error: 'id is required' })
  }

  const { data, error } = await supabaseAdmin.from('rosters').delete().eq('id', id).select().maybeSingle()

  if (error) {
    console.error('deleteRoster failed', error)
    return res.status(500).json({ error: 'Failed to delete roster entry' })
  }
  if (!data) {
    return res.status(404).json({ error: 'Roster entry not found' })
  }

  await supabaseAdmin.from('history').insert({
    season_id: data.season_id,
    manager_id: data.manager_id,
    type: 'commissioner_delete_roster',
    description: `Commissioner removed ${data.player_name} from roster`,
  })

  return res.status(200).json({ ok: true })
}
