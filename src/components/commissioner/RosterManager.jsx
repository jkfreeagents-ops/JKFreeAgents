import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { commissionerFetch } from '../../lib/api'

function RosterManager({ seasonId, managers, token }) {
  const [rosters, setRosters] = useState([])
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [editValues, setEditValues] = useState({ playerName: '', position: '', salary: '' })
  const [tradeTarget, setTradeTarget] = useState({})
  const [newRoster, setNewRoster] = useState({
    managerId: managers[0]?.id ?? '',
    playerName: '',
    position: '',
    salary: '',
  })

  const loadRosters = useCallback(async () => {
    if (!seasonId) return
    const { data, error } = await supabase.from('rosters').select('*').eq('season_id', seasonId).order('player_name')

    if (error) {
      setLoadError('Could not load rosters')
      return
    }
    setRosters(data)
  }, [seasonId])

  useEffect(() => {
    loadRosters()
  }, [loadRosters])

  function managerName(managerId) {
    return managers.find((m) => m.id === managerId)?.name ?? 'Unknown'
  }

  async function handleAdd(event) {
    event.preventDefault()
    setActionError('')
    try {
      await commissionerFetch('/api/commissioner/roster', token, {
        method: 'POST',
        body: JSON.stringify({
          seasonId,
          managerId: newRoster.managerId,
          playerName: newRoster.playerName,
          position: newRoster.position || null,
          salary: Number(newRoster.salary),
        }),
      })
      setNewRoster({ managerId: managers[0]?.id ?? '', playerName: '', position: '', salary: '' })
      await loadRosters()
    } catch (err) {
      setActionError(err.message)
    }
  }

  function startEdit(roster) {
    setEditingId(roster.id)
    setEditValues({
      playerName: roster.player_name,
      position: roster.position ?? '',
      salary: String(roster.salary),
    })
  }

  async function handleSaveEdit(rosterId) {
    setActionError('')
    try {
      await commissionerFetch('/api/commissioner/roster', token, {
        method: 'PATCH',
        body: JSON.stringify({
          id: rosterId,
          playerName: editValues.playerName,
          position: editValues.position || null,
          salary: Number(editValues.salary),
        }),
      })
      setEditingId(null)
      await loadRosters()
    } catch (err) {
      setActionError(err.message)
    }
  }

  async function handleDelete(rosterId) {
    if (!window.confirm('Remove this roster entry? This cannot be undone.')) return
    setActionError('')
    try {
      await commissionerFetch('/api/commissioner/roster', token, {
        method: 'DELETE',
        body: JSON.stringify({ id: rosterId }),
      })
      await loadRosters()
    } catch (err) {
      setActionError(err.message)
    }
  }

  async function handleTrade(rosterId) {
    const toManagerId = tradeTarget[rosterId]
    if (!toManagerId) return
    setActionError('')
    try {
      await commissionerFetch('/api/commissioner/trade', token, {
        method: 'POST',
        body: JSON.stringify({ rosterId, toManagerId }),
      })
      await loadRosters()
    } catch (err) {
      setActionError(err.message)
    }
  }

  async function handleDrop(rosterId) {
    if (!window.confirm('Drop this player to the waiver pool?')) return
    setActionError('')
    try {
      await commissionerFetch('/api/commissioner/drop', token, {
        method: 'POST',
        body: JSON.stringify({ rosterId }),
      })
      await loadRosters()
    } catch (err) {
      setActionError(err.message)
    }
  }

  return (
    <section>
      <h2>Rosters</h2>
      {loadError && <p role="alert">{loadError}</p>}
      {actionError && <p role="alert">{actionError}</p>}

      <form onSubmit={handleAdd}>
        <select value={newRoster.managerId} onChange={(e) => setNewRoster({ ...newRoster, managerId: e.target.value })}>
          {managers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <input
          placeholder="Player name"
          value={newRoster.playerName}
          onChange={(e) => setNewRoster({ ...newRoster, playerName: e.target.value })}
          required
        />
        <input
          placeholder="Position"
          value={newRoster.position}
          onChange={(e) => setNewRoster({ ...newRoster, position: e.target.value })}
        />
        <input
          type="number"
          placeholder="Salary"
          min="0"
          value={newRoster.salary}
          onChange={(e) => setNewRoster({ ...newRoster, salary: e.target.value })}
          required
        />
        <button type="submit">Add Player</button>
      </form>

      <table>
        <thead>
          <tr>
            <th>Player</th>
            <th>Position</th>
            <th>Manager</th>
            <th>Salary</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rosters.map((roster) => (
            <tr key={roster.id}>
              {editingId === roster.id ? (
                <>
                  <td>
                    <input
                      value={editValues.playerName}
                      onChange={(e) => setEditValues({ ...editValues, playerName: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      value={editValues.position}
                      onChange={(e) => setEditValues({ ...editValues, position: e.target.value })}
                    />
                  </td>
                  <td>{managerName(roster.manager_id)}</td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      value={editValues.salary}
                      onChange={(e) => setEditValues({ ...editValues, salary: e.target.value })}
                    />
                  </td>
                  <td>
                    <button type="button" onClick={() => handleSaveEdit(roster.id)}>
                      Save
                    </button>
                    <button type="button" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </td>
                </>
              ) : (
                <>
                  <td>{roster.player_name}</td>
                  <td>{roster.position}</td>
                  <td>{managerName(roster.manager_id)}</td>
                  <td>${roster.salary}</td>
                  <td>
                    <button type="button" onClick={() => startEdit(roster)}>
                      Edit
                    </button>
                    <select
                      value={tradeTarget[roster.id] ?? ''}
                      onChange={(e) => setTradeTarget({ ...tradeTarget, [roster.id]: e.target.value })}
                    >
                      <option value="">Trade to…</option>
                      {managers
                        .filter((m) => m.id !== roster.manager_id)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                    </select>
                    <button type="button" onClick={() => handleTrade(roster.id)} disabled={!tradeTarget[roster.id]}>
                      Trade
                    </button>
                    <button type="button" onClick={() => handleDrop(roster.id)}>
                      Drop
                    </button>
                    <button type="button" onClick={() => handleDelete(roster.id)}>
                      Delete
                    </button>
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export default RosterManager
