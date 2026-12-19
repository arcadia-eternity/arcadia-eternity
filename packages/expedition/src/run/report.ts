import type { ExpeditionContent } from '../content'
import { voucher } from '../profile/eggs'
import type { Acquisition, Profile } from '../profile/profile'
import { ordinaryMoves } from '../world/roster'
import type { Journey, Run } from './state'

export function victoryReport(
  content: ExpeditionContent,
  before: Journey,
  after: Run,
  profile: Profile,
  hatched: Acquisition[],
): NonNullable<Run['report']> {
  const tickets: Partial<Profile['tickets']> = {}
  for (const key of voucher.options) {
    const n = profile.tickets[key] - before.profile.tickets[key]
    if (n > 0) tickets[key] = n
  }
  const growth = after.team.flatMap(m => {
    const prev = before.run.team.find(p => p.id === m.id)!
    if (prev.level === m.level && prev.species === m.species) return []
    const old = new Set([...prev.skills, ...ordinaryMoves(content.index, prev.species, prev.level)])
    const moves = ordinaryMoves(content.index, m.species, m.level).filter(s => !old.has(s))
    return [
      {
        member: m.id,
        species: m.species,
        ...(m.species !== prev.species ? { from: prev.species } : {}),
        level: m.level,
        moves,
        equipped: moves.filter(s => m.skills.includes(s)),
      },
    ]
  })
  const items = Object.fromEntries(
    Object.entries(after.relics).flatMap(([key, count]) => {
      const gained = count - (before.run.relics[key] ?? 0)
      return gained > 0 ? [[key, gained] as const] : []
    }),
  )
  return {
    ...(Object.keys(items).length && { items }),
    income: after.coins - before.run.coins,
    tickets,
    growth,
    hatched: hatched.map(({ family, hidden }) => ({ family, ...(hidden ? { hidden } : {}) })),
  }
}
