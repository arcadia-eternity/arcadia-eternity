import type { Battle } from './battle'
import { ConfigModifierType } from './config'
import type { AddMarkContext, DamageContext, HealContext } from './context'
import type { MarkIds } from './content/authoring/contracts'
import { markIds } from './content/authoring/mark-relations'
import { BaseStatLevelMark, MarkInstanceImpl, type BaseMark } from './mark'
import type { MarkOwner } from './markOwner'
import { evaluateEventMagnitude, settleMagnitude } from './modifierMath'
import { requireBattleInteger } from './numericDomain'
import { SkillInstance } from './skill'

type MarkField = 'duration' | 'stack' | 'maxStacks'
type Participant = { source: 'self'; target?: 'self' } | { source?: 'self'; target: 'self' }
export type EventModifierSpec = Participant &
  (
    | { event: 'addMark'; field: MarkField; markId?: MarkIds; tag?: string }
    | { event: 'heal' | 'damage'; field: 'amount'; markId?: never; tag?: never }
  )

export interface EventModifierFilter {
  readonly source: boolean
  readonly target: boolean
  readonly ids?: readonly string[]
  readonly tag?: string
}

export function normalizeEventModifier(spec: EventModifierSpec) {
  const { event, field, source, target, markId, tag } = spec
  if (
    (!source && !target) ||
    (source !== undefined && source !== 'self') ||
    (target !== undefined && target !== 'self')
  )
    throw new Error('Expected an event source or target scope')
  if (event === 'addMark') {
    if (!['duration', 'stack', 'maxStacks'].includes(field)) throw new Error('Invalid mark application field')
    if (tag !== undefined && (typeof tag !== 'string' || !tag.trim())) throw new Error('Invalid mark tag')
  } else if (
    (event !== 'heal' && event !== 'damage') ||
    field !== 'amount' ||
    markId !== undefined ||
    tag !== undefined
  )
    throw new Error('Invalid event modifier field or filter')
  const ids = markId === undefined ? undefined : Object.freeze([...markIds(markId)])
  if (ids?.length === 0) throw new Error('Expected at least one mark ID')
  return { event, field, filter: Object.freeze({ source: !!source, target: !!target, ids, tag }) }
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
  | { event: 'damage'; field: 'amount'; base: number; skillModifiers?: boolean }
)

export function collectEventTerms(battle: Battle, query: EventModifierQuery) {
  const { event, field, source, target } = query
  const mark = event === 'addMark' ? query.mark : undefined
  if (mark instanceof BaseStatLevelMark || (event === 'damage' && query.skillModifiers === false)) return []
  const key = eventModifierKey(event, field)
  const outgoing = battle.configSystem.eventModifiersFor(key, source)
  const incoming = battle.configSystem.eventModifiersFor(key, target)
  if (!outgoing.length && !incoming.length) return []
  const candidates = outgoing.filter(
    modifier => modifier.eventFilter?.source && (!modifier.eventFilter.target || incoming.includes(modifier)),
  )
  for (const modifier of incoming) {
    if (modifier.eventFilter?.target && !modifier.eventFilter.source) candidates.push(modifier)
  }
  const terms = []
  for (const modifier of candidates) {
    const filter = modifier.eventFilter!
    if (filter.ids && (!mark || !filter.ids.includes(mark.id))) continue
    if (filter.tag && !mark?.tags.includes(filter.tag)) continue
    const { type, priority } = modifier
    const value = modifier.value.value
    if (
      typeof value !== 'number' ||
      (type !== ConfigModifierType.delta && type !== ConfigModifierType.percent && type !== ConfigModifierType.override)
    )
      throw new Error('Invalid numeric event modifier')
    terms.push({ type, value, priority, sourceId: modifier.source?.id })
  }
  return terms.sort((left, right) => left.priority - right.priority)
}

export function previewEventModifiers(battle: Battle, query: EventModifierQuery) {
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

export function effectSource(context: AddMarkContext | HealContext) {
  const source = context.parent.source
  const actor = context.type === 'add-mark' ? context.sourceActor : context.parent.sourceActor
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
