import { useCallback, useEffect, useState } from 'react'
import { authFetch } from '../../lib/api'
import ResolveAuction from './ResolveAuction.jsx'

// Sits above the tabs so the commissioner's weekly routine — check for
// name typos, review what's open, resolve, process consolations, log
// Yahoo drops — is visible and actionable without scrolling or hunting
// through tabs first.
function WeeklyChecklist({ seasonId, managers, token, onNavigate }) {
  const [bidGroups, setBidGroups] = useState([])
  const [consolationEligible, setConsolationEligible] = useState([])
  const [loadError, setLoadError] = useState('')

  const loadCounts = useCallback(async () => {
    if (!seasonId) return
    try {
      const [bidsBody, consolationBody] = await Promise.all([
        authFetch(`/api/commissioner/merge-bids?seasonId=${encodeURIComponent(seasonId)}`, token),
        authFetch(
          `/api/commissioner/post-resolution?seasonId=${encodeURIComponent(seasonId)}&type=consolation`,
          token,
        ),
      ])
      setBidGroups(bidsBody.groups)
      setConsolationEligible(consolationBody.eligible)
    } catch (err) {
      setLoadError(err.message)
    }
  }, [seasonId, token])

  useEffect(() => {
    loadCounts()
  }, [loadCounts])

  const totalOpenBids = bidGroups.reduce((sum, g) => sum + g.bidCount, 0)

  return (
    <section style={{ position: 'sticky', top: 0, zIndex: 10, background: '#f5f5f0', border: '2px solid #888', padding: '12px 16px', marginBottom: 20 }}>
      <h2 style={{ marginTop: 0 }}>Weekly Checklist</h2>
      {loadError && <p role="alert">{loadError}</p>}

      <ol>
        <li>
          Check for misspelled player names — <strong>{bidGroups.length} open bid group{bidGroups.length === 1 ? '' : 's'}</strong>{' '}
          <button type="button" onClick={() => onNavigate('auction')}>
            Go to Merge tool
          </button>
        </li>
        <li>
          Review open bids —{' '}
          <strong>
            {totalOpenBids} open bid{totalOpenBids === 1 ? '' : 's'} across {bidGroups.length} player
            {bidGroups.length === 1 ? '' : 's'} up for auction this week
          </strong>
        </li>
        <li>
          Resolve auction
          <ResolveAuction seasonId={seasonId} managers={managers} token={token} onResolved={loadCounts} />
        </li>
        <li>
          Process $2 consolation pickups —{' '}
          <strong>{consolationEligible.length} unprocessed</strong>{' '}
          <button type="button" onClick={() => onNavigate('auction')}>
            Go to Consolation tool
          </button>
        </li>
        <li>
          Enter weekly drops from Yahoo{' '}
          <button type="button" onClick={() => onNavigate('auction')}>
            Go to waiver pool entry
          </button>
        </li>
      </ol>
    </section>
  )
}

export default WeeklyChecklist
