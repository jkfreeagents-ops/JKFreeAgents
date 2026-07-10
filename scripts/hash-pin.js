// Dev utility for seeding managers.pin_hash — there's no self-registration
// flow yet, so the commissioner hashes each manager's PIN out-of-band and
// inserts it directly (SQL editor / seed script).
//
// Usage: npm run hash-pin -- 1234
import bcrypt from 'bcryptjs'

const pin = process.argv[2]

if (!pin) {
  console.error('Usage: npm run hash-pin -- <pin>')
  process.exit(1)
}

console.log(bcrypt.hashSync(pin, 10))
