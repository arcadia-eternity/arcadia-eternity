import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import { effectiveElements, trainingLimits, maxEquippedSkills } from '@arcadia-eternity/const'
import { z } from 'zod'
import { id } from '../profile/eggs'
import type { Family } from '../content'

const distinct = (s: string[]) => new Set(s).size === s.length
const ids = z.array(id).min(1).refine(distinct)
const site = z.strictObject({ location: id, species: id })
const region = z.strictObject({
  id,
  name: id,
  exits: ids.optional(),
  crossings: ids.optional(),
  common: z.array(site).min(1),
  uncommon: z.array(site),
  leaders: z.array(site).min(1),
  trial: site.optional(),
})
const story = z.strictObject({
  id,
  title: id,
  hint: id,
  warning: id,
  rare: z.array(site).min(2),
  guards: ids,
  guardCount: z.int().min(1).max(6),
  guardSite: id,
  final: site,
  moves: ids.refine(s => s.length <= maxEquippedSkills),
})
const level = z.int().positive().max(trainingLimits.level)
const definition = z.strictObject({
  revision: id,
  origins: ids,
  regions: z.array(region),
  stories: z.array(story).min(1),
  invitations: z.array(site),
  growth: z.array(z.strictObject({ from: id, to: id, level })),
  startLevel: level,
  budget: z.number().positive(),
  training: z.strictObject({
    north: level,
    south: level,
    catchUpGap: z.int().nonnegative(),
    recovery: z.number().min(0).max(1),
  }),
  // Independent tuning per chapter. The last fight uses the local challenge level.
  chapters: z
    .array(z.strictObject({ first: level, last: level, challenge: level, trainers: z.array(z.int().positive()) }))
    .length(6),
  ending: z.tuple([level, level, level, z.union([level, z.literal(105)])]),
})
export type WorldDefinition = z.input<typeof definition>
export type Site = z.output<typeof site>
export const breaks = [0, 10, 20, 30, 40, 48, 56] as const

export function chapterFor(wins: number) {
  const next = breaks.findIndex(start => start > wins)
  return (next < 0 ? breaks.length : next) - 1
}

function unique<T extends { id: string }>(items: T[]) {
  const map = new Map(items.map(i => [i.id, i]))
  if (map.size !== items.length) throw Error('Duplicate route definition')
  return (id: string) => {
    const entry = map.get(id)
    if (!entry) throw Error('Unknown route entry: ' + id)
    return entry
  }
}
function freeze<T>(v: T): T {
  if (v && typeof v === 'object') {
    for (const x of Object.values(v)) freeze(x)
    Object.freeze(v)
  }
  return v
}

export function compileWorld(
  index: ContentIndex,
  family: (id: string) => Family | undefined,
  input: WorldDefinition,
  nameOf: (id: string) => string,
) {
  const spec = freeze(definition.parse(input))
  const region = unique(spec.regions),
    story = unique(spec.stories)
  const names = new Map<string, string>()
  function resolve(key: string) {
    const f = family(key)
    if (!f || index.getSpecies(key).battleOnly) throw Error('Missing route family: ' + key)
    const name = id.parse(nameOf(key))
    names.set(key, name)
    return f
  }
  function sites(entries: Site[]) {
    const pool = new Set<string>()
    for (const entry of entries) {
      const f = resolve(entry.species)
      if (f.finale || pool.has(f.id)) throw Error('Invalid encounter pool: ' + entry.species)
      pool.add(f.id)
    }
  }
  const south = spec.regions.filter(r => !r.exits).map(r => r.id)
  if (south.length < 2) throw Error('Insufficient southern regions')
  for (const area of spec.regions) {
    sites([...area.common, ...area.uncommon])
    sites(area.leaders)
    if (area.trial) sites([area.trial])
    for (const exit of area.exits ?? [])
      if (!region(exit).exits || exit === area.id) throw Error('Invalid northern exit')
  }
  const north = spec.regions.filter(r => r.exits).map(r => r.id)
  const crossings = new Map(spec.regions.map(r => [r.id, new Array<string>()]))
  for (const area of spec.regions) {
    if (area.exits) {
      if (area.crossings) throw Error('Define crossings on the southern side only')
      continue
    }
    for (const key of area.crossings ?? north) {
      if (!region(key).exits) throw Error('Invalid crossing: ' + key)
      crossings.get(key)!.push(area.id)
      crossings.get(area.id)!.push(key)
    }
  }
  for (const origin of spec.origins) if (!region(origin).exits) throw Error('Dead end at origin: ' + origin)
  for (const [i, chapter] of spec.chapters.entries()) {
    const slots = chapter.trainers
    if (
      new Set(slots).size !== slots.length ||
      slots.length > breaks[i + 1] - breaks[i] - 3 ||
      slots.some(n => n >= breaks[i + 1] - breaks[i] - 1) ||
      chapter.first > chapter.last
    )
      throw Error('Invalid chapter schedule')
  }
  sites(spec.invitations)
  for (const s of spec.stories) {
    sites(s.rare)
    for (const guard of s.guards) if (resolve(guard).finale) throw Error('Invalid gatekeeper')
    if (s.guardCount > s.guards.length || !resolve(s.final.species).finale) throw Error('Invalid finale: ' + s.id)
    const learned = index.getSpecies(s.final.species).learnable_skills
    for (const move of s.moves) if (!learned.some(m => m.skill_id === move)) throw Error('Unknown finale move: ' + move)
  }
  const next = new Map<string, { to: string; level: number }>()
  const prior = new Map<string, { from: string; level: number }>()
  for (const edge of spec.growth) {
    if (resolve(edge.from) !== resolve(edge.to) || next.has(edge.from) || prior.has(edge.to))
      throw Error('Invalid evolution edge')
    next.set(edge.from, edge)
    prior.set(edge.to, edge)
  }
  for (const [from, edge] of next)
    if ((next.get(edge.to)?.level ?? Infinity) <= edge.level) throw Error('Cyclic or unordered evolution: ' + from)
  function form(species: string, level: number) {
    let priorForm = prior.get(species)
    while (priorForm && level < priorForm.level) {
      species = priorForm.from
      priorForm = prior.get(species)
    }
    return species
  }
  function name(key: string) {
    if (!names.has(key)) resolve(key)
    return names.get(key)!
  }
  return Object.freeze({
    spec,
    baseStatTotal: (species: string) => Object.values(index.getSpecies(species).baseStats).reduce((a, b) => a + b, 0),
    element: (species: string) => effectiveElements(index.getSpecies(species), index.dualElements)[0],
    region,
    story,
    name,
    form,
    grow(species: string, level: number) {
      let edge = next.get(species)
      while (edge && level >= edge.level) {
        species = edge.to
        edge = next.get(species)
      }
      return species
    },
    crossings: (id: string): readonly string[] => crossings.get(id)!,
    south: Object.freeze(south),
    evolution: (key: string) => next.get(key),
  })
}
export type World = ReturnType<typeof compileWorld>
