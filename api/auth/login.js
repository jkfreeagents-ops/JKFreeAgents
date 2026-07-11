import bcrypt from 'bcryptjs'
import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { signSession } from '../_lib/session.js'
import { checkLockout, recordFailure, recordSuccess } from '../_lib/rateLimit.js'

const LOCKOUT_TABLE = 'login_attempts'
const LOCKOUT_KEY_COLUMN = 'manager_id'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { managerId, pin } = req.body ?? {}

  if (!managerId || typeof managerId !== 'string' || !pin || typeof pin !== 'string') {
    return res.status(400).json({ error: 'managerId and pin are required' })
  }

  const lockout = await checkLockout(LOCKOUT_TABLE, LOCKOUT_KEY_COLUMN, managerId)
  if (lockout.locked) {
    const unit = lockout.retryAfterMinutes === 1 ? 'minute' : 'minutes'
    return res.status(429).json({
      error: `Too many failed attempts, try again in ${lockout.retryAfterMinutes} ${unit}.`,
    })
  }

  const { data: manager, error } = await supabaseAdmin
    .from('managers')
    .select('id, name, color, pin_hash')
    .eq('id', managerId)
    .maybeSingle()

  if (error) {
    console.error('login lookup failed', error)
    return res.status(500).json({ error: 'Login failed' })
  }

  // Same generic error whether the manager doesn't exist or the PIN is
  // wrong — don't give an attacker a way to enumerate valid manager IDs.
  if (!manager) {
    return res.status(401).json({ error: 'Invalid manager or PIN' })
  }

  const pinMatches = await bcrypt.compare(pin, manager.pin_hash)
  if (!pinMatches) {
    await recordFailure(LOCKOUT_TABLE, LOCKOUT_KEY_COLUMN, managerId)
    return res.status(401).json({ error: 'Invalid manager or PIN' })
  }

  await recordSuccess(LOCKOUT_TABLE, LOCKOUT_KEY_COLUMN, managerId)

  const token = signSession({ sub: manager.id, role: 'manager' })

  return res.status(200).json({
    token,
    manager: { id: manager.id, name: manager.name, color: manager.color },
  })
}
