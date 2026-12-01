import { EffectTrigger, BattleMessageType } from '@arcadia-eternity/const'
import { ContextPhase } from './base'
import { HealContext } from '../context'
import type { Battle } from '../battle'
import { evaluateEventMagnitude, settleMagnitude } from '../modifierMath'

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
    context.target.currentHp = hp
    if (hp === 0) context.target.isAlive = false
    notifyHeal(context, battle)
  }
}

export function prepareHeal(context: HealContext, battle: Battle): number | undefined {
  battle.applyEffects(context, EffectTrigger.OnBeforeHeal)
  const [percent, delta] = context.modified
  context.healResult = settleMagnitude(
    evaluateEventMagnitude(context.baseHeal, [
      { type: 'percent', value: percent },
      { type: 'delta', value: delta },
    ]),
    'heal amount',
  )

  if (!context.available || !context.target.isActive() || context.target.currentHp <= 0) {
    battle.emitMessage(BattleMessageType.HealFail, {
      target: context.target.id,
      reason: context.available ? 'disactivated' : 'disabled',
    })
    return
  }
  const { currentHp, stat } = context.target
  return currentHp + Math.min(context.healResult, stat.maxHp - currentHp)
}

export function notifyHeal(context: HealContext, battle: Battle): void {
  const amount = context.healResult
  battle.applyEffects(context, EffectTrigger.OnHeal)

  battle.emitMessage(BattleMessageType.Heal, {
    target: context.target.id,
    amount,
    source: 'effect',
  })
}
