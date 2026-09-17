import { useState } from 'react'
import { authFetch } from '../../lib/api'

function ResolveAuction({ seasonId, managers, token, onResolved }) {
  const [resolving, setResolving] = useState(false)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState(null)

  function managerName(managerId) {
    return managers.find((m) => m.id === managerId)?.name ?? 'Unknown'
  }

  async function handleResolve() {
    if (!window.confirm('Resolve all open bids now? This awards players, charges caps, and emails every manager.')) {
      return
    }

    setError('')
    setResolving(true)
    try {
      const body = await authFetch('/api/commissioner/resolve', token, {
        method: 'POST',
        body: JSON.stringify({ seasonId }),
      })
      setSummary(body)
      onResolved?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setResolving(false)
    }
  }

  return (
    <section>
      <h2>Resolve Auction</h2>
      {error && <p role="alert">{error}</p>}

      <button type="button" onClick={handleResolve} disabled={resolving}>
        {resolving ? 'Resolving…' : 'Resolve Auction Now'}
      </button>

      {summary && (
        <div>
          <p>{summary.message ?? `Resolved ${summary.resolved} player(s).`}</p>

          {summary.results?.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Winner</th>
                  <th>Amount</th>
                  <th>Other bids</th>
                  <th>Refund</th>
                </tr>
              </thead>
              <tbody>
                {summary.results.map((r) => (
                  <tr key={r.playerName}>
                    <td>{r.playerName}</td>
                    <td>{managerName(r.winner.managerId)}</td>
                    <td>${r.winner.amount}</td>
                    <td>{r.losers.length}</td>
                    <td>{r.refund ? `$${r.refund.amount} to ${managerName(r.refund.managerId)}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {summary.emails?.length > 0 && (
            <p>
              Emails: {summary.emails.filter((e) => e.success).length} sent,{' '}
              {summary.emails.filter((e) => !e.success).length} failed
            </p>
          )}
        </div>
      )}
    </section>
  )
}

export default ResolveAuction
