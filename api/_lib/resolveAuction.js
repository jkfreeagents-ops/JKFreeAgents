import { supabaseAdmin } from './supabaseAdmin.js'
import { sendEmail } from './email.js'
import { groupOpenBidsByPlayer } from './bidResolution.js'

// Resolves every open bid for a season: highest bid wins each player
// (timestamp tiebreaker), loser bids are marked lost, the winner's cap is
// charged, and — for waiver-pool players — the original dropper is
// refunded min(winning bid, orig_salary) and the pool entry is marked
// claimed. Sends one results email per manager via Resend.
//
// Idempotent-ish: only 'open' bids are touched, so a retry after a partial
// failure just picks up whatever's still open. Not wrapped in a DB
// transaction — writes are sequential, matching the rest of the
// commissioner endpoints in this codebase.
//
// Shared by the commissioner's manual "Resolve Auction Now" button
// (api/commissioner/resolve.js) and the Thursday cron trigger
// (api/cron/resolve.js) so both paths run identical logic.
export async function resolveAuction(seasonId) {
  const { data: openBids, error: bidsError } = await supabaseAdmin
    .from('bids')
    .select('*')
    .eq('season_id', seasonId)
    .eq('status', 'open')

  if (bidsError) {
    console.error('resolveAuction bids lookup failed', bidsError)
    throw new Error('Resolution failed')
  }

  if (!openBids || openBids.length === 0) {
    return { resolved: 0, results: [], emails: [], message: 'No open bids to resolve' }
  }

  // Sorts each player's bids highest-amount-first (earliest submitted_at
  // breaking ties) — the first entry per group is the winner.
  const groups = groupOpenBidsByPlayer(openBids)

  const { data: allManagers, error: managersError } = await supabaseAdmin.from('managers').select('id, name, email')

  if (managersError) {
    console.error('resolveAuction managers lookup failed', managersError)
    throw new Error('Resolution failed')
  }

  const nameById = new Map(allManagers.map((m) => [m.id, m.name]))

  // One timestamp for the whole batch — lets later tooling (Reverse Award,
  // $2 consolation tracking) identify "everything from this resolution."
  const resolvedAt = new Date().toISOString()

  const results = []
  const managerResults = new Map()

  function recordFor(managerId, key, entry) {
    if (!managerResults.has(managerId)) managerResults.set(managerId, { won: [], lost: [], refunds: [] })
    managerResults.get(managerId)[key].push(entry)
  }

  for (const [playerName, bids] of groups) {
    const [winnerBid, ...loserBids] = bids

    const { error: rosterInsertError } = await supabaseAdmin.from('rosters').insert({
      season_id: seasonId,
      manager_id: winnerBid.manager_id,
      player_name: winnerBid.player_name,
      position: winnerBid.position,
      salary: winnerBid.amount,
    })

    if (rosterInsertError) {
      console.error(`resolveAuction roster insert failed for "${playerName}"`, rosterInsertError)
      continue
    }

    const { data: winnerCap, error: winnerCapError } = await supabaseAdmin
      .from('caps')
      .select('amount')
      .eq('season_id', seasonId)
      .eq('manager_id', winnerBid.manager_id)
      .maybeSingle()

    if (winnerCapError) {
      console.error(`resolveAuction winner cap lookup failed for "${playerName}"`, winnerCapError)
    } else if (winnerCap) {
      await supabaseAdmin
        .from('caps')
        .update({ amount: winnerCap.amount - winnerBid.amount })
        .eq('season_id', seasonId)
        .eq('manager_id', winnerBid.manager_id)
    }

    await supabaseAdmin.from('bids').update({ status: 'won', resolved_at: resolvedAt }).eq('id', winnerBid.id)

    let refundAmount = null
    let refundManagerId = null

    if (winnerBid.dropped_player_id) {
      const { data: droppedPlayer, error: droppedPlayerError } = await supabaseAdmin
        .from('dropped_players')
        .select('orig_salary, dropped_by_id, picked_up')
        .eq('id', winnerBid.dropped_player_id)
        .maybeSingle()

      if (droppedPlayerError) {
        console.error(`resolveAuction dropped_player lookup failed for "${playerName}"`, droppedPlayerError)
      } else if (droppedPlayer && !droppedPlayer.picked_up) {
        refundAmount = Math.min(winnerBid.amount, droppedPlayer.orig_salary)
        refundManagerId = droppedPlayer.dropped_by_id

        const { data: dropperCap, error: dropperCapError } = await supabaseAdmin
          .from('caps')
          .select('amount')
          .eq('season_id', seasonId)
          .eq('manager_id', refundManagerId)
          .maybeSingle()

        if (dropperCapError) {
          console.error(`resolveAuction dropper cap lookup failed for "${playerName}"`, dropperCapError)
        } else if (dropperCap) {
          await supabaseAdmin
            .from('caps')
            .update({ amount: dropperCap.amount + refundAmount })
            .eq('season_id', seasonId)
            .eq('manager_id', refundManagerId)
        }

        await supabaseAdmin.from('dropped_players').update({ picked_up: true }).eq('id', winnerBid.dropped_player_id)
      }
    }

    await supabaseAdmin.from('history').insert({
      season_id: seasonId,
      manager_id: winnerBid.manager_id,
      type: 'auction_win',
      description: `${playerName} awarded for $${winnerBid.amount}`,
    })

    recordFor(winnerBid.manager_id, 'won', { playerName, amount: winnerBid.amount })

    if (refundAmount != null) {
      await supabaseAdmin.from('history').insert({
        season_id: seasonId,
        manager_id: refundManagerId,
        type: 'auction_refund',
        description: `Refunded $${refundAmount} for ${playerName} (claimed by another manager)`,
      })
      recordFor(refundManagerId, 'refunds', { playerName, amount: refundAmount })
    }

    for (const loserBid of loserBids) {
      await supabaseAdmin
        .from('bids')
        .update({ status: 'lost', resolved_at: resolvedAt, consolation_status: 'pending' })
        .eq('id', loserBid.id)
      recordFor(loserBid.manager_id, 'lost', {
        playerName,
        amount: loserBid.amount,
        winningAmount: winnerBid.amount,
      })
    }

    results.push({
      playerName,
      winner: { managerId: winnerBid.manager_id, name: nameById.get(winnerBid.manager_id), amount: winnerBid.amount },
      losers: loserBids.map((b) => ({ managerId: b.manager_id, amount: b.amount })),
      refund: refundAmount != null ? { managerId: refundManagerId, amount: refundAmount } : null,
      totalBids: bids.length,
    })
  }

  await supabaseAdmin.from('history').insert({
    season_id: seasonId,
    manager_id: null,
    type: 'auction_resolved',
    description: `Auction resolved: ${results.length} player(s) awarded`,
  })

  const emails = []

  // Resend caps at 10 requests/second — a tight sequential loop over a
  // dozen-plus managers can outrun that, so space sends out a bit.
  for (const manager of allManagers) {
    const outcome = managerResults.get(manager.id)
    const html = buildResolutionEmailHtml({ manager, outcome, results })
    const sendResult = await sendEmail({ to: manager.email, subject: 'Waiver auction results', html })
    emails.push({ managerId: manager.id, ...sendResult })
    await sleep(120)
  }

  return { resolved: results.length, results, emails }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function buildResolutionEmailHtml({ manager, outcome, results }) {
  const won = outcome?.won ?? []
  const lost = outcome?.lost ?? []
  const refunds = outcome?.refunds ?? []

  const sections = []

  if (won.length > 0) {
    sections.push(
      `<h3>You won:</h3><ul>${won.map((w) => `<li>${escapeHtml(w.playerName)} — $${w.amount}</li>`).join('')}</ul>`,
    )
  }

  if (lost.length > 0) {
    sections.push(
      `<h3>You lost:</h3><ul>${lost
        .map(
          (l) =>
            `<li>You lost the bid for ${escapeHtml(l.playerName)} — winner paid $${l.winningAmount}. You are eligible for a $2 consolation pickup.</li>`,
        )
        .join('')}</ul>`,
    )
  }

  if (refunds.length > 0) {
    sections.push(
      `<h3>Refunds:</h3><ul>${refunds
        .map((r) => `<li>$${r.amount} for ${escapeHtml(r.playerName)} (claimed by another manager)</li>`)
        .join('')}</ul>`,
    )
  }

  if (sections.length === 0) {
    sections.push('<p>You had no bids in this cycle.</p>')
  }

  // "[Player Name] — won by [Manager Name] for $[amount] ([N] total bids)"
  // — makes name-mismatch situations (two near-identical player names each
  // resolving as an uncontested "win") visible from the email alone: a
  // real auction shows multiple total bids, a typo'd duplicate shows 1.
  const summaryItems = results
    .map(
      (r) =>
        `<li>${escapeHtml(r.playerName)} — won by ${escapeHtml(r.winner.name ?? 'Unknown')} for $${r.winner.amount} (${r.totalBids} total bid${r.totalBids === 1 ? '' : 's'})</li>`,
    )
    .join('')

  return `
    <p>Hi ${escapeHtml(manager.name)},</p>
    ${sections.join('')}
    <h3>Full results</h3>
    <ul>${summaryItems}</ul>
  `
}

function escapeHtml(str) {
  return String(str).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
}
