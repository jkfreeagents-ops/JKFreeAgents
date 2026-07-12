import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { authFetch } from '../../lib/api'

const MAX_KEEPERS_PER_TEAM = 3
const MAX_TIMES_KEPT = 3

function computeKeeperSalary(oldSalary) {
  return Math.ceil(oldSalary * 1.2)
}

function KeeperRollover({ seasonId, managers, token }) {
  const [rosters, setRosters] = useState([])
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null)

  const [newSeasonName, setNewSeasonName] = useState('')
  const [newSeasonCap, setNewSeasonCap] = useState('')
  const [selectedKeepers, setSelectedKeepers] = useState(new Set())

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

  function keeperCountFor(managerId) {
    return rosters.filter((r) => r.manager_id === managerId && selectedKeepers.has(r.id)).length
  }

  function toggleKeeper(roster) {
    setSelectedKeepers((prev) => {
      const next = new Set(prev)
      if (next.has(roster.id)) {
        next.delete(roster.id)
        return next
      }
      if (keeperCountFor(roster.manager_id) >= MAX_KEEPERS_PER_TEAM) return prev
      next.add(roster.id)
      return next
    })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setActionError('')

    const cap = Number(newSeasonCap)
    if (!newSeasonName.trim()) {
      setActionError('New season name is required')
      return
    }
    if (!cap || cap <= 0) {
      setActionError('New season cap must be a positive number')
      return
    }
    if (
      !window.confirm(
        `Roll over to "${newSeasonName}" with ${selectedKeepers.size} keeper(s)? This deactivates the current season and cannot be undone from here.`,
      )
    ) {
      return
    }

    setSubmitting(true)
    try {
      const body = await authFetch('/api/commissioner/keeper-rollover', token, {
        method: 'POST',
        body: JSON.stringify({
          previousSeasonId: seasonId,
          newSeasonName: newSeasonName.trim(),
          newSeasonCap: cap,
          keeperRosterIds: [...selectedKeepers],
        }),
      })
      setResult(body)
    } catch (err) {
      setActionError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (result) {
    return (
      <section>
        <h2>Keeper Rollover</h2>
        <p>
          Rolled over: {result.keptPlayers.length} keeper(s) retained, {result.returnedPlayers.length} player(s) sent
          to the new season's draft pool.
        </p>
        <p>Reload the page to switch to the new season.</p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload Now
        </button>
      </section>
    )
  }

  return (
    <section>
      <h2>Keeper Rollover</h2>
      {loadError && <p role="alert">{loadError}</p>}
      {actionError && <p role="alert">{actionError}</p>}

      <form onSubmit={handleSubmit}>
        <div>
          <input
            placeholder="New season name"
            value={newSeasonName}
            onChange={(e) => setNewSeasonName(e.target.value)}
            required
          />
          <input
            type="number"
            min="1"
            placeholder="New season cap"
            value={newSeasonCap}
            onChange={(e) => setNewSeasonCap(e.target.value)}
            required
          />
        </div>

        {managers.map((manager) => {
          const managerRosters = rosters.filter((r) => r.manager_id === manager.id)
          const count = keeperCountFor(manager.id)

          return (
            <div key={manager.id}>
              <h3>
                {manager.name} ({count}/{MAX_KEEPERS_PER_TEAM} keepers selected)
              </h3>
              {managerRosters.length === 0 ? (
                <p>No players rostered.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Keep?</th>
                      <th>Player</th>
                      <th>Position</th>
                      <th>Current Salary</th>
                      <th>Keeper Salary</th>
                      <th>Times Kept</th>
                    </tr>
                  </thead>
                  <tbody>
                    {managerRosters.map((r) => {
                      const maxedOut = r.kept_count >= MAX_TIMES_KEPT
                      const checked = selectedKeepers.has(r.id)
                      const disabled = maxedOut || (!checked && count >= MAX_KEEPERS_PER_TEAM)

                      return (
                        <tr key={r.id}>
                          <td>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => toggleKeeper(r)}
                            />
                          </td>
                          <td>{r.player_name}</td>
                          <td>{r.position}</td>
                          <td>${r.salary}</td>
                          <td>${computeKeeperSalary(r.salary)}</td>
                          <td>
                            {r.kept_count} / {MAX_TIMES_KEPT}
                            {maxedOut && ' (max reached)'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )
        })}

        <button type="submit" disabled={submitting}>
          {submitting ? 'Rolling over…' : 'Roll Over Season'}
        </button>
      </form>
    </section>
  )
}

export default KeeperRollover
