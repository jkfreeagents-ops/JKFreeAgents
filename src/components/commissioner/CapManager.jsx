import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { authFetch } from '../../lib/api'

function CapManager({ seasonId, managers, token }) {
  const [caps, setCaps] = useState([])
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [amounts, setAmounts] = useState({})

  const loadCaps = useCallback(async () => {
    if (!seasonId) return
    const { data, error } = await supabase.from('caps').select('*').eq('season_id', seasonId)

    if (error) {
      setLoadError('Could not load caps')
      return
    }
    setCaps(data)
    setAmounts(Object.fromEntries(data.map((c) => [c.manager_id, String(c.amount)])))
  }, [seasonId])

  useEffect(() => {
    loadCaps()
  }, [loadCaps])

  function capFor(managerId) {
    return caps.find((c) => c.manager_id === managerId)
  }

  async function handleSave(managerId) {
    setActionError('')
    const amount = Number(amounts[managerId])
    if (Number.isNaN(amount)) {
      setActionError('Cap amount must be a number')
      return
    }
    try {
      await authFetch('/api/commissioner/actions', token, {
        method: 'POST',
        body: JSON.stringify({ action: 'cap', seasonId, managerId, amount }),
      })
      await loadCaps()
    } catch (err) {
      setActionError(err.message)
    }
  }

  return (
    <section>
      <h2>Caps</h2>
      {loadError && <p role="alert">{loadError}</p>}
      {actionError && <p role="alert">{actionError}</p>}

      <table>
        <thead>
          <tr>
            <th>Manager</th>
            <th>Cap</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {managers.map((m) => {
            const cap = capFor(m.id)
            return (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>
                  <input
                    type="number"
                    value={amounts[m.id] ?? (cap ? String(cap.amount) : '0')}
                    onChange={(e) => setAmounts({ ...amounts, [m.id]: e.target.value })}
                  />
                </td>
                <td>
                  <button type="button" onClick={() => handleSave(m.id)}>
                    Save
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

export default CapManager
