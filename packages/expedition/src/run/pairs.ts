import type { Member, Run } from './state'

export type Pair = [Member, Member]

// Preserve party order for the opening slot and for effects that cannot stack.
export function findPair(
  team: readonly Member[],
  species: readonly [string, string],
  ids?: readonly string[],
): Pair | undefined {
  const candidates = ids ? team.filter(m => ids.includes(m.id)) : team.filter(m => m.hp > 0)
  const first = candidates.find(m => m.species === species[0])
  const second = candidates.find(m => m !== first && m.species === species[1])
  if (!first || !second) return
  return candidates.indexOf(first) < candidates.indexOf(second) ? [first, second] : [second, first]
}

export function activePair({ team, fusion }: Pick<Run, 'team' | 'fusion'>): Pair | undefined {
  if (!fusion?.active) return
  const pair = team.filter(m => fusion.members.includes(m.id) && m.hp > 0)
  if (pair.length === 2) return [pair[0], pair[1]]
}
