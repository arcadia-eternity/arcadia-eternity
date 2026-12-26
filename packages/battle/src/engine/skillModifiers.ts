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
import type { OperationFilter, SkillParameterRole, SkillEffectParameter } from './content/authoring/contracts'
import { effectHasOperation, normalizeOperation, operationParameters } from './content/authoring/operations'
import { effectiveEffects } from './effect'
import { isEffectRole } from './content/authoring/parameter-roles'
import { compiledParameters } from './content/authoring/parameters'
import {
  acceptsMarkParameterRole,
  effectHasRelation,
  effectRelations,
  matchesRelation,
} from './content/authoring/mark-relations'
import type { BaseSkill, SkillInstance } from './skill'
import type { BaseMark, MarkInstance } from './mark'

export interface SkillModifierFilter {
  readonly baseId?: string | readonly string[]
  readonly tag?: string
  readonly element?: Element
  readonly category?: `${Category}`
  readonly exceptCategory?: `${Category}`
  readonly hasOperation?: OperationFilter
  readonly markRelation?: MarkRelationFilter
}

export interface SkillParameterModifierFilter extends SkillModifierFilter {
  readonly role: SkillParameterRole
  readonly ofOperation?: OperationFilter
}

export type EffectParameterModifierFilter =
  | ({ readonly kind: 'skill' } & SkillParameterModifierFilter)
  | ({ readonly kind: 'mark' } & Pick<
      SkillParameterModifierFilter,
      'role' | 'baseId' | 'tag' | 'hasOperation' | 'ofOperation' | 'markRelation'
    >)

export function normalizeEffectParameterFilter(input: EffectParameterModifierFilter): EffectParameterModifierFilter {
  if (input?.kind !== 'skill' && input?.kind !== 'mark') throw new Error('Invalid parameter source')
  const { kind, ...fields } = input
  if (kind === 'mark' && ('element' in fields || 'category' in fields || 'exceptCategory' in fields))
    throw new Error('Skill attributes cannot filter marks')
  const normalized = normalizeSkillParameterFilter(fields)
  const { baseId, tag, role, hasOperation, ofOperation, markRelation } = normalized
  return Object.freeze(
    kind === 'mark' ? { kind, baseId, tag, role, hasOperation, ofOperation, markRelation } : { kind, ...normalized },
  )
}

function validId(input: unknown): input is string {
  return typeof input === 'string' && !!input.trim()
}

export function normalizeSkillFilter(input: SkillModifierFilter): SkillModifierFilter {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid skill filter')
  const { baseId, tag, element, category, exceptCategory, hasOperation, markRelation } = input
  const fields = ['baseId', 'tag', 'element', 'category', 'exceptCategory', 'hasOperation', 'markRelation']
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
    hasOperation: hasOperation === undefined ? undefined : normalizeOperation(hasOperation),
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
  const { role, ofOperation, ...skill } = input
  const filter = normalizeSkillFilter(skill)
  if (!isEffectRole(role) && !acceptsMarkParameterRole(role, filter.markRelation?.operation))
    throw new Error('Invalid skill parameter role')
  return Object.freeze({
    ...filter,
    role,
    ofOperation: ofOperation === undefined ? undefined : normalizeOperation(ofOperation),
  })
}

function matchesSource(skill: SkillInstance | MarkInstance, filter: SkillModifierFilter) {
  const { baseId, tag, element, category, exceptCategory, hasOperation } = filter
  if (baseId && !(typeof baseId === 'string' ? baseId === skill.baseId : baseId.includes(skill.baseId))) return false
  if (tag && !skill.tags.includes(tag)) return false
  if ('category' in skill) {
    if (element && skill.element !== element) return false
    if (category && skill.category !== category) return false
    if (exceptCategory && skill.category === exceptCategory) return false
  }
  return !hasOperation || effectiveEffects(skill).some(effect => effectHasOperation(effect, hasOperation))
}

export function* parameterEntries(
  source: BaseSkill | SkillInstance | BaseMark | MarkInstance,
  role?: SkillParameterRole,
  relation?: MarkRelationFilter,
  ofOperation?: OperationFilter,
): Generator<SkillEffectParameter> {
  const base = 'base' in source ? source.base : source
  const effects = effectiveEffects(source)
  if (role && isEffectRole(role) && relation && !effects.some(effect => effectHasRelation(effect, base, relation)))
    return
  for (const effect of effects) {
    if (!relation || (role && isEffectRole(role))) {
      if (ofOperation) {
        yield* operationParameters(effect, ofOperation, role)
        continue
      }
      for (const entry of compiledParameters.get(effect)?.descriptions ?? [])
        if (!role || entry.roles?.includes(role)) yield entry
    }
    if (role && isEffectRole(role)) continue
    if (!role && !relation) continue
    const selected = ofOperation && new Set(operationParameters(effect, ofOperation, role))
    for (const row of effectRelations(effect, base)) {
      if (relation && !matchesRelation(base, row, relation)) continue
      const entries = role ? (row.parameters[role] ?? []) : Object.values(row.parameters).flat()
      for (const entry of entries) if (!selected || selected.has(entry)) yield entry
    }
  }
}

export function matchesEffectParameter(source: SkillInstance | MarkInstance, address: string, rule: ConfigModifier) {
  const filter = rule.parameterFilter ?? rule.skillFilter
  if (!filter || !('role' in filter)) return false
  if (('kind' in filter ? filter.kind : 'skill') !== ('category' in source ? 'skill' : 'mark')) return false
  if (!matchesSource(source, filter)) return false
  for (const entry of parameterEntries(source, filter.role, filter.markRelation, filter.ofOperation))
    if (entry.address === address && entry.operations.includes(rule.type)) return true
  return false
}

const attributes = new WeakMap<ConfigModifier, Modifier>()
const targetPreview = 'rage:target-preview'

// A mark on the opposing lead can preview a discount for selection. The skill's
// BeforeUseSkillCheck effect decides the actual discount against its resolved target.
export function appliesToCastCost(modifier: Modifier) {
  return !modifier.source?.tags.includes(targetPreview)
}

export function matchingSkillModifiers(skill: SkillInstance, attribute: string): Modifier[] {
  const side = skill.owner?.owner
  const battle = side?.battle
  const config = battle?.configSystem
  const matches: Modifier[] = []
  if (!side || !battle || !config) return matches
  for (const rule of config.scopedRules(`skillAttribute:${attribute}`, skill.owner ?? undefined)) {
    if (!rule.skillFilter || !matchesSource(skill, rule.skillFilter)) continue
    const source = rule.source
    if (
      side.doubles &&
      attribute === 'rage' &&
      source &&
      'tags' in source &&
      source.tags.includes(targetPreview) &&
      source.owner !== battle.getOpponent(side).activePet
    )
      continue
    const { markRelation } = rule.skillFilter
    if (markRelation) {
      const matches = (effect: object) => effectHasRelation(effect, skill.base, markRelation)
      if (!effectiveEffects(skill).some(matches)) continue
    }
    let modifier = attributes.get(rule)
    if (!modifier) {
      const { type, id, priority } = rule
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
