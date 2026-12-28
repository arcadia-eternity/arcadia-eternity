import { z } from 'zod'
import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import { id } from '../profile/eggs'
import { naturalGrowth } from './chips'

const baseMetadata = z.object({
  groups: z.array(z.object({ id, species: z.array(id).min(1) })),
  relations: z.array(
    z.discriminatedUnion('kind', [
      z.object({ from: id, to: id, kind: z.literal('evolution'), level: z.number().int().positive() }),
      z.object({ from: id, to: id, kind: z.literal('branch') }),
    ]),
  ),
})

// Only the expedition roster can claim a dex number, including optional habitat replacements.
export function resolveRoster(
  roster: Readonly<Record<string, readonly string[]>>,
  index: Pick<ContentIndex, 'getSpecies'>,
  baseGroups: unknown,
  communityGroups: unknown,
) {
  const base = baseMetadata.parse(baseGroups)
  const extensions = z.record(id, baseMetadata).parse(communityGroups)
  const groups = Object.entries(roster).map(([id, species]) => ({ id, species }))
  const familyBySpecies = new Map<string, string>()
  const byNumber = new Map<number, string>()
  for (const group of groups) {
    for (const key of group.species) {
      if (familyBySpecies.has(key)) throw Error('Duplicate acquisition line: ' + key)
      const { num, battleOnly } = index.getSpecies(key)
      if (battleOnly || num === undefined) throw Error('Invalid expedition species: ' + key)
      if (byNumber.has(num)) throw Error('Ambiguous species: ' + num)
      byNumber.set(num, key)
      familyBySpecies.set(key, group.id)
    }
  }

  const relations = [
    ...base.relations,
    ...Object.entries(extensions).flatMap(([namespace, group]) =>
      group.relations.map(r => ({ ...r, from: namespace + ':' + r.from, to: namespace + ':' + r.to })),
    ),
  ].filter(r => familyBySpecies.has(r.from) && familyBySpecies.has(r.to))
  const evolution = relations.filter(r => r.kind === 'evolution')
  const branches = new Map(relations.filter(r => r.kind === 'branch').map(r => [r.from, r.to]))
  const incoming = new Map<string, string>()
  for (const { from, to } of evolution) {
    if (incoming.has(to)) throw Error('Ambiguous predecessor: ' + to)
    if (familyBySpecies.get(from) !== familyBySpecies.get(to)) throw Error('Evolution crosses collection groups: ' + to)
    incoming.set(to, from)
  }
  // Only an explicit branch may share a collection across base authoring groups (e.g. 伊特).
  const baseFamilies = new Map(base.groups.flatMap(g => g.species.map(k => [k, g.id] as const)))
  for (const group of groups) {
    const [starter] = group.species
    if (!starter || incoming.has(starter)) throw Error('Invalid starter: ' + group.id)
    for (const key of group.species) {
      const root = branches.get(key)
      if (root && root !== incoming.get(key)) throw Error('Inconsistent branch: ' + key)
      if (!key.includes(':') && (baseFamilies.get(root ?? key) !== group.id || !baseFamilies.has(key)))
        throw Error('Missing or inconsistent base group: ' + key)
      if (key !== starter && !incoming.has(key)) throw Error('Missing expedition evolution: ' + key)
    }
  }
  const forks = new Set(branches.values())
  // Count final forms before chip evolutions are removed from natural growth.
  const parents = new Set(evolution.map(edge => edge.from))
  const lines = groups.map(group => {
    const { species } = group
    const ends = species.filter(key => !parents.has(key))
    return ends.length > 1 || species.some(key => forks.has(key)) ? { ...group, branches: ends } : group
  })
  const growth = naturalGrowth(
    evolution.filter(r => !forks.has(r.from)).map(({ from, to, level }) => ({ from, to, level })),
  )
  const chipLevels = new Map(
    evolution.filter(e => e.from !== 'pet_yite' || branches.get(e.to) === e.from).map(e => [e.to, e] as const),
  )
  return { groups: lines, familyBySpecies, byNumber, growth, chipLevels }
}
