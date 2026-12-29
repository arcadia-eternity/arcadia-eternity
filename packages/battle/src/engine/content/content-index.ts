import type { ContentPrototypeData } from './definition-catalog'
import {
  readSkillParameterCatalog,
  validateElementReferences,
  readEnhancementStages,
  readNatureCatalog,
} from '@arcadia-eternity/const'
import { freezeContent } from './immutable'
import { validateMultihit } from '../multihit'
import { validateMarkConfigCounts } from '../numericDomain'
import {
  normalizeBehaviorDefinitions,
  normalizeBehaviorUses,
  validateBehaviorMetadata,
  validateBehaviorContract,
} from './behaviors'
import { MarkSchema, requirePetMark } from './schema/mark'
import { SkillSchema } from './schema/skill'
import { SpeciesSchema } from './schema/species'

/** Read-only data and reference validation. This index cannot create players, effects or battles. */
export function createContentIndex(
  data: ContentPrototypeData,
  revision: string,
  options: {
    readonly dualElements?: boolean
    readonly effectIds?: readonly string[]
    readonly templates?: readonly unknown[]
  } = {},
) {
  const templates = normalizeBehaviorDefinitions(options.templates ?? [])
  const definitions = normalizeBehaviorDefinitions([...templates, ...(data.behaviors ?? [])])
  const contracts = new Map(templates.map(definition => [definition.implementation.exportId, definition]))
  const index = <T extends { id: string }>(values: readonly unknown[], kind: string, parse: (raw: unknown) => T) => {
    if (!Array.isArray(values)) throw new Error(`Content ${kind} must be an array`)
    const result = new Map<string, T>()
    for (const raw of values) {
      const value = freezeContent(parse(structuredClone(raw)))
      if (result.has(value.id)) throw new Error(`Duplicate content ${kind}: ${value.id}`)
      result.set(value.id, value)
    }
    return result
  }
  readSkillParameterCatalog({ ...data, behaviors: definitions })
  validateElementReferences(data)
  const stages = new Map(readEnhancementStages(data.enhancements).map(entry => [entry.id, freezeContent(entry)]))
  const natures = new Map(readNatureCatalog(data.natures).map(entry => [entry.id, freezeContent(entry)]))
  const marks = index(data.marks, 'mark', raw => {
    const mark = MarkSchema.parse(raw)
    validateMarkConfigCounts(mark.config, `Mark ${mark.id}.config`, '.')
    return mark
  })
  const skills = index(data.skills, 'skill', raw => {
    const skill = SkillSchema.parse(raw)
    if (skill.multihit !== undefined) validateMultihit(skill.multihit, `Skill ${skill.id}.multihit`)
    return skill
  })
  const species = index(data.species, 'species', raw => SpeciesSchema.parse(raw))
  const required = <T>(items: ReadonlyMap<string, T>, kind: string, id: string): T => {
    const value = items.get(id)
    if (!value) throw new Error(`Unknown content ${kind}: ${id}`)
    return value
  }
  const references = { marks: new Set(marks.keys()), skills: new Set(skills.keys()) }
  const effectIds = new Set(options.effectIds)
  const behaviorIds: string[] = []
  for (const [kind, entries] of [
    ['petMark', marks],
    ['skill', skills],
  ] as const)
    for (const entry of entries.values()) {
      const owner = { kind, id: entry.id }
      const uses = normalizeBehaviorUses(entry.behaviors ?? [], owner)
      for (const use of uses) {
        const prepared = validateBehaviorMetadata(definitions, use, { owner, references })
        const contract = contracts.get(prepared.definition.implementation.exportId)
        if (contract) validateBehaviorContract(prepared.definition, contract, owner, use.useId)
        behaviorIds.push(prepared.effectId)
      }
      for (const id of entry.effect ?? []) {
        if (id.startsWith('ae:behavior:') || !effectIds.has(id))
          throw new Error(`Unknown or directly referenced behavior effect: ${id} on ${entry.id}`)
      }
    }
  for (const entry of species.values()) {
    for (const skill of entry.inheritance?.skills ?? []) required(skills, 'skill', skill)
    for (const skill of entry.learnable_skills) required(skills, 'skill', skill.skill_id)
    for (const field of ['ability', 'emblem'] as const)
      for (const [i, id] of entry[field].entries())
        requirePetMark(required(marks, 'mark', id), `Species ${entry.id}.${field}[${i}]`)
  }
  return Object.freeze({
    revision,
    dualElements: options.dualElements === true,
    effectIds: Object.freeze([...new Set([...effectIds, ...behaviorIds])]),
    marks: Object.freeze([...marks.values()]),
    skills: Object.freeze([...skills.values()]),
    species: Object.freeze([...species.values()]),
    getEnhancement: (id: string) => required(stages, 'enhancement', id),
    getNature: (id: string) => required(natures, 'nature', id),
    getMark: (id: string) => required(marks, 'mark', id),
    getSkill: (id: string) => required(skills, 'skill', id),
    getSpecies: (id: string) => required(species, 'species', id),
  })
}
export type ContentIndex = ReturnType<typeof createContentIndex>
