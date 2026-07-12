// Pure helpers for keeper rollover — no DB access, so the trickiest bits
// (salary math, the two independent keeper limits) are unit-testable in
// isolation.
const MAX_KEEPERS_PER_TEAM = 3
const MAX_TIMES_KEPT = 3
const KEEPER_SALARY_MULTIPLIER = 1.2

export function computeKeeperSalary(oldSalary) {
  return Math.ceil(oldSalary * KEEPER_SALARY_MULTIPLIER)
}

// rosters: all roster rows from the previous season.
// keeperRosterIds: roster ids the commissioner selected to keep.
// Returns { error: string } if invalid, otherwise { error: null }.
export function validateKeeperSelection(rosters, keeperRosterIds) {
  const uniqueIds = new Set(keeperRosterIds)
  if (uniqueIds.size !== keeperRosterIds.length) {
    return { error: 'Duplicate roster entries in keeper selection' }
  }

  const rostersById = new Map(rosters.map((r) => [r.id, r]))
  const countByManager = new Map()

  for (const rosterId of keeperRosterIds) {
    const roster = rostersById.get(rosterId)
    if (!roster) {
      return { error: `Roster entry ${rosterId} not found in the previous season` }
    }
    if (roster.kept_count >= MAX_TIMES_KEPT) {
      return { error: `${roster.player_name} has already been kept the maximum ${MAX_TIMES_KEPT} times` }
    }

    const count = (countByManager.get(roster.manager_id) ?? 0) + 1
    if (count > MAX_KEEPERS_PER_TEAM) {
      return { error: `A team can keep at most ${MAX_KEEPERS_PER_TEAM} players` }
    }
    countByManager.set(roster.manager_id, count)
  }

  return { error: null }
}
