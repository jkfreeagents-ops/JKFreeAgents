import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

function CapBar({ remaining, total }) {
  const pct = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0
  let color = '#2e7d32' // green
  if (pct < 10) color = '#c62828' // red
  else if (pct < 25) color = '#f9a825' // yellow

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div
        style={{
          flex: 1,
          height: 10,
          background: 'rgba(128,128,128,0.25)',
          borderRadius: 5,
          overflow: 'hidden',
        }}
      >
        <div style={{ width: `${pct}%`, height: '100%', background: color }} />
      </div>
      <span>
        ${remaining} / ${total}
      </span>
    </div>
  )
}

function PublicLeague() {
  const [season, setSeason] = useState(null)
  const [managers, setManagers] = useState([])
  const [rosters, setRosters] = useState([])
  const [caps, setCaps] = useState([])
  const [waiverPool, setWaiverPool] = useState([])
  const [history, setHistory] = useState([])
  const [activeAuctionCount, setActiveAuctionCount] = useState(0)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function load() {
      const { data: seasonData, error: seasonError } = await supabase
        .from('seasons')
        .select('*')
        .eq('active', true)
        .maybeSingle()

      if (cancelled) return

      if (seasonError) {
        setLoadError('Could not load league data')
        return
      }
      if (!seasonData) {
        setLoadError('No active season yet')
        return
      }

      setSeason(seasonData)

      const [managersRes, rostersRes, capsRes, waiverRes, historyRes, activeRes] = await Promise.all([
        supabase.from('public_managers').select('id, name, color').order('name'),
        supabase.from('rosters').select('*').eq('season_id', seasonData.id),
        supabase.from('caps').select('*').eq('season_id', seasonData.id),
        supabase
          .from('dropped_players')
          .select('*')
          .eq('season_id', seasonData.id)
          .eq('picked_up', false)
          .order('dropped_at', { ascending: false }),
        supabase
          .from('history')
          .select('*')
          .eq('season_id', seasonData.id)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase.from('public_active_bid_counts').select('active_count').eq('season_id', seasonData.id).maybeSingle(),
      ])

      if (cancelled) return

      if (managersRes.error || rostersRes.error || capsRes.error || waiverRes.error || historyRes.error) {
        setLoadError('Could not load league data')
        return
      }

      setManagers(managersRes.data)
      setRosters(rostersRes.data)
      setCaps(capsRes.data)
      setWaiverPool(waiverRes.data)
      setHistory(historyRes.data)
      setActiveAuctionCount(activeRes.data?.active_count ?? 0)
    }

    load()

    return () => {
      cancelled = true
    }
  }, [])

  function managerName(managerId) {
    return managers.find((m) => m.id === managerId)?.name ?? 'Unknown'
  }

  function capFor(managerId) {
    return caps.find((c) => c.manager_id === managerId)
  }

  if (loadError) {
    return (
      <section>
        <h1>League</h1>
        <p role="alert">{loadError}</p>
      </section>
    )
  }

  if (!season) {
    return (
      <section>
        <h1>League</h1>
        <p>Loading…</p>
      </section>
    )
  }

  return (
    <section>
      <h1>League — {season.name}</h1>
      <p>
        {activeAuctionCount} player{activeAuctionCount === 1 ? '' : 's'} under active auction
      </p>

      <h2>Rosters &amp; Cap Space</h2>
      {managers.map((manager) => {
        const cap = capFor(manager.id)
        const managerRosters = rosters.filter((r) => r.manager_id === manager.id)

        return (
          <div key={manager.id} style={{ marginBottom: 24 }}>
            <h3>
              {manager.color && (
                <span
                  style={{
                    display: 'inline-block',
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    background: manager.color,
                    marginRight: 8,
                  }}
                />
              )}
              {manager.name}
            </h3>
            {cap && <CapBar remaining={cap.amount} total={season.cap} />}

            {managerRosters.length === 0 ? (
              <p>No players rostered.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>Position</th>
                    <th>Salary</th>
                    <th>Times Kept</th>
                  </tr>
                </thead>
                <tbody>
                  {managerRosters.map((r) => (
                    <tr key={r.id}>
                      <td>{r.player_name}</td>
                      <td>{r.position}</td>
                      <td>${r.salary}</td>
                      <td>{r.kept_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )
      })}

      <h2>Waiver Pool</h2>
      {waiverPool.length === 0 ? (
        <p>No players currently available.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Position</th>
              <th>Original Salary</th>
              <th>Dropped By</th>
              <th>Dropped At</th>
            </tr>
          </thead>
          <tbody>
            {waiverPool.map((p) => (
              <tr key={p.id}>
                <td>{p.player_name}</td>
                <td>{p.position}</td>
                <td>${p.orig_salary}</td>
                <td>{managerName(p.dropped_by_id)}</td>
                <td>{new Date(p.dropped_at).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Transaction History</h2>
      {history.length === 0 ? (
        <p>No transactions yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Manager</th>
              <th>Type</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.id}>
                <td>{new Date(h.created_at).toLocaleString()}</td>
                <td>{h.manager_id ? managerName(h.manager_id) : '—'}</td>
                <td>{h.type}</td>
                <td>{h.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

export default PublicLeague
