import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { supabase } from '../lib/supabaseClient'
import WeeklyChecklist from '../components/commissioner/WeeklyChecklist.jsx'
import RosterManager from '../components/commissioner/RosterManager.jsx'
import CapManager from '../components/commissioner/CapManager.jsx'
import MergeBidNames from '../components/commissioner/MergeBidNames.jsx'
import ReverseAward from '../components/commissioner/ReverseAward.jsx'
import ConsolationPickups from '../components/commissioner/ConsolationPickups.jsx'
import KeeperRollover from '../components/commissioner/KeeperRollover.jsx'

const TABS = [
  { id: 'auction', label: 'Auction' },
  { id: 'teams', label: 'Teams & Caps' },
  { id: 'season', label: 'Season' },
]

function CommissionerLoginForm() {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { loginCommissioner } = useAuth()

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const res = await fetch('/api/auth/commissioner-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      })
      const body = await res.json()

      if (!res.ok) {
        setError(body.error || 'Login failed')
        return
      }

      loginCommissioner(body.token)
    } catch {
      setError('Login failed — please try again')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section>
      <h1>Commissioner Login</h1>
      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="commissioner-pin">PIN</label>
          <br />
          <input
            id="commissioner-pin"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            required
          />
        </div>

        {error && <p role="alert">{error}</p>}

        <button type="submit" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </section>
  )
}

function CommissionerDashboardContent() {
  const { commissionerToken, logoutCommissioner } = useAuth()
  const [season, setSeason] = useState(null)
  const [managers, setManagers] = useState([])
  const [loadError, setLoadError] = useState('')
  const [activeTab, setActiveTab] = useState('auction')

  useEffect(() => {
    let cancelled = false

    async function load() {
      const [{ data: seasonData, error: seasonError }, { data: managerData, error: managerError }] =
        await Promise.all([
          supabase.from('seasons').select('*').eq('active', true).maybeSingle(),
          supabase.from('public_managers').select('id, name, color').order('name'),
        ])

      if (cancelled) return

      if (seasonError || managerError) {
        setLoadError('Could not load season or manager data')
        return
      }
      if (!seasonData) {
        setLoadError('No active season — create one in the seasons table first')
        return
      }

      setSeason(seasonData)
      setManagers(managerData)
    }

    load()

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section>
      <h1>Commissioner Dashboard</h1>
      <button type="button" onClick={logoutCommissioner}>
        Log out
      </button>

      {loadError && <p role="alert">{loadError}</p>}

      {season && (
        <>
          <p>
            Season: {season.name} (cap ${season.cap})
          </p>

          <WeeklyChecklist
            seasonId={season.id}
            managers={managers}
            token={commissionerToken}
            onNavigate={setActiveTab}
          />

          <nav>
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                disabled={activeTab === tab.id}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {activeTab === 'auction' && (
            <>
              <RosterManager seasonId={season.id} managers={managers} token={commissionerToken} />
              <MergeBidNames seasonId={season.id} token={commissionerToken} />
              <ReverseAward seasonId={season.id} token={commissionerToken} />
              <ConsolationPickups seasonId={season.id} token={commissionerToken} />
            </>
          )}

          {activeTab === 'teams' && <CapManager seasonId={season.id} managers={managers} token={commissionerToken} />}

          {activeTab === 'season' && (
            <KeeperRollover seasonId={season.id} managers={managers} token={commissionerToken} />
          )}
        </>
      )}
    </section>
  )
}

function CommissionerDashboard() {
  const { isCommissioner } = useAuth()

  if (!isCommissioner) {
    return <CommissionerLoginForm />
  }

  return <CommissionerDashboardContent />
}

export default CommissionerDashboard
