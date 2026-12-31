import { standardFusions } from '@arcadia-eternity/expedition-assets/battle/standard/fusions'
import { archivedRoster, standardRoster } from './roster'
import { readEggPools } from './eggPools'
import { readDepartureCosts } from './departureCosts'
import { originalExperience } from './originalExperience.generated'
import type { Run } from '../run/state'
import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import type { ExpeditionPack } from '../assembly'
import type { Family } from '../content'
import type { WorldDefinition } from '../world/registry'
import { breaks } from '../world/registry'
import { resolveRoster } from './resolveRoster'
import { hiddenTiers, installedTrials } from './trials'
import { standardCompanions } from './companions'
import { standardEvents } from './events'
import { habitats, resolveHabitats, type Site } from './habitats'
import { starShadows } from './starRoster'
import { guardians, sins, stories } from './stories'

// Presentation is resolved separately from the gameplay revision. Always request
// a named resource, letting the host handle missing art in a custom environment.
export function expeditionBackground(
  run: Pick<Run, 'phase' | 'story'> & Partial<Pick<Run, 'wins' | 'path' | 'dream'>>,
) {
  const { dream, wins, phase } = run
  if (
    dream?.source === 'camp' &&
    wins !== undefined &&
    ((phase.kind === 'battle' && wins === dream.wins) ||
      ((phase.kind === 'capture' || (phase.kind === 'recruit' && !phase.gift)) && wins === dream.wins + 1))
  ) {
    return dream.species === 'pet_gusi' ? 'bg:grass' : 'bg:water'
  }
  let region: string | undefined
  if (run.phase.kind === 'battle') region = run.phase.encounter.region
  else if ((run.phase.kind === 'capture' || run.phase.kind === 'recruit') && run.wins) {
    // A settled capture has already credited this victory. At chapter boundaries
    // it belongs to the previous stop, not the route that will be chosen next.
    const wins = run.wins
    const end = breaks.findIndex(n => n >= wins)
    if (end === -1) return stories.find(s => s.id === run.story)?.background
    region = run.path?.[end - 1]
  }
  if (!region) return
  const story = stories.find(s => s.id === run.story && s.title === region)
  if (story) return story.background
  const area = habitats.find(h => h.id === region)
  return area?.background ?? 'bg:' + region
}

export interface StandardSources {
  departureCosts: string
  eggPools: string
  baseGroups: unknown
  communityGroups: unknown
  speciesName: (id: string) => string
  markName?: (id: string) => string
  natures: readonly string[]
}

export const standardProgression = {
  startLevel: 8,
  training: { north: 2, south: 1, catchUpGap: 4, recovery: 1 },
  // Keep the opening advantage, then close the gap as starters approach level 100.
  chapters: [
    { first: 4, last: 20, challenge: 26, trainers: [4] },
    { first: 26, last: 42, challenge: 46, trainers: [3, 7] },
    { first: 46, last: 62, challenge: 66, trainers: [4, 8] },
    { first: 66, last: 82, challenge: 86, trainers: [3, 7] },
    { first: 87, last: 93, challenge: 96, trainers: [4] },
    { first: 95, last: 99, challenge: 100, trainers: [4] },
  ],
  ending: [100, 100, 100, 105],
} satisfies Pick<WorldDefinition, 'startLevel' | 'training' | 'chapters' | 'ending'>

export function standardPack(source: StandardSources) {
  return (index: ContentIndex): ExpeditionPack => {
    const { groups, familyBySpecies, byNumber, growth, chipLevels } = resolveRoster(
      { ...standardRoster, ...archivedRoster },
      index,
      source.baseGroups,
      source.communityGroups,
    )
    function species(n: number) {
      const key = byNumber.get(n)
      if (!key) throw Error('Missing expedition species: ' + n)
      return key
    }
    function family(n: number) {
      const group = familyBySpecies.get(species(n))
      if (!group) throw Error('Unregistered species: ' + n)
      return group
    }
    const site = ([n, location]: Site) => ({ location, species: species(n) })
    const resolved = resolveHabitats(byNumber)
    const regions = resolved.map(h => ({
      id: h.id,
      name: h.name,
      crossings: h.crossings ? [...h.crossings] : undefined,
      exits: h.exits ? [...h.exits] : undefined,
      common: h.common.map(site),
      uncommon: h.uncommon.map(site),
      leaders: h.leaders.map(site),
      trial: h.trial ? site(h.trial) : undefined,
    }))
    const northern = resolved.filter(r => r.exits)
    const roster = [
      ...new Set(northern.flatMap(r => [...r.common, ...r.uncommon, ...r.leaders].map(([n]) => family(n)))),
    ]
    const stars = starShadows.map(family)
    const requirements = new Map<string, NonNullable<Family['finale']>>([
      [family(503), { required: stars, roster: stars, minimum: stars.length }],
      [family(1000), { required: northern.map(h => family(h.trial![0])), roster, minimum: roster.length }],
      [
        family(496),
        { required: sins.map(([n]) => family(n)), roster: sins.map(([n]) => family(n)), minimum: sins.length },
      ],
    ])
    const eggs = readEggPools(source.eggPools)
    const recruitFirst = new Set([90, 234, 440, 448, 451, 625].map(family))
    const costs = readDepartureCosts(source.departureCosts)
    const families: Family[] = groups.map(({ id, species }) => {
      const [starter] = species
      const hidden = [
        ...new Set(
          species.flatMap(s =>
            index
              .getSpecies(s)
              .learnable_skills.filter(m => m.hidden)
              .map(m => m.skill_id),
          ),
        ),
      ]
      const finale = requirements.get(id)
      const eventRecruit = recruitFirst.has(id)
      // Keep prior discounts and targeted eggs readable without adding a draw or departure entry.
      const archived = Object.hasOwn(archivedRoster, id)
      const cost = archived ? 8 : costs.take(starter)
      return {
        id,
        starter,
        cost,
        ...(archived && { archived: true as const }),
        discounts: [
          { price: 5, cost: cost - 1 },
          { price: 10, cost: Math.max(0.5, cost - 2) },
        ],
        ...hiddenTiers(index, hidden),
        ...(eventRecruit && { recruitFirst: true as const }),
        egg: archived ? { tier: 'epic', weight: 1, candy: 5, requiresCollection: true } : eggs.take(starter),
        finale,
      }
    })
    costs.assertComplete()
    eggs.assertComplete()
    const world: WorldDefinition = {
      revision: 'standard-route-1',
      origins: ['grass', 'water', 'fire'],
      regions,
      ...standardProgression,
      growth,
      budget: 10,
      invitations: [...guardians, ...sins].map(site),
      stories: stories.map(({ background: _scene, ...s }) => ({
        ...s,
        rare: s.rare.map(site),
        guards: s.guards.map(([n]) => species(n)),
        final: site(s.final),
      })),
    }
    return {
      fusions: standardFusions,
      experienceYields: new Map(
        [...byNumber].flatMap(([num, key]) => {
          const entry = originalExperience[num]
          return entry ? [[key, entry[0]] as const] : []
        }),
      ),
      groups,
      config: { revision: 'standard-families-1', natures: source.natures, families },
      world,
      nameOf: source.speciesName,
      markNameOf: source.markName,
      chipLevels,
      events: standardEvents(chipLevels, familyBySpecies),
      companions: standardCompanions,
      trials: installedTrials(index, familyBySpecies.keys()),
    }
  }
}
