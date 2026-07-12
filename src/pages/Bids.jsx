import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { authFetch } from '../lib/api'
import { useAuth } from '../context/AuthContext.jsx'

function BidsContent() {
  const { manager, token } = useAuth()
  const [season, setSeason] = useState(null)
  const [waiverPool, setWaiverPool] = useState([])
  const [myBids, setMyBids] = useState([])
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [mode, setMode] = useState('pool') // 'pool' | 'freeAgent'
  const [droppedPlayerId, setDroppedPlayerId] = useState('')
  const [freeAgentName, setFreeAgentName] = useState('')
  const [freeAgentPosition, setFreeAgentPosition] = useState('')
  const [amount, setAmount] = useState('')

  const loadMyBids = useCallback(
    async (seasonId) => {
      if (!seasonId) return
      try {
        const { bids } = await authFetch(`/api/bids/mine?seasonId=${encodeURIComponent(seasonId)}`, token)
        setMyBids(bids)
      } catch (err) {
        setLoadError(err.message)
      }
    },
    [token],
  )

  useEffect(() => {
    let cancelled = false

    async function load() {
      const { data: seasonData, error: seasonError } = await supabase
        .from('seasons')
        .select('*')
        .eq('active', true)
        .maybeSingle()

      if (cancelled) return

      if (seasonError || !seasonData) {
        setLoadError('No active season found')
        return
      }

      setSeason(seasonData)

      const { data: poolData, error: poolError } = await supabase
        .from('dropped_players')
        .select('*')
        .eq('season_id', seasonData.id)
        .eq('picked_up', false)
        .order('player_name')

      if (cancelled) return

      if (poolError) {
        setLoadError('Could not load waiver pool')
        return
      }

      setWaiverPool(poolData)
      await loadMyBids(seasonData.id)
    }

    load()

    return () => {
      cancelled = true
    }
  }, [loadMyBids])

  async function handleSubmit(event) {
    event.preventDefault()
    setActionError('')

    const parsedAmount = Number(amount)
    if (!parsedAmount || parsedAmount <= 0) {
      setActionError('Amount must be a positive number')
      return
    }

    let playerName
    let position
    let selectedDroppedPlayerId

    if (mode === 'pool') {
      const pick = waiverPool.find((p) => p.id === droppedPlayerId)
      if (!pick) {
        setActionError('Choose a player from the waiver pool')
        return
      }
      playerName = pick.player_name
      position = pick.position
      selectedDroppedPlayerId = pick.id
    } else {
      if (!freeAgentName.trim()) {
        setActionError('Enter a player name')
        return
      }
      playerName = freeAgentName.trim()
      position = freeAgentPosition.trim() || null
      selectedDroppedPlayerId = undefined
    }

    setSubmitting(true)
    try {
      await authFetch('/api/bids/submit', token, {
        method: 'POST',
        body: JSON.stringify({
          seasonId: season.id,
          playerName,
          position,
          amount: parsedAmount,
          droppedPlayerId: selectedDroppedPlayerId,
        }),
      })
      setDroppedPlayerId('')
      setFreeAgentName('')
      setFreeAgentPosition('')
      setAmount('')
      await loadMyBids(season.id)
    } catch (err) {
      setActionError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancel(bidId) {
    setActionError('')
    try {
      await authFetch('/api/bids/cancel', token, {
        method: 'POST',
        body: JSON.stringify({ bidId }),
      })
      await loadMyBids(season.id)
    } catch (err) {
      setActionError(err.message)
    }
  }

  const openBids = myBids.filter((b) => b.status === 'open')
  const resolvedBids = myBids.filter((b) => b.status !== 'open')

  return (
    <section>
      <h1>Submit a Bid</h1>
      <p>Logged in as {manager.name}. Bids are sealed — you can only see your own.</p>

      {loadError && <p role="alert">{loadError}</p>}
      {actionError && <p role="alert">{actionError}</p>}

      {season && (
        <>
          <form onSubmit={handleSubmit}>
            <div>
              <label>
                <input
                  type="radio"
                  name="mode"
                  checked={mode === 'pool'}
                  onChange={() => setMode('pool')}
                />
                Waiver pool player
              </label>
              <label>
                <input
                  type="radio"
                  name="mode"
                  checked={mode === 'freeAgent'}
                  onChange={() => setMode('freeAgent')}
                />
                Free agent
              </label>
            </div>

            {mode === 'pool' ? (
              <div>
                <select value={droppedPlayerId} onChange={(e) => setDroppedPlayerId(e.target.value)}>
                  <option value="">Select a player…</option>
                  {waiverPool.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.player_name} {p.position ? `(${p.position})` : ''} — orig salary ${p.orig_salary}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <input
                  placeholder="Player name"
                  value={freeAgentName}
                  onChange={(e) => setFreeAgentName(e.target.value)}
                />
                <input
                  placeholder="Position"
                  value={freeAgentPosition}
                  onChange={(e) => setFreeAgentPosition(e.target.value)}
                />
              </div>
            )}

            <div>
              <input
                type="number"
                min="1"
                placeholder="Bid amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>

            <button type="submit" disabled={submitting}>
              {submitting ? 'Submitting…' : 'Submit Bid'}
            </button>
          </form>

          <h2>My Open Bids</h2>
          {openBids.length === 0 ? (
            <p>No open bids.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Amount</th>
                  <th>Submitted</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {openBids.map((bid) => (
                  <tr key={bid.id}>
                    <td>{bid.player_name}</td>
                    <td>${bid.amount}</td>
                    <td>{new Date(bid.submitted_at).toLocaleString()}</td>
                    <td>
                      <button type="button" onClick={() => handleCancel(bid.id)}>
                        Cancel
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h2>My Past Bids</h2>
          {resolvedBids.length === 0 ? (
            <p>No past bids yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {resolvedBids.map((bid) => (
                  <tr key={bid.id}>
                    <td>{bid.player_name}</td>
                    <td>${bid.amount}</td>
                    <td>{bid.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  )
}

function Bids() {
  const { manager } = useAuth()

  if (!manager) {
    return (
      <section>
        <h1>Submit a Bid</h1>
        <p>
          You need to be logged in as a manager. <Link to="/login">Log in</Link>
        </p>
      </section>
    )
  }

  return <BidsContent />
}

export default Bids
