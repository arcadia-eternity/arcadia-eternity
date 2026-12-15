import {
  Category,
  markRelationTypes,
  markTargets,
  normalizeMarkSelection,
  type Element,
  type MarkRelationFilter,
} from '@arcadia-eternity/const'
import { DurationType, Modifier } from './attributeSystem'
import { ConfigModifierType, type ConfigModifier } from './config'
import type { SkillParameterRole, SkillMarkRelation } from './content/authoring/contracts'
import { isEffectRole } from './content/authoring/parameter-inputs'
import { compiledParameters } from './content/authoring/parameters'
import { acceptsMarkParameterRole, effectHasRelation } from './content/authoring/mark-relations'
import type { SkillInstance } from './skill'

export interface SkillModifierFilter {
  readonly baseId?: string | readonly string[]
  readonly tag?: string
  readonly element?: Element
  readonly category?: `${Category}`
  readonly exceptCategory?: `${Category}`
  readonly markRelation?: MarkRelationFilter
}

export interface SkillParameterModifierFilter extends SkillModifierFilter {
  readonly role: SkillParameterRole
}

function validId(input: unknown): input is string {
  return typeof input === 'string' && !!input.trim()
}

export function normalizeSkillFilter(input: SkillModifierFilter): SkillModifierFilter {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid skill filter')
  const { baseId, tag, element, category, exceptCategory, markRelation } = input
  const fields = ['baseId', 'tag', 'element', 'category', 'exceptCategory', 'markRelation']
  if (Object.keys(input).some(key => !fields.includes(key))) throw new Error('Unknown skill filter')
  const ids = typeof baseId === 'string' ? [baseId] : baseId
  if (ids !== undefined && (!Array.isArray(ids) || !ids.length || !ids.every(validId)))
    throw new Error('Invalid skill IDs')
  for (const value of [tag, element]) {
    if (value !== undefined && !validId(value)) throw new Error('Invalid skill tag or element')
  }
  for (const value of [category, exceptCategory]) {
    if (value !== undefined && !Object.hasOwn(Category, value)) throw new Error('Invalid skill category')
  }
  if (markRelation !== undefined) {
    if (!markRelation || typeof markRelation !== 'object' || Array.isArray(markRelation))
      throw new Error('Invalid skill mark relation')
    const { operation, from, target, markId } = markRelation
    if (
      Object.keys(markRelation).some(key => !['operation', 'from', 'target', 'markId', 'mark'].includes(key)) ||
      (operation !== undefined && !Object.hasOwn(markRelationTypes, operation)) ||
      (from !== undefined && (!markTargets.includes(from) || (operation !== undefined && operation !== 'transfer'))) ||
      (target !== undefined && !markTargets.includes(target)) ||
      (markId !== undefined && !validId(markId))
    )
      throw new Error('Invalid skill mark relation')
  }
  return Object.freeze({
    baseId: ids && Object.freeze([...ids]),
    tag,
    element,
    category,
    exceptCategory,
    markRelation:
      markRelation &&
      Object.freeze({
        ...markRelation,
        ...(markRelation.mark !== undefined && { mark: normalizeMarkSelection(markRelation.mark) }),
      }),
  })
}

export function normalizeSkillParameterFilter(input: SkillParameterModifierFilter): SkillParameterModifierFilter {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid skill parameter filter')
  const { role, ...skill } = input
  const filter = normalizeSkillFilter(skill)
  if (!isEffectRole(role) && !acceptsMarkParameterRole(role, filter.markRelation?.operation))
    throw new Error('Invalid skill parameter role')
  return Object.freeze({ ...filter, role })
}

function matchesSkill(
  skill: SkillInstance,
  filter: SkillModifierFilter,
  accepts?: (row: SkillMarkRelation) => boolean,
) {
  const { baseId, tag, element, category, exceptCategory, markRelation } = filter
  if (baseId && !(typeof baseId === 'string' ? baseId === skill.baseId : baseId.includes(skill.baseId))) return false
  if (tag && !skill.tags.includes(tag)) return false
  if (element && skill.element !== element) return false
  if (category && skill.category !== category) return false
  if (exceptCategory && skill.category === exceptCategory) return false
  if (!markRelation && !accepts) return true
  const matches = (effect: object) => effectHasRelation(effect, skill.base, markRelation ?? {}, accepts)
  return skill.effects.some(matches) || skill.temporaryEffects.some(entry => matches(entry.effect))
}

export function matchesSkillParameter(skill: SkillInstance, address: string, rule: ConfigModifier) {
  const filter = rule.skillFilter
  if (!filter || !('role' in filter)) return false
  const { role } = filter
  if (isEffectRole(role)) {
    if (!matchesSkill(skill, filter)) return false
    const matches = (effect: object) =>
      compiledParameters
        .get(effect)
        ?.descriptions.some(
          entry => entry.address === address && entry.roles?.includes(role) && entry.operations.includes(rule.type),
        )
    return skill.effects.some(matches) || skill.temporaryEffects.some(entry => matches(entry.effect))
  }
  return matchesSkill(
    skill,
    filter,
    row =>
      row.parameters[role]?.some(entry => entry.address === address && entry.operations.includes(rule.type)) ?? false,
  )
}

const attributes = new WeakMap<ConfigModifier, Modifier>()

export function matchingSkillModifiers(skill: SkillInstance, attribute: string): Modifier[] {
  const config = skill.owner?.owner?.battle?.configSystem
  const matches: Modifier[] = []
  if (!config) return matches
  for (const rule of config.scopedRules(`skillAttribute:${attribute}`, skill.owner ?? undefined)) {
    if (!rule.skillFilter || !matchesSkill(skill, rule.skillFilter)) continue
    let modifier = attributes.get(rule)
    if (!modifier) {
      const { type, source, id, priority } = rule
      const value = rule.value.value
      if (
        typeof value !== 'number' ||
        (source && !('baseId' in source)) ||
        (type !== ConfigModifierType.delta &&
          type !== ConfigModifierType.percent &&
          type !== ConfigModifierType.override)
      )
        throw new Error('Invalid skill modifier')
      modifier = new Modifier(DurationType.binding, id, value, type, priority, source)
      attributes.set(rule, modifier)
    }
    matches.push(modifier)
  }
  return matches
}
