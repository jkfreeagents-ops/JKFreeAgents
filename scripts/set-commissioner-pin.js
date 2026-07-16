// Sets (or rotates) the commissioner PIN, stored in settings under the key
// 'commissioner_pin_hash'. Requires SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY in .env.
//
// Usage: npm run set-commissioner-pin -- 1234
import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { supabaseAdmin } from '../api/_lib/supabaseAdmin.js'
import { PIN_PATTERN } from '../api/_lib/pin.js'

const pin = process.argv[2]

if (!pin || !PIN_PATTERN.test(pin)) {
  console.error('Usage: npm run set-commissioner-pin -- <pin>  (numeric, at least 4 digits)')
  process.exit(1)
}

const pinHash = bcrypt.hashSync(pin, 10)

const { error } = await supabaseAdmin
  .from('settings')
  .upsert({ key: 'commissioner_pin_hash', value: pinHash }, { onConflict: 'key' })

if (error) {
  console.error('Failed to set commissioner PIN:', error.message)
  process.exit(1)
}

console.log('Commissioner PIN set.')
