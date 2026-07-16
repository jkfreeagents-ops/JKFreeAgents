import bcrypt from 'bcryptjs'
import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireRole } from '../_lib/requireRole.js'
import { checkLockout, recordFailure, recordSuccess } from '../_lib/rateLimit.js'
import { PIN_PATTERN } from '../_lib/pin.js'

const LOCKOUT_TABLE = 'login_attempts'
const LOCKOUT_KEY_COLUMN = 'manager_id'

// Self-service PIN change for an already-logged-in manager. Requires
// re-entering the current PIN (not just a valid session) before accepting
// a new one — same defense-in-depth as any "change password" flow. Shares
// login's rate-limit table/key, so brute-forcing the current PIN through
// this endpoint locks out the same way brute-forcing login does.
export default async function handler(req, res) {
  const session = requireRole(req, res, 'manager')
  if (!session) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const managerId = session.sub
  const { currentPin, newPin, confirmNewPin } = req.body ?? {}

  if (!currentPin || !newPin || !confirmNewPin) {
    return res.status(400).json({ error: 'currentPin, newPin, and confirmNewPin are required' })
  }
  if (newPin !== confirmNewPin) {
    return res.status(400).json({ error: 'New PIN and confirmation do not match' })
  }
  if (!PIN_PATTERN.test(newPin)) {
    return res.status(400).json({ error: 'New PIN must be numeric and at least 4 digits' })
  }

  const lockout = await checkLockout(LOCKOUT_TABLE, LOCKOUT_KEY_COLUMN, managerId)
  if (lockout.locked) {
    const unit = lockout.retryAfterMinutes === 1 ? 'minute' : 'minutes'
    return res.status(429).json({
      error: `Too many failed attempts, try again in ${lockout.retryAfterMinutes} ${unit}.`,
    })
  }

  const { data: manager, error: fetchError } = await supabaseAdmin
    .from('managers')
    .select('id, pin_hash')
    .eq('id', managerId)
    .maybeSingle()

  if (fetchError) {
    console.error('change-pin lookup failed', fetchError)
    return res.status(500).json({ error: 'PIN change failed' })
  }
  if (!manager) {
    return res.status(404).json({ error: 'Manager not found' })
  }

  const currentPinMatches = await bcrypt.compare(currentPin, manager.pin_hash)
  if (!currentPinMatches) {
    await recordFailure(LOCKOUT_TABLE, LOCKOUT_KEY_COLUMN, managerId)
    return res.status(401).json({ error: 'Current PIN is incorrect' })
  }

  await recordSuccess(LOCKOUT_TABLE, LOCKOUT_KEY_COLUMN, managerId)

  const newPinHash = bcrypt.hashSync(newPin, 10)
  const { error: updateError } = await supabaseAdmin
    .from('managers')
    .update({ pin_hash: newPinHash })
    .eq('id', managerId)

  if (updateError) {
    console.error('change-pin update failed', updateError)
    return res.status(500).json({ error: 'PIN change failed' })
  }

  return res.status(200).json({ ok: true })
}
