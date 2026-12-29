import { Pet } from '../pet'
import { consumeMarkStacks } from './consumeStack'
import { activationCost } from '../content/authoring/parameters'
import { MarkInstanceImpl } from '../mark'
import { EffectTrigger, BattleMessageType } from '@arcadia-eternity/const'
import { SynchronousPhase } from './base'
import { DamageContext, EffectContext, type TriggerContextMap } from '../context'
import type { Battle } from '../battle'
import { Effect, type EffectContainer } from '../effect'

import {
  damageRuleId,
  isReplacementTrigger,
  runReplacementSample,
  evaluationSavepoint,
  getDamageEvaluation,
  runDamageAuthor,
} from './damage'
import { createChildLogger } from '../logger'

export class EffectExecutionPhase<T extends EffectTrigger> extends SynchronousPhase<TriggerContextMap[T]> {
  constructor(
    battle: Battle,
    parentContext: TriggerContextMap[T],
    private readonly trigger: T,
    private readonly effectContainers: EffectContainer[],
    id?: string,
  ) {
    super(battle, id)
    this._context = parentContext
  }

  protected createContext(): TriggerContextMap[T] {
    return this._context!
  }

  protected executeOperation(): void {
    const parentContext = this._context!
    const trigger = this.trigger
    const effectContainers = this.effectContainers
    const battle = this.battle

    const logger = createChildLogger('EffectExecution')

    const effectQueue = collectEffectsFromContainers(trigger, parentContext, effectContainers)
    effectQueue.sort((a, b) => b.effect.priority - a.effect.priority)

    for (const { effect, context } of effectQueue) {
      if (context.source.owner instanceof Pet && context.source.owner.frozenBy) continue
      // Apply BeforeEffect effects
      runReplacementSample(context, 'before', () => battle.applyEffects(context, EffectTrigger.BeforeEffect))

      if (!context.available) {
        battle.emitMessage(BattleMessageType.EffectApplyFail, {
          source: context.source.id,
          effect: effect.id,
          reason: 'disabled',
        })
        continue
      }

      // Emit effect apply message
      battle.emitMessage(
        BattleMessageType.EffectApply,
        {
          source: context.source.id,
          effect: effect.id,
        },
        context,
      )

      try {
        // Execute the effect
        applyEffect(effect, context)
        context.success = true

        // Apply AfterEffect effects
        runReplacementSample(context, 'after', () => battle.applyEffects(context, EffectTrigger.AfterEffect))
      } catch (error) {
        battle.executionBudget.assertActive()
        logger.error(`Effect Error ${effect.id}:`, error)
        context.success = false

        battle.emitMessage(BattleMessageType.EffectApplyFail, {
          source: context.source.id,
          effect: effect.id,
          reason: 'disabled',
        })
      }
    }
  }
}

/**
 * Helper function to collect effects from containers
 * This replaces the direct effect collection logic
 */
function collectEffectsFromContainers<T extends EffectTrigger>(
  trigger: T,
  parentContext: TriggerContextMap[T],
  effectContainers: EffectContainer[],
): Array<{
  effect: Effect<EffectTrigger>
  context: EffectContext<EffectTrigger>
}> {
  const effects: Array<{
    effect: Effect<EffectTrigger>
    context: EffectContext<EffectTrigger>
  }> = []

  const addedEffects = new Set<string>()

  effectContainers.forEach(container => {
    if (
      'isActive' in container &&
      (!container.isActive ||
        (trigger !== EffectTrigger.OnCheckMarkTarget && 'isSuppressed' in container && container.isSuppressed))
    )
      return
    if ('effects' in container && Array.isArray((container as any).effects)) {
      const containerEffects = container.getEffects ? container.getEffects(trigger) : container.effects

      containerEffects
        .filter(effect => effect.triggers.includes(trigger))
        .forEach(effect => {
          const effectContext = new EffectContext(parentContext, trigger, container as any, effect)

          if (
            isReplacementTrigger(trigger) &&
            parentContext instanceof DamageContext &&
            parentContext.proposal.applied.has(damageRuleId(effectContext))
          )
            return

          try {
            if (effect.condition && !matchesCondition(effectContext, effect.condition)) return
            const effectKey = `${(container as any).id || 'unknown'}_${effect.id}_${container.constructor.name}`

            if (!addedEffects.has(effectKey)) {
              addedEffects.add(effectKey)
              effects.push({ effect, context: effectContext })
            }
          } catch (err) {
            parentContext.battle.executionBudget.assertActive()
            console.error('Error in effect condition:', err)
          }
        })
    }
  })

  return effects
}

function matchesCondition(
  context: EffectContext<EffectTrigger>,
  predicate: (context: EffectContext<EffectTrigger>) => boolean,
): boolean {
  const evaluation = getDamageEvaluation()
  if (!evaluation) return predicate(context)
  // A native predicate can see the proposal. Only its return value survives candidate discovery.
  const rollback = evaluationSavepoint(evaluation, context.parent)
  try {
    return runDamageAuthor(undefined, () => runReplacementSample(context, 'when', () => predicate(context)))
  } finally {
    rollback()
  }
}

export function applyEffect<T extends EffectTrigger>(effect: Effect<T>, context: EffectContext<T>): void {
  if (context.source.owner instanceof Pet && context.source.owner.frozenBy) return
  const mark = context.source instanceof MarkInstanceImpl ? context.source : undefined
  if (mark && (!mark.isActive || (context.trigger !== EffectTrigger.OnCheckMarkTarget && mark.isSuppressed))) return
  const evaluation = getDamageEvaluation()
  const rollback = evaluation && evaluationSavepoint(evaluation, context.parent)
  try {
    const replacement = evaluation && isReplacementTrigger(context.trigger)
    const cost = mark && !replacement && activationCost(effect, context.battle.configSystem, mark)
    if (mark && cost) {
      const amount = cost === 'all' ? mark.stack : cost
      if (!evaluation) consumeMarkStacks(context, mark, amount)
      else {
        const modifiesProposal = context.parent === evaluation || context.trigger === EffectTrigger.OnBeforeHeal
        if (!modifiesProposal || !evaluation.reserveModifierCost(mark, cost))
          throw new Error('Cannot pay damage modifier cost')
      }
      // Replacement costs travel with the rule and are reserved only if selected.
    }

    const apply = () => {
      if (Array.isArray(effect.apply)) effect.apply.forEach(a => a.call(effect, context))
      else effect.apply.call(effect, context)
    }
    if (evaluation) runDamageAuthor(context, () => runReplacementSample(context, 'apply', apply))
    else apply()
  } catch (error) {
    rollback?.()
    throw error
  }
}
