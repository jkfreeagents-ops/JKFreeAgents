// Copy this file to scripts/managers.seed.js (gitignored — it will contain
// real emails and plaintext PINs) and fill in your league's managers, then
// run: npm run seed-managers
//
// Re-running is safe: managers are upserted by name, so editing an entry
// and re-running updates that manager's email/color/PIN in place.

export default [
  { name: 'Alice Anderson', email: 'alice@example.com', pin: '1234', color: '#1f77b4' },
  { name: 'Bob Brown', email: 'bob@example.com', pin: '2345', color: '#ff7f0e' },
  // ...add the rest of your managers here
]
