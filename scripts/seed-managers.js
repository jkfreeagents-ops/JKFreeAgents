// Bulk-insert/update managers with bcrypt-hashed PINs in one shot.
//
// Setup: copy scripts/managers.seed.example.js to scripts/managers.seed.js
// and fill in your managers (name, email, pin, color). Requires SUPABASE_URL
// and SUPABASE_SERVICE_ROLE_KEY in .env.
//
// Usage: npm run seed-managers
import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { supabaseAdmin } from '../api/_lib/supabaseAdmin.js'
import { PIN_PATTERN } from '../api/_lib/pin.js'

let managers
try {
  ;({ default: managers } = await import('./managers.seed.js'))
} catch {
  console.error(
    'scripts/managers.seed.js not found. Copy scripts/managers.seed.example.js to scripts/managers.seed.js and fill in your managers.',
  )
  process.exit(1)
}

if (!Array.isArray(managers) || managers.length === 0) {
  console.error('scripts/managers.seed.js must export a non-empty array of managers.')
  process.exit(1)
}

for (const [i, m] of managers.entries()) {
  if (!m.name || !m.email || !m.pin) {
    console.error(`Manager at index ${i} is missing a required field (name, email, pin).`)
    process.exit(1)
  }
  if (!PIN_PATTERN.test(String(m.pin))) {
    console.error(`Manager "${m.name}" has an invalid PIN — must be numeric and at least 4 digits.`)
    process.exit(1)
  }
}

const rows = managers.map((m) => ({
  name: m.name,
  email: m.email,
  color: m.color ?? null,
  pin_hash: bcrypt.hashSync(m.pin, 10),
}))

const { data, error } = await supabaseAdmin
  .from('managers')
  .upsert(rows, { onConflict: 'name' })
  .select('id, name, email')

if (error) {
  console.error('Seed failed:', error.message)
  process.exit(1)
}

console.log(`Seeded ${data.length} manager(s):`)
for (const row of data) {
  console.log(`  ${row.name} <${row.email}>`)
}
