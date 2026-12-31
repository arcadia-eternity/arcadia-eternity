import { selectStarPair } from './standard/starInvitation'
import { nectars } from './modifiers/definitions'
import type { ExpeditionContent } from './content'
import { standardLength, type Journey, type Run } from './run/state'
import { breaks } from './world/registry'
import { exits as availableExits } from './world/schedule'

/** Rebuild a legal road position without claiming skipped rewards or victories in the profile. */
export function jumpToRoad(content: ExpeditionContent, current: Journey, wins: number, prefix?: readonly string[]) {
  if (!Number.isInteger(wins) || wins < 0 || wins >= standardLength) throw Error('Wins must be an integer from 0 to 59')
  const world = content.world
  if (!world) throw Error('No itinerary installed')
  const {
    seed,
    serial,
    story,
    starters,
    team,
    lead,
    coins,
    capsules,
    wildDoubles,
    openingPool,
    themedTrainers,
    contracts,
  } = current.run
  const path: string[] = []
  const next: Run = {
    seed,
    serial,
    story,
    starters,
    storyChoice: current.run.storyChoice,
    ...(story === 'stargazer' &&
      wins >= 56 && { starPair: current.run.starPair ?? selectStarPair(content, current.profile, seed) }),
    team: team.map(m => ({ ...m, hp: 1 })),
    lead,
    coins,
    modifiers: { relics: current.run.modifiers.relics },
    capsules,
    wildDoubles,
    openingPool,
    themedTrainers,
    contracts,
    wins,
    path,
    phase: { kind: 'road' },
    // The blessing validation tracks its source independently of the current chapter.
    ...(team.some(m => m.blessing) && { spentInvites: ['revival-gift'] }),
  }
  for (const effect of Object.values(nectars)) {
    const remaining = effect.get(current.run)
    if (remaining) next.modifiers[effect.id] = remaining
  }
  const length = breaks.slice(0, -1).filter(start => wins > start).length
  if (prefix && prefix.length > length) throw Error('Too many regions for this position')
  const all = content.rewards.benefits(next).mapRoutes
  for (let i = 0; i < length; i++) {
    const exits = availableExits(world, seed, path, all)
    const preferred = prefix?.[i]
    if (preferred !== undefined && !exits.includes(preferred))
      throw Error('Unavailable region: ' + preferred + ' (available: ' + exits.join(', ') + ')')
    const previous = current.run.path?.[i]
    const region = preferred ?? (previous && exits.includes(previous) ? previous : exits[0])
    if (!region) throw Error('No route to this position')
    path.push(region)
  }
  return { ...current, run: next }
}
