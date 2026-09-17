import { useCallback, useEffect, useState } from 'react'
import { authFetch } from '../../lib/api'

function ReverseAward({ seasonId, token }) {
  const [candidates, setCandidates] = useState([])
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [bidId, setBidId] = useState('')
  const [reason, setReason] = useState('')
  const [reversing, setReversing] = useState(false)

  const loadCandidates = useCallback(async () => {
    if (!seasonId) return
    try {
      const { candidates: data } = await authFetch(
        `/api/commissioner/post-resolution?seasonId=${encodeURIComponent(seasonId)}&type=reverse-candidates`,
        token,
      )
      setCandidates(data)
    } catch (err) {
      setLoadError(err.message)
    }
  }, [seasonId, token])

  useEffect(() => {
    loadCandidates()
  }, [loadCandidates])

  async function handleReverse(event) {
    event.preventDefault()
    setActionError('')
    setSuccessMessage('')

    if (!bidId || !reason.trim()) {
      setActionError('Choose a player and enter a reason')
      return
    }

    const picked = candidates.find((c) => c.bidId === bidId)
    if (
      !window.confirm(
        `Reverse the award of ${picked?.playerName} to ${picked?.managerName} ($${picked?.amount})? This reopens all bids on this player for re-resolution and cannot be undone.`,
      )
    ) {
      return
    }

    setReversing(true)
    try {
      const body = await authFetch('/api/commissioner/post-resolution', token, {
        method: 'POST',
        body: JSON.stringify({ action: 'reverse-award', bidId, reason: reason.trim() }),
      })
      setSuccessMessage(`Reversed ${body.playerName} — ${body.reopenedBids} bid(s) reopened for re-resolution.`)
      setBidId('')
      setReason('')
      await loadCandidates()
    } catch (err) {
      setActionError(err.message)
    } finally {
      setReversing(false)
    }
  }

  return (
    <section>
      <h2>Reverse Award</h2>
      <p>Undoes a resolved win: removes the player, refunds the cap, and reopens all bids on that player.</p>

      {loadError && <p role="alert">{loadError}</p>}
      {actionError && <p role="alert">{actionError}</p>}
      {successMessage && <p role="status">{successMessage}</p>}

      {candidates.length === 0 ? (
        <p>No recently resolved players.</p>
      ) : (
        <form onSubmit={handleReverse}>
          <div>
            <select value={bidId} onChange={(e) => setBidId(e.target.value)}>
              <option value="">Select a resolved player…</option>
              {candidates.map((c) => (
                <option key={c.bidId} value={c.bidId}>
                  {c.playerName} — {c.managerName} (${c.amount})
                </option>
              ))}
            </select>
          </div>
          <div>
            <input
              placeholder="Reason for reversal"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              style={{ width: '20em' }}
            />
          </div>
          <button type="submit" disabled={reversing || !bidId}>
            {reversing ? 'Reversing…' : 'Reverse Award'}
          </button>
        </form>
      )}
    </section>
  )
}

export default ReverseAward
