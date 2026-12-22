import { originalExperience } from './originalExperience.generated'
import type { Run } from '../run/state'
import { z } from 'zod'
import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import type { ExpeditionPack } from '../assembly'
import type { Family } from '../content'
import { id } from '../profile/eggs'
import type { WorldDefinition } from '../world/registry'
import { breaks } from '../world/registry'
import { naturalGrowth } from './chips'
import { hiddenTiers, installedTrials } from './trials'
import { standardCompanions } from './companions'
import { standardEvents } from './events'
import { habitats, resolveHabitats, type Site } from './habitats'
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

const baseMetadata = z.object({
  groups: z.array(z.object({ id, species: z.array(id).min(1) })),
  relations: z.array(
    z.discriminatedUnion('kind', [
      z.object({ from: id, to: id, kind: z.literal('evolution'), level: z.number().int().positive() }),
      z.object({ from: id, to: id, kind: z.literal('branch') }),
    ]),
  ),
})
export interface StandardSources {
  baseGroups: unknown
  purgatoryGroups: unknown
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

const extensions = [
  { namespace: 'expedition-phantom', lines: [[2561]] },
  { namespace: 'joseph-community', lines: [[1000]] },
  { namespace: 'northern-spirit-beasts-community', lines: [[301], [302], [303], [304], [305], [306], [307]] },
  { namespace: 'southern-soul-beasts-community', lines: [[739], [740], [741]] },
  {
    namespace: 'seven-purgatories-community',
    lines: sins.map(([last]) => [last - 2, last - 1, last]),
  },
]

// Resolve dex numbers only within the declaring package. Never bind an unrelated pack with a matching number.
export function standardPack(source: StandardSources) {
  return (index: ContentIndex): ExpeditionPack => {
    const metadata = baseMetadata.parse(source.baseGroups)
    const purgatory = baseMetadata.parse(source.purgatoryGroups)
    const levels = new Map(purgatory.relations.filter(r => r.kind === 'evolution').map(r => [r.from, r]))
    const byNumber = new Map<number, string>()
    const extensionNumbers = new Map<number, string>()
    for (const e of extensions) for (const n of e.lines.flat()) extensionNumbers.set(n, e.namespace)
    for (const s of index.species) {
      const ns = s.id.includes(':') ? s.id.split(':')[0] : undefined
      if (s.num === undefined || extensionNumbers.get(s.num) !== ns) continue
      if (byNumber.has(s.num)) throw Error('Ambiguous species: ' + s.num)
      byNumber.set(s.num, s.id)
    }
    function species(n: number) {
      const key = byNumber.get(n)
      if (!key) throw Error('Missing expedition species ' + n + ' in ' + (extensionNumbers.get(n) ?? 'base'))
      return key
    }

    // A content group can be a separate authoring unit within one acquisition line (e.g. 伊特).
    const evolution = metadata.relations.filter(r => r.kind === 'evolution')
    const branches = new Map(metadata.relations.filter(r => r.kind === 'branch').map(r => [r.from, r.to]))
    const chipLevels = new Map(
      evolution.filter(e => e.from !== 'pet_yite' || branches.get(e.to) === e.from).map(e => [e.to, e] as const),
    )
    const incoming = new Map<string, string>()
    for (const { from, to } of evolution) {
      if (incoming.has(to)) throw Error('Ambiguous predecessor: ' + to)
      incoming.set(to, from)
    }
    const baseFamilies = new Map(metadata.groups.flatMap(g => g.species.map(k => [k, g.id] as const)))
    const lines = new Map<string, string[]>()
    const familyBySpecies = new Map<string, string>()
    function append(family: string, key: string) {
      if (familyBySpecies.has(key)) throw Error('Duplicate acquisition line: ' + key)
      const forms = lines.get(family) ?? []
      forms.push(key)
      lines.set(family, forms)
      familyBySpecies.set(key, family)
    }
    for (const g of metadata.groups)
      for (const key of g.species) {
        if (index.getSpecies(key).battleOnly) continue
        // Only an explicit branch pairs separate authoring groups. A stray
        // one-way edge must never silently merge collection or candy records.
        const parent = incoming.get(key)
        const root = branches.get(key)
        if (root && root !== parent) throw Error('Inconsistent branch: ' + key)
        if (parent && !root && baseFamilies.get(parent) !== g.id)
          throw Error('Evolution crosses collection groups: ' + key)
        const family = root ? baseFamilies.get(root) : g.id
        if (!family) throw Error('Missing family root: ' + key)
        append(family, key)
      }
    for (const ext of extensions)
      for (const line of ext.lines) {
        const family = species(line[0]).replace(':pet_', ':')
        for (const [i, n] of line.entries()) {
          append(family, species(n))
          if (i > 0) {
            const from = species(line[i - 1]),
              to = species(n)
            incoming.set(to, from)
            const edge = levels.get(from.slice(ext.namespace.length + 1))
            if (ext.namespace !== 'seven-purgatories-community' || !edge || ext.namespace + ':' + edge.to !== to)
              throw Error('Missing community evolution level: ' + from + ' -> ' + to)
            evolution.push({ from, to, kind: 'evolution', level: edge.level })
          }
        }
      }
    const groups = Array.from(lines, ([id, species]) => ({ id, species }))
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
      exits: h.exits ? [...h.exits] : undefined,
      common: h.common.map(site),
      uncommon: h.uncommon.map(site),
      leaders: h.leaders.map(site),
      trial: h.trial ? site(h.trial) : undefined,
    }))
    // Ordinary level evolutions only. Branch choices require a separate unlock.
    const forks = new Set(branches.values())
    const growth = naturalGrowth(
      evolution
        .filter(r => !forks.has(r.from) && familyBySpecies.has(r.to) && familyBySpecies.has(r.from))
        .map(({ from, to, level }) => ({ from, to, level })),
    )
    const northern = resolved.filter(r => r.exits)
    const roster = [
      ...new Set(northern.flatMap(r => [...r.common, ...r.uncommon, ...r.leaders].map(([n]) => family(n)))),
    ]
    const requirements = new Map<string, NonNullable<Family['finale']>>([
      [family(1000), { required: northern.map(h => family(h.trial![0])), roster, minimum: roster.length }],
      [
        family(496),
        { required: sins.map(([n]) => family(n)), roster: sins.map(([n]) => family(n)), minimum: sins.length },
      ],
    ])
    const leaders = new Set(resolved.flatMap(r => r.leaders.map(([n]) => family(n))))
    const rare = new Set(resolved.flatMap(r => r.uncommon.map(([n]) => family(n))))
    const trials = new Set(resolved.flatMap(h => (h.trial ? [family(h.trial[0])] : [])))
    const invited = new Set([...guardians, ...sins].map(([n]) => family(n)))
    invited.add(family(2561))
    const legendary = new Set([90, 234, 349].map(family))
    const recruitFirst = new Set([90, 234].map(family))
    const special = new Set([1, 4, 7].map(family))
    const families: Family[] = groups.map(({ id, species }) => {
      const starter = species.find(s => !incoming.has(s))
      if (!starter) throw Error('Missing starter: ' + id)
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
      const cost = finale
        ? 10
        : trials.has(id) || legendary.has(id)
          ? 7
          : invited.has(id)
            ? 5
            : leaders.has(id)
              ? 4
              : special.has(id)
                ? 3
                : 2
      const tier = special.has(id)
        ? 'special'
        : legendary.has(id)
          ? 'legendary'
          : leaders.has(id)
            ? 'epic'
            : rare.has(id)
              ? 'rare'
              : 'common'
      return {
        id,
        starter,
        cost,
        discounts: [
          { price: 5, cost: cost - 1 },
          { price: 10, cost: Math.max(0.5, cost - 2) },
        ],
        ...hiddenTiers(index, hidden),
        ...(eventRecruit && { recruitFirst: true as const }),
        egg: finale || trials.has(id) || invited.has(id) || eventRecruit ? undefined : { tier, weight: 1, candy: 5 },
        finale,
      }
    })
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
      trials: installedTrials(index),
    }
  }
}
