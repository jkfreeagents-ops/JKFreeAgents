import { supabaseAdmin } from '../_lib/supabaseAdmin.js'
import { requireCronSecret } from '../_lib/requireCronSecret.js'
import { resolveAuction } from '../_lib/resolveAuction.js'

// Scheduled resolution — see vercel.json for the cron schedule. Vercel
// Cron always triggers with GET and (when CRON_SECRET is configured)
// signs the request with it, which requireCronSecret verifies.
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  if (!requireCronSecret(req, res)) return

  const { data: season, error: seasonError } = await supabaseAdmin
    .from('seasons')
    .select('id')
    .eq('active', true)
    .maybeSingle()

  if (seasonError) {
    console.error('cron resolve season lookup failed', seasonError)
    return res.status(500).json({ error: 'Resolution failed' })
  }

  if (!season) {
    return res.status(200).json({ resolved: 0, message: 'No active season' })
  }

  try {
    const result = await resolveAuction(season.id)
    return res.status(200).json(result)
  } catch (err) {
    console.error('cron resolve failed', err)
    return res.status(500).json({ error: 'Resolution failed' })
  }
}
