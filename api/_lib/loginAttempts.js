import { supabaseAdmin } from './supabaseAdmin.js'

export const MAX_FAILED_ATTEMPTS = 5
export const LOCKOUT_MINUTES = 15

export async function checkLockout(managerId) {
  const { data, error } = await supabaseAdmin
    .from('login_attempts')
    .select('locked_until')
    .eq('manager_id', managerId)
    .maybeSingle()

  if (error) {
    console.error('checkLockout failed', error)
    return { locked: false }
  }

  if (!data?.locked_until) return { locked: false }

  const lockedUntilMs = new Date(data.locked_until).getTime()
  if (lockedUntilMs <= Date.now()) return { locked: false }

  const retryAfterMinutes = Math.ceil((lockedUntilMs - Date.now()) / 60000)
  return { locked: true, retryAfterMinutes }
}

export async function recordFailure(managerId) {
  const { data, error } = await supabaseAdmin
    .from('login_attempts')
    .select('failed_count')
    .eq('manager_id', managerId)
    .maybeSingle()

  if (error) {
    console.error('recordFailure lookup failed', error)
    return
  }

  const failedCount = (data?.failed_count ?? 0) + 1
  const lockedUntil =
    failedCount >= MAX_FAILED_ATTEMPTS
      ? new Date(Date.now() + LOCKOUT_MINUTES * 60000).toISOString()
      : null

  const { error: upsertError } = await supabaseAdmin.from('login_attempts').upsert(
    {
      manager_id: managerId,
      failed_count: failedCount,
      locked_until: lockedUntil,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'manager_id' },
  )

  if (upsertError) {
    console.error('recordFailure upsert failed', upsertError)
  }
}

export async function recordSuccess(managerId) {
  const { error } = await supabaseAdmin.from('login_attempts').delete().eq('manager_id', managerId)

  if (error) {
    console.error('recordSuccess cleanup failed', error)
  }
}
