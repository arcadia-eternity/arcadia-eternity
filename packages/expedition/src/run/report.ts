import type { ExpeditionContent } from '../content'
import { experienceOf } from './experience'
import { voucher } from '../profile/eggs'
import type { Acquisition, Profile } from '../profile/profile'
import { ordinaryMoves } from '../world/roster'
import type { Journey, Run, Member } from './state'

type Growth = NonNullable<Run['report']>['growth'][number]

export function growthReport(content: ExpeditionContent, prev: Member, m: Member, prior?: Growth): Growth {
  const old = new Set([...prev.skills, ...ordinaryMoves(content.index, prev.species, prev.level)])
  const learned = ordinaryMoves(content.index, m.species, m.level).filter(k => !old.has(k))
  const moves = [...new Set([...(prior?.moves ?? []), ...learned])]
  const from = prior?.from ?? (m.species !== prev.species ? prev.species : undefined)
  const experienceGain = (prior?.experienceGain ?? 0) + experienceOf(m) - experienceOf(prev)
  return {
    member: m.id,
    species: m.species,
    level: m.level,
    ...(from && { from }),
    ...(experienceGain > 0 && { experienceGain }),
    moves,
    equipped: moves.filter(k => m.skills.includes(k)),
  }
}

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
    const experienceGain = experienceOf(m) - experienceOf(prev)
    if (!experienceGain && prev.level === m.level && prev.species === m.species) return []
    return [growthReport(content, prev, m)]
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
