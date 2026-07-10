import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext.jsx'

function ManagerLogin() {
  const [managers, setManagers] = useState([])
  const [managerId, setManagerId] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false

    supabase
      .from('public_managers')
      .select('id, name')
      .order('name')
      .then(({ data, error: fetchError }) => {
        if (cancelled) return
        if (fetchError) {
          setLoadError('Could not load managers')
          return
        }
        setManagers(data)
        if (data.length > 0) setManagerId(data[0].id)
      })

    return () => {
      cancelled = true
    }
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ managerId, pin }),
      })
      const body = await res.json()

      if (!res.ok) {
        setError(body.error || 'Login failed')
        return
      }

      login(body.token, body.manager)
      navigate('/')
    } catch {
      setError('Login failed — please try again')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section>
      <h1>Manager Login</h1>

      {loadError && <p role="alert">{loadError}</p>}

      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="manager">Manager</label>
          <br />
          <select
            id="manager"
            value={managerId}
            onChange={(event) => setManagerId(event.target.value)}
            disabled={managers.length === 0}
          >
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="pin">PIN</label>
          <br />
          <input
            id="pin"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            required
          />
        </div>

        {error && <p role="alert">{error}</p>}

        <button type="submit" disabled={submitting || !managerId}>
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </section>
  )
}

export default ManagerLogin
