// Pure grouping/sorting for auction resolution — no DB access, so it's
// cheap to unit test directly. Groups open bids by player, and within each
// group sorts highest amount first, earliest submitted_at breaking ties.
// The first entry in each group's array is the winner.
export function groupOpenBidsByPlayer(openBids) {
  const groups = new Map()

  for (const bid of openBids) {
    if (!groups.has(bid.player_name)) groups.set(bid.player_name, [])
    groups.get(bid.player_name).push(bid)
  }

  for (const bids of groups.values()) {
    bids.sort((a, b) => {
      if (b.amount !== a.amount) return b.amount - a.amount
      return new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime()
    })
  }

  return groups
}
