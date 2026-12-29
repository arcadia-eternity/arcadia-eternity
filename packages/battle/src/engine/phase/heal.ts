import { EffectTrigger, BattleMessageType } from '@arcadia-eternity/const'
import { ContextPhase } from './base'
import { HealContext, type DamageContext } from '../context'
import type { Battle } from '../battle'
import { evaluateEventMagnitude, settleMagnitude } from '../modifierMath'
import { collectEventTerms, effectSource } from '../eventModifiers'

export function heal(context: HealContext): boolean {
  context.battle.phaseManager.run(new HealPhase(context))
  return context.target.isAlive
}

export class HealPhase extends ContextPhase<HealContext> {
  protected executeOperation(): void {
    const context = this.event
    const battle = this.battle

    const hp = prepareHeal(context, battle)
    if (hp === undefined) return
    const before = context.target.currentHp
    context.target.currentHp = hp
    if (hp === 0) context.target.isAlive = false
    notifyHeal(context, battle, before, context.target.currentHp)
  }
}

export function prepareHeal(context: HealContext, battle: Battle): number | undefined {
  if (context.target.frozenBy) return
  const modifiers = collectEventTerms(battle, {
    event: 'heal',
    field: 'amount',
    base: context.baseHeal,
    source: effectSource(context),
    target: context.target,
  })
  battle.applyEffects(context, EffectTrigger.OnBeforeHeal)
  context.healResult = settleMagnitude(
    evaluateEventMagnitude(context.baseHeal, [...modifiers, ...context.modifierTerms]),
    'heal amount',
  )

  if (!context.available || !context.target.isActive() || context.target.currentHp <= 0) {
    const reason = context.available ? 'disactivated' : 'disabled'
    context.resolve(context.target.currentHp, context.target.currentHp, reason)
    battle.emitMessage(BattleMessageType.HealFail, {
      target: context.target.id,
      reason,
    })
    return
  }
  const { currentHp, stat } = context.target
  return currentHp + Math.min(context.healResult, stat.maxHp - currentHp)
}

export function notifyHeal(
  context: HealContext,
  battle: Battle,
  before: number,
  hpAfter: number,
  parent?: DamageContext,
): void {
  const result = context.resolve(before, hpAfter, 'committed')
  battle.applyEffects(context, EffectTrigger.OnHeal)

  battle.emitMessage(
    BattleMessageType.Heal,
    {
      target: context.target.id,
      amount: result.requested,
      actualAmount: result.amount,
      source: 'effect',
    },
    parent ?? context,
  )
}
