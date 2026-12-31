import type { FusionRule } from '@arcadia-eternity/expedition-assets/battle/run/fusions'
export type { FusionRule } from '@arcadia-eternity/expedition-assets/battle/run/fusions'
import type { SkillTrial } from './profile/trials'
import { registerCompanions, type Companion } from './run/companions'
import { registerEvents, type RoadEvent } from './world/events'
import { compileWorld, type WorldDefinition } from './world/registry'
import type { RewardCatalog } from './rewards/catalog'
import { standardRewards } from './rewards/standard'
import type { Profile } from './profile/profile'
import { Category, sha256Hex } from '@arcadia-eternity/const'
import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import { z } from 'zod'
import { id, tier } from './profile/eggs'

const ids = z.array(id).refine(values => new Set(values).size === values.length)
const definition = z.strictObject({
  id: id.regex(/^[a-z][a-z0-9_.:-]*$/).refine(s => !Object.hasOwn(Object.prototype, s)),
  starter: id,
  cost: z.number().positive(),
  discounts: z.array(z.strictObject({ price: z.int().positive(), cost: z.number().positive() })),
  common: ids,
  rare: ids,
  trial: ids,
  archived: z.literal(true).optional(),
  recruitFirst: z.literal(true).optional(),
  finale: z.strictObject({ required: ids, roster: ids, minimum: z.int().positive() }).optional(),
  egg: z
    .strictObject({
      tier,
      requiresCollection: z.literal(true).optional(),
      weight: z.int().positive(),
      candy: z.int().positive(),
    })
    .optional(),
})
export type Family = z.infer<typeof definition>
const groupsSchema = z.array(z.object({ id, species: ids, branches: ids.optional() }))
export function registerExpedition(
  index: ContentIndex,
  groups: unknown,
  input: unknown,
  rewards: RewardCatalog = standardRewards,
  definitionInput?: WorldDefinition,
  nameOf: (key: string) => string = key => key,
  events: readonly RoadEvent[] = [],
  companions: readonly Companion[] = [],
  trials: ReadonlyMap<string, SkillTrial> = new Map(),
  experienceYields?: ReadonlyMap<string, number>,
  fusionRules: readonly FusionRule[] = [],
) {
  const rules = new Map(trials)
  for (const [key, rule] of rules) {
    index.getSkill(key)
    if ((!rule.hint && !rule.original?.size) || typeof rule.accepts !== 'function') throw Error('Invalid trial ' + key)
  }
  const config = z.strictObject({ revision: id, natures: ids, families: z.array(definition) }).parse(input)
  if (!config.natures.length) throw Error('Missing natures')
  const regular: string[] = []
  const doubleBoost: string[] = []
  for (const n of config.natures) {
    const boosts = Object.values(index.getNature(n).multipliers).filter(value => value > 1).length
    if (boosts >= 2) doubleBoost.push(n)
    else regular.push(n)
  }
  const source = new Map<string, string[]>()
  const branches = new Map<string, readonly string[]>()
  for (const group of groupsSchema.parse(groups)) {
    if (source.has(group.id)) throw Error('Duplicate family: ' + group.id)
    source.set(group.id, group.species)
    if (group.branches) branches.set(group.id, Object.freeze(group.branches))
  }
  const byId = new Map<string, Family>(),
    bySpecies = new Map<string, Family>()
  // Only forked families restrict inherited moves. Linear lines keep the starter pool.
  const restricted = new Map<string, Map<string, readonly string[]>>()
  for (const family of config.families) {
    const species = source.get(family.id)
    if (!species?.includes(family.starter) || byId.has(family.id) || index.getSpecies(family.starter).battleOnly)
      throw Error('Invalid starter family: ' + family.id)
    const hidden = new Set<string>()
    for (const member of species) {
      const record = index.getSpecies(member)
      if (record.battleOnly) continue
      if (bySpecies.has(member)) throw Error('Ambiguous family: ' + member)
      bySpecies.set(member, family)
      for (const skill of record.learnable_skills) if (skill.hidden) hidden.add(skill.skill_id)
    }
    const ends = branches.get(family.id)
    if (ends) {
      if (!ends.length || ends.some(form => bySpecies.get(form) !== family || form === family.starter))
        throw Error('Invalid branch forms: ' + family.id)
      restricted.set(family.id, new Map())
    }
    for (const skill of [...family.common, ...family.rare, ...family.trial]) {
      if (!hidden.delete(skill)) throw Error('Invalid or duplicated hidden move: ' + skill)
      if (ends) {
        const team = rules.get(skill)?.teamForms
        const users = ends.filter(
          form =>
            team?.includes(form) || index.getSpecies(form).learnable_skills.some(m => m.hidden && m.skill_id === skill),
        )
        if (!users.length) throw Error('Missing branch learner: ' + skill)
        restricted.get(family.id)!.set(skill, Object.freeze(users))
      }
    }
    if (family.rare.length && !family.common.length) throw Error('Missing regular hidden moves')
    for (const [i, discount] of family.discounts.entries())
      if (discount.cost >= (i ? family.discounts[i - 1].cost : family.cost)) throw Error('Invalid discount')
    for (const list of [family.common, family.rare, family.trial, family.discounts]) Object.freeze(list)
    for (const discount of family.discounts) Object.freeze(discount)
    const firstFromEgg = family.egg && !family.egg.requiresCollection
    if (family.recruitFirst && (firstFromEgg || family.finale)) throw Error('Conflicting first recruitment sources')
    if (family.finale) {
      const gate = family.finale
      if (firstFromEgg || !gate.required.length || gate.minimum > gate.roster.length) throw Error('Invalid finale gate')
      Object.freeze(gate.required)
      Object.freeze(gate.roster)
      Object.freeze(gate)
    }
    if (family.egg) Object.freeze(family.egg)
    byId.set(family.id, Object.freeze(family))
  }
  function family(key: string) {
    const value = byId.get(key)
    if (!value) throw Error('Unknown family: ' + key)
    return value
  }
  for (const f of byId.values())
    if (f.finale) {
      for (const key of [...f.finale.roster, ...f.finale.required]) {
        if (family(key).finale) throw Error('Circular finale gate')
      }
    }
  function canCapture(f: Family, p: Profile, kind: string) {
    if (f.archived) return false
    if (f.recruitFirst) return kind === 'recruit' || (kind === 'wild' && Object.hasOwn(p.collection, f.id))
    const gate = f.finale
    if (!gate) return true
    return (
      kind === 'final' &&
      (!!p.collection[f.id] ||
        (gate.required.every(key => !!p.collection[key]) &&
          gate.roster.filter(key => !!p.collection[key]).length >= gate.minimum))
    )
  }
  const fusions = new Map<string, FusionRule>()
  for (const rule of fusionRules) {
    if (fusions.has(rule.species) || rule.partners.some(key => !bySpecies.has(key)) || bySpecies.has(rule.species))
      throw Error('Invalid fusion species: ' + rule.species)
    index.getSpecies(rule.species)
    if (index.getSkill(rule.climax).category !== Category.Climax) throw Error('Invalid fusion climax: ' + rule.climax)
    index.getMark(rule.openingMark)
    if (rule.emblemBonus) {
      for (const id of rule.emblemBonus.required) index.getMark(id)
      index.getMark(rule.emblemBonus.mark)
    }
    fusions.set(rule.species, rule)
  }
  const world = definitionInput ? compileWorld(index, key => bySpecies.get(key), definitionInput, nameOf) : undefined
  const revision = sha256Hex(
    JSON.stringify([
      index.revision,
      rewards.revision,
      config,
      [...bySpecies].map(([species, f]) => [species, f.id]),
      ...(world ? [world.spec] : []),
    ]),
  )
  return {
    world,
    experienceYields,
    fusions: fusions as ReadonlyMap<string, FusionRule>,
    trial: (key: string) => rules.get(key),
    events: registerEvents(events),
    companions: registerCompanions(companions),
    canCapture,
    rewards,
    index,
    revision,
    branchForms: (family: string) => branches.get(family),
    hiddenForms: (family: string, skill: string) => restricted.get(family)?.get(skill),
    canInherit: (species: string, skill: string) =>
      restricted
        .get(bySpecies.get(species)?.id ?? '')
        ?.get(skill)
        ?.includes(species) ?? true,
    formsOf: (family: string): readonly string[] => [...(source.get(family) ?? [])],
    wildNaturePools: { regular: Object.freeze(regular), doubleBoost: Object.freeze(doubleBoost) },
    natures: Object.freeze(config.natures),
    families: Object.freeze(config.families.filter(f => !f.archived)),
    family,
    find: (key: string) => byId.get(key),
    forSpecies: (species: string) => bySpecies.get(species),
  }
}
export type ExpeditionContent = ReturnType<typeof registerExpedition>
