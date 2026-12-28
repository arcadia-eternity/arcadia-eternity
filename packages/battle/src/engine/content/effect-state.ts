import { BattleMessageType, EffectTrigger } from '@arcadia-eternity/const'
import { isMarkCounter, stateValuePrefix as valuePrefix } from './mark-counters'
import { getDamageEvaluation } from '../phase/damage'
import { Battle } from '../battle'
import { EffectContext, StackContext } from '../context'
import { MarkInstanceImpl, type MarkInstance } from '../mark'
import { Pet } from '../pet'
import { markTarget, ownsMarkTarget } from '../markOwner'
import { SkillInstance } from '../skill'
import type { ConfigSystem, ConfigValue } from '../config'

import {
  assertDefinition,
  validValue,
  isStateDefinition,
  type StateDefinition as EffectStateDefinition,
  type StateValues as EffectStateValues,
} from '../../systems/state'

export { defineState as defineEffectState } from '../../systems/state'
export type { EffectStateDefinition, EffectStateValues }
export type EffectStateEntity = SkillInstance | MarkInstance
const definitionPrefix = 'ae:state-definition:'
function belongs(
  battle: Battle,
  entity: unknown,
  creating?: MarkInstanceImpl,
  snapshot = false,
): entity is EffectStateEntity {
  if (!(entity instanceof SkillInstance || entity instanceof MarkInstanceImpl)) return false
  const owner = entity.owner
  if (!owner) return false
  if (owner instanceof Pet) {
    if (owner.owner !== battle.playerA && owner.owner !== battle.playerB) return false
    if (!owner.owner.team.includes(owner) && !(snapshot && owner.frozenBy)) return false
  } else if (!ownsMarkTarget(battle, owner)) return false
  if (entity instanceof SkillInstance)
    return !!entity.owner?.skills.includes(entity) || battle.skillMap.get(entity.id) === entity
  return entity === creating || owner.marks.includes(entity)
}
function stateConfig(context: EffectContext<EffectTrigger>, definition: EffectStateDefinition) {
  if (!(context instanceof EffectContext) || !isStateDefinition(definition))
    throw new Error('Expected effect context and SDK state definition')
  const battle = context.battle
  const entity = context.source
  // Mark creation effects run after owner assignment, before insertion in the owner's marks.
  const creating =
    context.trigger === EffectTrigger.OnMarkCreated && context.source instanceof MarkInstanceImpl
      ? context.source
      : undefined
  if (!(battle instanceof Battle) || battle.configSystem.isDisposed || !belongs(battle, entity, creating))
    throw new Error('Effect state entity must belong to the current active battle')
  if (
    isMarkCounter(definition.id) &&
    (!(entity instanceof MarkInstanceImpl) || definition.type !== 'number' || definition.default !== 0)
  )
    throw new Error('Mark counters require a numeric mark state with default zero')
  const config = battle.configSystem
  const key = valuePrefix + definition.id
  const metadataKey = definitionPrefix + definition.id
  const metadata = JSON.stringify([definition.type, definition.default])
  if (config.hasRegisteredConfig(metadataKey)) {
    if (config.getOwnConfig(metadataKey) !== metadata || config.getOwnConfig(key) !== definition.default)
      throw new Error(`Conflicting effect state definition: ${definition.id}`)
  } else {
    if (config.hasRegisteredConfig(key)) throw new Error(`Conflicting effect state definition: ${definition.id}`)
    if (getDamageEvaluation()) return { config, key }
    config.registerConfig(metadataKey, metadata)
    config.registerConfig(key, definition.default)
  }
  return { config, key }
}

/** Persistent bindings can read their own mark state without registering or mutating state. */
export function getBoundMarkEffectState<K extends keyof EffectStateValues>(
  battle: Battle,
  mark: MarkInstance,
  definition: EffectStateDefinition<K>,
): EffectStateValues[K] {
  if (!isStateDefinition(definition)) throw new Error('Expected SDK state definition')
  if (battle.configSystem.isDisposed || !belongs(battle, mark)) return definition.default
  const config = battle.configSystem
  const key = valuePrefix + definition.id
  const metadataKey = definitionPrefix + definition.id
  if (!config.hasRegisteredConfig(metadataKey)) return definition.default
  if (
    config.getOwnConfig(metadataKey) !== JSON.stringify([definition.type, definition.default]) ||
    config.getOwnConfig(key) !== definition.default
  )
    throw new Error(`Conflicting effect state definition: ${definition.id}`)
  return readStateValue(config, key, mark, definition)
}

function readStateValue<K extends keyof EffectStateValues>(
  config: ConfigSystem,
  key: string,
  entity: EffectStateEntity,
  definition: EffectStateDefinition<K>,
): EffectStateValues[K] {
  const value = config.hasScopedConfig(key, entity) ? config.getOwnConfig(key, entity) : definition.default
  if (!validValue(definition.type, value)) throw new Error(`Invalid effect state value: ${definition.id}`)
  return value as EffectStateValues[K]
}

/** Reads only this entity's value, never a parent's value or a parameter modifier. */
export function getEffectState<K extends keyof EffectStateValues>(
  context: EffectContext<EffectTrigger>,
  definition: EffectStateDefinition<K>,
): EffectStateValues[K] {
  const { config, key } = stateConfig(context, definition)
  return readStateValue(config, key, context.source, definition)
}
export function setEffectState<K extends keyof EffectStateValues>(
  context: EffectContext<EffectTrigger>,
  definition: EffectStateDefinition<K>,
  value: EffectStateValues[K],
): void {
  if (getDamageEvaluation()) throw new Error('Cannot write effect state during damage evaluation')
  if (!validValue(definition.type, value)) throw new Error(`Invalid effect state value: ${definition.id}`)
  const { config, key } = stateConfig(context, definition)
  const mark = context.source
  if (!isMarkCounter(definition.id) || !(mark instanceof MarkInstanceImpl)) {
    config.set(key, value, mark)
    return
  }
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Mark counters require non-negative safe integers')
  if (config.getOwnConfig(key, mark) === value) return
  config.set(key, value, mark)
  // Creation and stacking already publish the resulting instance after their hooks.
  if (
    context.trigger === EffectTrigger.OnMarkCreated ||
    (context.trigger === EffectTrigger.OnStack &&
      context.parent instanceof StackContext &&
      context.parent.existingMark === mark)
  )
    return
  context.battle.emitMessage(BattleMessageType.MarkUpdate, { ...markTarget(mark.owner), mark: mark.toMessage() })
}

/** Validate reserved state entries before writing or restoring the existing config snapshot. */
export function validateEffectStateSnapshot(
  battle: Battle,
  state: ReturnType<ConfigSystem['exportSnapshotState']>,
): void {
  const declared = new Map<string, EffectStateDefinition>()
  for (const [key, metadata] of state.base) {
    if (!key.startsWith(definitionPrefix)) continue
    const id = key.slice(definitionPrefix.length)
    if (typeof metadata !== 'string') throw new Error('Invalid effect state metadata')
    let data: unknown
    try {
      data = JSON.parse(metadata)
    } catch {
      throw new Error('Invalid effect state metadata')
    }
    if (!Array.isArray(data) || data.length !== 2) throw new Error('Invalid effect state metadata')
    const definition: EffectStateDefinition = { id, type: data[0], default: data[1] }
    assertDefinition(definition)
    if (isMarkCounter(id) && (definition.type !== 'number' || definition.default !== 0))
      throw new Error('Invalid mark counter definition')
    const address = valuePrefix + id
    if (state.base.get(address) !== definition.default) throw new Error('Invalid effect state default')
    declared.set(address, definition)
  }
  const validateValue = (key: string, value: ConfigValue) => {
    const definition = declared.get(key)
    if (!definition || !validValue(definition.type, value)) throw new Error('Invalid effect state value')
  }
  for (const [key, value] of state.base) if (key.startsWith(valuePrefix)) validateValue(key, value)
  for (const [entity, entries] of state.scopedBase) {
    for (const [key, value] of entries) {
      if (key.startsWith(definitionPrefix)) throw new Error('Effect state definitions cannot be entity-scoped')
      if (!key.startsWith(valuePrefix)) continue
      if (!belongs(battle, entity, undefined, true))
        throw new Error('Effect state entity must belong to the snapshotted battle')
      validateValue(key, value)
      if (
        isMarkCounter(key.slice(valuePrefix.length)) &&
        (!(entity instanceof MarkInstanceImpl) ||
          typeof value !== 'number' ||
          !Number.isSafeInteger(value) ||
          value < 0)
      )
        throw new Error('Invalid mark counter state')
    }
  }
  const reserved = (key: string) => key.startsWith(valuePrefix) || key.startsWith(definitionPrefix)
  for (const [key, modifiers] of state.global)
    if (reserved(key) && modifiers.length) throw new Error('Effect state does not support parameter modifiers')
  for (const entries of state.scopedModifiers.values())
    for (const [key, modifiers] of entries)
      if (reserved(key) && modifiers.length) throw new Error('Effect state does not support parameter modifiers')
}
