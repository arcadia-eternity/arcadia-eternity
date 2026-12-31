import type { ExpeditionContent } from '../content'
import { meetsMoveLevel } from './member'
import { experienceOf } from './experience'
import { voucher } from '../profile/eggs'
import { clearCandyPerMember, friendshipPerCandy } from '../profile/progression'
import type { Acquisition, Profile } from '../profile/profile'
import { adjustMoves } from '../world/slots'
import { levelMoves } from '../world/roster'
import type { Journey, Run, Member } from './state'

type Growth = NonNullable<Run['report']>['growth'][number]

function growthReport(
  content: ExpeditionContent,
  prev: Member,
  m: Member,
  prior?: Growth,
  trialMoves: string[] = [],
): Growth {
  const old = new Set([...prev.skills, ...levelMoves(content.index, prev)])
  const available = levelMoves(content.index, m)
  const learned = available.filter(k => !old.has(k))
  const previous = prior?.moves ?? []
  const switched = prior && prior.species !== m.species && content.branchForms(content.forSpecies(m.species)!.id)
  const retained = switched ? previous.filter(move => available.includes(move)) : previous
  const moves = [...new Set([...retained, ...learned, ...trialMoves])].filter(k =>
    meetsMoveLevel(content.index, m.level, k),
  )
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

// A recruit can replace a participant between victory and the next shop action.
// Keep the latest growth of each remaining member, including newly joined ones.
export function updateGrowthReport(
  content: ExpeditionContent,
  run: Run,
  before: Member,
  after: Member,
  learned: string[] = [],
): NonNullable<Run['report']> {
  const report = run.report ?? { income: 0, tickets: {}, hatched: [], growth: [] }
  const prior = report.growth.find(row => row.member === after.id)
  const growth = report.growth.filter(row => row.member !== after.id && run.team.some(m => m.id === row.member))
  growth.push(growthReport(content, before, after, prior, learned))
  return { ...report, growth }
}

type TrialMoves = readonly { member: string; skill: string }[]

export function learnTrialMoves(content: ExpeditionContent, team: Member[], learned: TrialMoves) {
  return team.map(m => {
    for (const { member, skill } of learned) {
      if (member !== m.id || m.skills.includes(skill)) continue
      m = adjustMoves(content.index, m, undefined, skill) ?? m
    }
    return m
  })
}

export function victoryReport(
  content: ExpeditionContent,
  before: Journey,
  after: Run,
  profile: Profile,
  hatched: Acquisition[],
  learned: TrialMoves,
): NonNullable<Run['report']> {
  const tickets: Partial<Profile['tickets']> = {}
  const cleared = profile.clears > before.profile.clears
  const newRibbons = cleared ? profile.ribbons.filter(key => !before.profile.ribbons.includes(key)) : []
  for (const key of voucher.options) {
    const n = profile.tickets[key] - before.profile.tickets[key]
    if (n > 0) tickets[key] = n
  }
  const growth = after.team.flatMap(m => {
    const prev = before.run.team.find(p => p.id === m.id)!
    const experienceGain = experienceOf(m) - experienceOf(prev)
    const moves = learned.filter(row => row.member === m.id && !prev.skills.includes(row.skill)).map(row => row.skill)
    if (!moves.length && !experienceGain && prev.level === m.level && prev.species === m.species) return []
    return [growthReport(content, prev, m, undefined, moves)]
  })
  const items = Object.fromEntries(
    Object.entries(after.modifiers.relics).flatMap(([key, count]) => {
      const gained = count - (before.run.modifiers.relics[key] ?? 0)
      return gained > 0 ? [[key, gained] as const] : []
    }),
  )
  const friendshipCandy = [...new Set(before.run.team.map(m => content.forSpecies(m.species)?.id))].filter(
    (key): key is string =>
      !!key &&
      Math.floor((profile.collection[key]?.friendship ?? 0) / friendshipPerCandy) >
        Math.floor((before.profile.collection[key]?.friendship ?? 0) / friendshipPerCandy),
  )
  const egg = profile.eggs.at(-1)
  return {
    ...(egg?.source === 'trainer' && egg.serial >= before.profile.serial && { trainerEgg: egg.target }),
    ...(friendshipCandy.length && { friendshipCandy }),
    ...(cleared && { candyPerMember: clearCandyPerMember }),
    ...(newRibbons.length && { newRibbons }),
    ...(Object.keys(items).length && { items }),
    income: after.coins - before.run.coins,
    tickets,
    growth,
    hatched: hatched.map(({ family, hidden, nature }) => ({ family, nature, ...(hidden ? { hidden } : {}) })),
  }
}
