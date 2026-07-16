import { useState } from 'react'
import { Link } from 'react-router-dom'
import { authFetch } from '../lib/api'
import { useAuth } from '../context/AuthContext.jsx'

function ChangePinContent() {
  const { manager, token } = useAuth()
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmNewPin, setConfirmNewPin] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSuccess(false)
    setSubmitting(true)

    try {
      await authFetch('/api/auth/change-pin', token, {
        method: 'POST',
        body: JSON.stringify({ currentPin, newPin, confirmNewPin }),
      })
      setSuccess(true)
      setCurrentPin('')
      setNewPin('')
      setConfirmNewPin('')
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section>
      <h1>Change PIN</h1>
      <p>Logged in as {manager.name}.</p>

      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="current-pin">Current PIN</label>
          <br />
          <input
            id="current-pin"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            value={currentPin}
            onChange={(event) => setCurrentPin(event.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="new-pin">New PIN</label>
          <br />
          <input
            id="new-pin"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            value={newPin}
            onChange={(event) => setNewPin(event.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="confirm-new-pin">Confirm New PIN</label>
          <br />
          <input
            id="confirm-new-pin"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            value={confirmNewPin}
            onChange={(event) => setConfirmNewPin(event.target.value)}
            required
          />
        </div>

        {error && <p role="alert">{error}</p>}
        {success && <p role="status">PIN changed successfully.</p>}

        <button type="submit" disabled={submitting}>
          {submitting ? 'Changing…' : 'Change PIN'}
        </button>
      </form>
    </section>
  )
}

function ChangePin() {
  const { manager } = useAuth()

  if (!manager) {
    return (
      <section>
        <h1>Change PIN</h1>
        <p>
          You need to be logged in as a manager. <Link to="/login">Log in</Link>
        </p>
      </section>
    )
  }

  return <ChangePinContent />
}

export default ChangePin
