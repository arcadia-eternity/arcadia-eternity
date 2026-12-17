import type { Battle } from './battle'
import { ConfigModifierType } from './config'
import type { AddMarkContext, DamageContext, HealContext } from './context'
import type { MarkIds } from './content/authoring/contracts'
import { markIds } from './content/authoring/mark-relations'
import { BaseStatLevelMark, MarkInstanceImpl, type BaseMark, type MarkInstance } from './mark'
import type { MarkOwner } from './markOwner'
import { evaluateEventMagnitude, settleMagnitude } from './modifierMath'
import { requireBattleInteger } from './numericDomain'
import type { Pet } from './pet'
import { SkillInstance } from './skill'

type MarkField = 'duration' | 'stack' | 'maxStacks'
type Participant = { source: 'self'; target?: 'self' } | { source?: 'self'; target: 'self' }
export type MarkModifierFilter = Participant & { markId?: MarkIds; tag?: string }
export type MarkSwitchField = 'transferOnSwitch' | 'keepOnSwitchOut'
export type EventModifierSpec = Participant &
  (
    | { event: 'addMark'; field: MarkField; markId?: MarkIds; tag?: string }
    | { event: 'heal' | 'damage'; field: 'amount'; markId?: never; tag?: never }
    | { event: 'experience'; field: 'amount'; target: 'self'; source?: never; markId?: never; tag?: never }
  )

export interface EventModifierFilter {
  readonly source: boolean
  readonly target: boolean
  readonly ids?: readonly string[]
  readonly tag?: string
}

export function normalizeMarkFilter({ source, target, markId, tag }: MarkModifierFilter) {
  if (
    (!source && !target) ||
    (source !== undefined && source !== 'self') ||
    (target !== undefined && target !== 'self')
  )
    throw new Error('Expected an event source or target scope')
  if (tag !== undefined && (typeof tag !== 'string' || !tag.trim())) throw new Error('Invalid mark tag')
  const ids = markId === undefined ? undefined : Object.freeze([...markIds(markId)])
  if (ids?.length === 0) throw new Error('Expected at least one mark ID')
  return Object.freeze({ source: !!source, target: !!target, ids, tag })
}

export function normalizeEventModifier(spec: EventModifierSpec) {
  const { event, field, markId, tag } = spec
  if (event === 'addMark') {
    if (!['duration', 'stack', 'maxStacks'].includes(field)) throw new Error('Invalid mark application field')
  } else if (
    (event !== 'heal' && event !== 'damage' && event !== 'experience') ||
    (event === 'experience' && (spec.source !== undefined || spec.target !== 'self')) ||
    field !== 'amount' ||
    markId !== undefined ||
    tag !== undefined
  )
    throw new Error('Invalid event modifier field or filter')
  return { event, field, filter: normalizeMarkFilter(spec) }
}

export function eventModifierKey(event: EventModifierSpec['event'], field: EventModifierSpec['field']) {
  return `event:${event}:${field}`
}

export type EventModifierQuery = {
  readonly source?: SkillInstance | MarkOwner
  readonly target?: MarkOwner
} & (
  | { event: 'addMark'; field: MarkField; mark: BaseMark; base?: number }
  | { event: 'heal'; field: 'amount'; base: number }
  | { event: 'experience'; field: 'amount'; target: Pet; source?: never; base: number }
  | { event: 'damage'; field: 'amount'; base: number; skillModifiers?: boolean }
)

function matchingRules(
  battle: Battle,
  key: string,
  source?: SkillInstance | MarkOwner,
  target?: MarkOwner,
  mark?: BaseMark | MarkInstance,
) {
  const outgoing = battle.configSystem.scopedRules(key, source)
  const incoming = battle.configSystem.scopedRules(key, target)
  if (!outgoing.length && !incoming.length) return []
  const candidates = outgoing.filter(
    modifier => modifier.eventFilter?.source && (!modifier.eventFilter.target || incoming.includes(modifier)),
  )
  for (const modifier of incoming) {
    if (modifier.eventFilter?.target && !modifier.eventFilter.source) candidates.push(modifier)
  }
  const id = mark && ('baseId' in mark ? mark.baseId : mark.id)
  return candidates
    .filter(modifier => {
      const { ids, tag } = modifier.eventFilter!
      return (!ids || (id && ids.includes(id))) && (!tag || mark?.tags.includes(tag))
    })
    .sort((left, right) => left.priority - right.priority)
}

export function markSwitchConfig(battle: Battle, mark: MarkInstance) {
  const applier = mark.appliedBy
  const source = applier?.petId ? battle.petMap.get(applier.petId) : applier && battle.getPlayerByID(applier.playerId)
  const read = (field: MarkSwitchField) => {
    const rules = matchingRules(battle, `markSwitch:${field}`, source, mark.owner ?? undefined, mark)
    const rule = rules.at(-1)
    if (!rule) return mark.config[field] ?? false
    const value = rule.value.value
    if (typeof value !== 'boolean' || rule.type !== ConfigModifierType.override)
      throw new Error('Invalid mark switch modifier')
    return value
  }
  return { transferOnSwitch: read('transferOnSwitch'), keepOnSwitchOut: read('keepOnSwitchOut') }
}

export function collectEventTerms(battle: Battle, query: EventModifierQuery) {
  const { event, field, source, target } = query
  const mark = event === 'addMark' ? query.mark : undefined
  if (mark instanceof BaseStatLevelMark || (event === 'damage' && query.skillModifiers === false)) return []
  const terms = []
  for (const modifier of matchingRules(battle, eventModifierKey(event, field), source, target, mark)) {
    const { type, priority } = modifier
    const value = modifier.value.value
    if (
      typeof value !== 'number' ||
      (type !== ConfigModifierType.delta && type !== ConfigModifierType.percent && type !== ConfigModifierType.override)
    )
      throw new Error('Invalid numeric event modifier')
    terms.push({ type, value, priority, sourceId: modifier.source?.id })
  }
  return terms
}

export function previewEventModifiers(battle: Battle, query: EventModifierQuery) {
  if (query.event === 'experience') {
    if (battle.petMap.get(query.target.id) !== query.target) throw new Error('Invalid experience recipient')
    requireBattleInteger(query.base, 'Base experience', 0)
  }
  const modifiers = collectEventTerms(battle, query)
  const base =
    query.event === 'addMark'
      ? (query.base ??
        (query.field === 'stack'
          ? (query.mark.config.defaultStacks ?? query.mark.config.maxStacks)
          : query.mark.config[query.field]))
      : query.base
  if (query.event === 'addMark') {
    if (query.mark instanceof BaseStatLevelMark) return { base, modifiers, value: base }
    const duration = query.field === 'duration'
    requireBattleInteger(base, 'Mark application', duration ? -1 : 0)
    if (!modifiers.length) return { base, modifiers, value: base }
    const override = modifiers.findLast(term => term.type === ConfigModifierType.override)
    if (duration && (override?.value ?? base) === -1) return { base, modifiers, value: -1 }
  }
  const multiplicative = query.event === 'damage' && battle.multiplicativeDamageBonuses
  const value = settleMagnitude(evaluateEventMagnitude(base, modifiers, multiplicative), 'event amount')
  return { base, modifiers, value }
}

export function resolveExperienceGain(battle: Battle, target: Pet, base: number) {
  return previewEventModifiers(battle, { event: 'experience', field: 'amount', target, base }).value
}

export function effectSource(context: AddMarkContext | HealContext) {
  const parent = context.parent
  if (parent.type === 'action') return parent.pet
  const source = parent.source
  const actor = context.type === 'add-mark' ? context.sourceActor : parent.sourceActor
  return source instanceof SkillInstance && source.owner === actor ? source : (actor ?? source.owner ?? undefined)
}

export function damageSource(context: DamageContext) {
  const { skillInstanceId, petId } = context.origin
  const skill =
    context.source instanceof SkillInstance && context.source.id === skillInstanceId
      ? context.source
      : skillInstanceId && context.battle.skillMap.get(skillInstanceId)
  if (skill && skill.owner?.id === petId) return skill
  if (petId) return context.battle.petMap.get(petId)
  return context.source instanceof MarkInstanceImpl ? (context.source.owner ?? undefined) : undefined
}

export function resolveMarkApplication(context: AddMarkContext): void {
  const { baseMark: mark, battle, target } = context
  if (mark instanceof BaseStatLevelMark) return
  const source = effectSource(context)
  const resolve = (field: MarkField, base: number) =>
    previewEventModifiers(battle, { event: 'addMark', field, source, target, mark, base }).value
  const stack = resolve('stack', context.stack)
  const duration = resolve('duration', context.duration)
  const limit = context.config?.maxStacks ?? mark.config.maxStacks
  const maxStacks = resolve('maxStacks', limit)
  if (stack !== context.stack) context.setStack(stack)
  if (duration !== context.duration) context.setDuration(duration)
  if (maxStacks !== limit) context.setMaxStack(maxStacks)
}
