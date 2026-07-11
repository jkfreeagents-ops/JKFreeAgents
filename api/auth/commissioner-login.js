import bcrypt from 'bcryptjs'
import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { signSession } from '../_lib/session.js'
import { checkLockout, recordFailure, recordSuccess } from '../_lib/rateLimit.js'

const LOCKOUT_TABLE = 'commissioner_login_attempts'
const LOCKOUT_KEY_COLUMN = 'id'
const LOCKOUT_KEY_VALUE = 'commissioner'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { pin } = req.body ?? {}

  if (!pin || typeof pin !== 'string') {
    return res.status(400).json({ error: 'pin is required' })
  }

  const lockout = await checkLockout(LOCKOUT_TABLE, LOCKOUT_KEY_COLUMN, LOCKOUT_KEY_VALUE)
  if (lockout.locked) {
    const unit = lockout.retryAfterMinutes === 1 ? 'minute' : 'minutes'
    return res.status(429).json({
      error: `Too many failed attempts, try again in ${lockout.retryAfterMinutes} ${unit}.`,
    })
  }

  const { data: setting, error } = await supabaseAdmin
    .from('settings')
    .select('value')
    .eq('key', 'commissioner_pin_hash')
    .maybeSingle()

  if (error) {
    console.error('commissioner login lookup failed', error)
    return res.status(500).json({ error: 'Login failed' })
  }

  const pinHash = setting?.value
  if (!pinHash || typeof pinHash !== 'string') {
    console.error('commissioner_pin_hash is not set in settings — run scripts/set-commissioner-pin.js')
    return res.status(500).json({ error: 'Commissioner login is not configured' })
  }

  const pinMatches = await bcrypt.compare(pin, pinHash)
  if (!pinMatches) {
    await recordFailure(LOCKOUT_TABLE, LOCKOUT_KEY_COLUMN, LOCKOUT_KEY_VALUE)
    return res.status(401).json({ error: 'Invalid PIN' })
  }

  await recordSuccess(LOCKOUT_TABLE, LOCKOUT_KEY_COLUMN, LOCKOUT_KEY_VALUE)

  const token = signSession({ sub: 'commissioner', role: 'commissioner' })

  return res.status(200).json({ token })
}
