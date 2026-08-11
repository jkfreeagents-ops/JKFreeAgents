import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { authFetch } from '../../lib/api'

function RosterManager({ seasonId, managers, token }) {
  const [rosters, setRosters] = useState([])
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [editValues, setEditValues] = useState({ playerName: '', position: '', salary: '' })
  const [tradeState, setTradeState] = useState({})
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

  function tradeStateFor(rosterId) {
    return tradeState[rosterId] ?? { toManagerId: '', cashAmount: '0', cashDirection: 'b_pays_a', force: false }
  }

  function updateTradeState(rosterId, patch) {
    setTradeState((prev) => ({ ...prev, [rosterId]: { ...tradeStateFor(rosterId), ...patch } }))
  }

  async function handleAdd(event) {
    event.preventDefault()
    setActionError('')
    try {
      await authFetch('/api/commissioner/roster', token, {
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
      await authFetch('/api/commissioner/roster', token, {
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
      await authFetch('/api/commissioner/roster', token, {
        method: 'DELETE',
        body: JSON.stringify({ id: rosterId }),
      })
      await loadRosters()
    } catch (err) {
      setActionError(err.message)
    }
  }

  async function handleTrade(rosterId) {
    const state = tradeStateFor(rosterId)
    if (!state.toManagerId) return

    const cash = Number(state.cashAmount) || 0
    if (cash > 0 && state.force) {
      const confirmed = window.confirm(
        `Force this trade through with $${cash} cash, bypassing cap validation? This will be flagged in the history log.`,
      )
      if (!confirmed) return
    }

    setActionError('')
    try {
      await authFetch('/api/commissioner/actions', token, {
        method: 'POST',
        body: JSON.stringify({
          action: 'trade',
          rosterId,
          toManagerId: state.toManagerId,
          cashAmount: cash,
          cashDirection: state.cashDirection,
          force: state.force,
        }),
      })
      setTradeState((prev) => {
        const next = { ...prev }
        delete next[rosterId]
        return next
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
      await authFetch('/api/commissioner/actions', token, {
        method: 'POST',
        body: JSON.stringify({ action: 'drop', rosterId }),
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

                    <div>
                      <select
                        value={tradeStateFor(roster.id).toManagerId}
                        onChange={(e) => updateTradeState(roster.id, { toManagerId: e.target.value })}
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
                      <input
                        type="number"
                        min="0"
                        placeholder="Cash included"
                        style={{ width: '7em' }}
                        value={tradeStateFor(roster.id).cashAmount}
                        onChange={(e) => updateTradeState(roster.id, { cashAmount: e.target.value })}
                      />
                      <select
                        value={tradeStateFor(roster.id).cashDirection}
                        onChange={(e) => updateTradeState(roster.id, { cashDirection: e.target.value })}
                      >
                        <option value="a_pays_b">Team A pays Team B</option>
                        <option value="b_pays_a">Team B pays Team A</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleTrade(roster.id)}
                        disabled={!tradeStateFor(roster.id).toManagerId}
                      >
                        Trade
                      </button>

                      <div>
                        <label style={{ fontSize: '0.85em', color: '#888' }}>
                          <input
                            type="checkbox"
                            checked={tradeStateFor(roster.id).force}
                            onChange={(e) => updateTradeState(roster.id, { force: e.target.checked })}
                          />{' '}
                          Force trade (override cap check)
                          <br />
                          Override cap validation — only use if league has approved this trade out of band.
                        </label>
                      </div>
                    </div>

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
