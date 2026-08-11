// Pure helpers for trade cash — no DB access, so the money-direction logic
// (the part most worth getting exactly right) is cheap to unit test.
//
// Team A is whoever currently holds the player (giving it up); Team B is
// the trade target (receiving it). 'b_pays_a' means B pays A in exchange
// for the player (the common case); 'a_pays_b' means A sweetens the deal
// by paying B to take the player off their hands.
export function resolveCashParties(fromManagerId, toManagerId, cashDirection) {
  if (cashDirection === 'b_pays_a') {
    return { payingManagerId: toManagerId, receivingManagerId: fromManagerId }
  }
  return { payingManagerId: fromManagerId, receivingManagerId: toManagerId }
}

export function buildTradeDescription({ fromName, toName, playerName, cash, cashDirection, force }) {
  let description = `${fromName} traded ${playerName} to ${toName}`

  if (cash > 0) {
    description += cashDirection === 'b_pays_a' ? ` for $${cash}` : ` and paid $${cash}`
  }

  description += '.'

  if (force && cash > 0) {
    description += ' [commissioner override — cap validation bypassed]'
  }

  return description
}
