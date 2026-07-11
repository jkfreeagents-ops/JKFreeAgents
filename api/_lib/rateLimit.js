import { supabaseAdmin } from './supabaseAdmin.js'

// Shared DB-backed lockout for login endpoints (manager PIN login uses
// login_attempts keyed by manager_id; commissioner PIN login uses
// commissioner_login_attempts keyed by a fixed 'commissioner' id). DB-backed
// rather than in-memory because Vercel serverless functions don't reliably
// share memory across invocations/instances.
export const MAX_FAILED_ATTEMPTS = 5
export const LOCKOUT_MINUTES = 15

export async function checkLockout(table, keyColumn, keyValue) {
  const { data, error } = await supabaseAdmin
    .from(table)
    .select('locked_until')
    .eq(keyColumn, keyValue)
    .maybeSingle()

  if (error) {
    console.error(`checkLockout(${table}) failed`, error)
    return { locked: false }
  }

  if (!data?.locked_until) return { locked: false }

  const lockedUntilMs = new Date(data.locked_until).getTime()
  if (lockedUntilMs <= Date.now()) return { locked: false }

  const retryAfterMinutes = Math.ceil((lockedUntilMs - Date.now()) / 60000)
  return { locked: true, retryAfterMinutes }
}

export async function recordFailure(table, keyColumn, keyValue) {
  const { data, error } = await supabaseAdmin
    .from(table)
    .select('failed_count')
    .eq(keyColumn, keyValue)
    .maybeSingle()

  if (error) {
    console.error(`recordFailure(${table}) lookup failed`, error)
    return
  }

  const failedCount = (data?.failed_count ?? 0) + 1
  const lockedUntil =
    failedCount >= MAX_FAILED_ATTEMPTS
      ? new Date(Date.now() + LOCKOUT_MINUTES * 60000).toISOString()
      : null

  const { error: upsertError } = await supabaseAdmin.from(table).upsert(
    {
      [keyColumn]: keyValue,
      failed_count: failedCount,
      locked_until: lockedUntil,
      updated_at: new Date().toISOString(),
    },
    { onConflict: keyColumn },
  )

  if (upsertError) {
    console.error(`recordFailure(${table}) upsert failed`, upsertError)
  }
}

export async function recordSuccess(table, keyColumn, keyValue) {
  const { error } = await supabaseAdmin.from(table).delete().eq(keyColumn, keyValue)

  if (error) {
    console.error(`recordSuccess(${table}) cleanup failed`, error)
  }
}
