import { useCallback, useEffect, useState } from 'react'
import { authFetch } from '../../lib/api'

function MergeBidNames({ seasonId, token }) {
  const [groups, setGroups] = useState([])
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [merging, setMerging] = useState(false)
  const [duplicateName, setDuplicateName] = useState('')
  const [canonicalName, setCanonicalName] = useState('')

  const loadGroups = useCallback(async () => {
    if (!seasonId) return
    try {
      const { groups: data } = await authFetch(
        `/api/commissioner/merge-bids?seasonId=${encodeURIComponent(seasonId)}`,
        token,
      )
      setGroups(data)
    } catch (err) {
      setLoadError(err.message)
    }
  }, [seasonId, token])

  useEffect(() => {
    loadGroups()
  }, [loadGroups])

  async function handleMerge(event) {
    event.preventDefault()
    setActionError('')
    setSuccessMessage('')

    if (!duplicateName || !canonicalName) {
      setActionError('Choose both a duplicate name and a canonical name')
      return
    }
    if (duplicateName === canonicalName) {
      setActionError('Duplicate and canonical names must be different')
      return
    }
    if (
      !window.confirm(
        `Merge all open bids for "${duplicateName}" into "${canonicalName}"? This cannot be undone.`,
      )
    ) {
      return
    }

    setMerging(true)
    try {
      const body = await authFetch('/api/commissioner/merge-bids', token, {
        method: 'POST',
        body: JSON.stringify({ seasonId, duplicateName, canonicalName }),
      })
      setGroups(body.groups)
      setSuccessMessage(`Merged ${body.merged} bid(s) from "${duplicateName}" into "${canonicalName}".`)
      setDuplicateName('')
      setCanonicalName('')
    } catch (err) {
      setActionError(err.message)
    } finally {
      setMerging(false)
    }
  }

  return (
    <section>
      <h2>Merge Player Names</h2>
      <p>Fixes typo'd free-agent bids (e.g. "Alvin Kamara" vs "Alvin Camara") before resolution.</p>

      {loadError && <p role="alert">{loadError}</p>}
      {actionError && <p role="alert">{actionError}</p>}
      {successMessage && <p role="status">{successMessage}</p>}

      {groups.length === 0 ? (
        <p>No open bids.</p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                <th>Player</th>
                <th>Open Bids</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.playerName}>
                  <td>{g.playerName}</td>
                  <td>{g.bidCount}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <form onSubmit={handleMerge}>
            <label>
              Merge{' '}
              <select value={duplicateName} onChange={(e) => setDuplicateName(e.target.value)}>
                <option value="">Select a player…</option>
                {groups.map((g) => (
                  <option key={g.playerName} value={g.playerName}>
                    {g.playerName} ({g.bidCount})
                  </option>
                ))}
              </select>
            </label>
            {' into '}
            <label>
              <select value={canonicalName} onChange={(e) => setCanonicalName(e.target.value)}>
                <option value="">Select a player…</option>
                {groups.map((g) => (
                  <option key={g.playerName} value={g.playerName}>
                    {g.playerName} ({g.bidCount})
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" disabled={merging || !duplicateName || !canonicalName}>
              {merging ? 'Merging…' : 'Merge'}
            </button>
          </form>
        </>
      )}
    </section>
  )
}

export default MergeBidNames
