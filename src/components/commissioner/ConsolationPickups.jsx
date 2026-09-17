import { useCallback, useEffect, useState } from 'react'
import { authFetch } from '../../lib/api'

const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF']

function ConsolationPickups({ seasonId, token }) {
  const [eligible, setEligible] = useState([])
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [busyManagerId, setBusyManagerId] = useState(null)
  const [entries, setEntries] = useState({})

  const loadEligible = useCallback(async () => {
    if (!seasonId) return
    try {
      const { eligible: data } = await authFetch(
        `/api/commissioner/post-resolution?seasonId=${encodeURIComponent(seasonId)}&type=consolation`,
        token,
      )
      setEligible(data)
    } catch (err) {
      setLoadError(err.message)
    }
  }, [seasonId, token])

  useEffect(() => {
    loadEligible()
  }, [loadEligible])

  function entryFor(managerId) {
    return entries[managerId] ?? { playerName: '', position: 'RB' }
  }

  function updateEntry(managerId, patch) {
    setEntries((prev) => ({ ...prev, [managerId]: { ...entryFor(managerId), ...patch } }))
  }

  async function handleAward(managerId) {
    const entry = entryFor(managerId)
    if (!entry.playerName.trim()) {
      setActionError('Enter a player name before awarding')
      return
    }

    setActionError('')
    setBusyManagerId(managerId)
    try {
      await authFetch('/api/commissioner/post-resolution', token, {
        method: 'POST',
        body: JSON.stringify({
          action: 'consolation-award',
          seasonId,
          managerId,
          playerName: entry.playerName.trim(),
          position: entry.position,
        }),
      })
      setEntries((prev) => {
        const next = { ...prev }
        delete next[managerId]
        return next
      })
      await loadEligible()
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusyManagerId(null)
    }
  }

  async function handleWaive(managerId) {
    if (!window.confirm('Record this manager as waiving their $2 consolation pickup?')) return

    setActionError('')
    setBusyManagerId(managerId)
    try {
      await authFetch('/api/commissioner/post-resolution', token, {
        method: 'POST',
        body: JSON.stringify({ action: 'consolation-waive', seasonId, managerId }),
      })
      await loadEligible()
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusyManagerId(null)
    }
  }

  return (
    <section>
      <h2>$2 Consolation Pickups</h2>
      <p>Managers who lost a bid in the most recent resolution and haven't yet claimed or waived their pickup.</p>

      {loadError && <p role="alert">{loadError}</p>}
      {actionError && <p role="alert">{actionError}</p>}

      {eligible.length === 0 ? (
        <p>No pending consolation pickups.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Manager</th>
              <th>Lost</th>
              <th>Player</th>
              <th>Position</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {eligible.map((e) => {
              const entry = entryFor(e.managerId)
              const busy = busyManagerId === e.managerId
              return (
                <tr key={e.managerId}>
                  <td>{e.managerName}</td>
                  <td>{e.lostPlayers.join(', ')}</td>
                  <td>
                    <input
                      placeholder="Player name"
                      value={entry.playerName}
                      onChange={(ev) => updateEntry(e.managerId, { playerName: ev.target.value })}
                    />
                  </td>
                  <td>
                    <select value={entry.position} onChange={(ev) => updateEntry(e.managerId, { position: ev.target.value })}>
                      {POSITIONS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <button type="button" onClick={() => handleAward(e.managerId)} disabled={busy}>
                      Award $2 pickup
                    </button>
                    <button type="button" onClick={() => handleWaive(e.managerId)} disabled={busy}>
                      Waive consolation
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}

export default ConsolationPickups
