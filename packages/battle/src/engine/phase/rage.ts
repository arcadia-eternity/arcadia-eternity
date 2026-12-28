import { EffectTrigger, BattleMessageType } from '@arcadia-eternity/const'
import { ContextPhase } from './base'
import { RageContext } from '../context'
import { evaluateEventMagnitude, finiteMagnitude, settleMagnitude } from '../modifierMath'

export function changeRage(context: RageContext): void {
  context.battle.phaseManager.run(new RagePhase(context))
}

class RagePhase extends ContextPhase<RageContext> {
  protected executeOperation(): void {
    const context = this.event
    const battle = this.battle

    const before = context.pet.currentRage
    const operation = context.modifiedType
    if (operation === 'setting') battle.applyEffects(context, EffectTrigger.BeforeRageSet)
    else if (operation === 'add') battle.applyEffects(context, EffectTrigger.BeforeRageGain)
    else if (operation === 'reduce') battle.applyEffects(context, EffectTrigger.BeforeRageLoss)
    else throw new Error(`Invalid rage change operation: ${operation}`)
    const balance = context.pet.currentRage
    if (!context.available) {
      context.resolve(balance, 'cancelled')
      return
    }

    const minimum = settleMagnitude(context.minimumBalance, 'minimum rage balance')
    const next =
      operation === 'setting'
        ? settleMagnitude(context.value, 'rage assignment')
        : finiteMagnitude(balance + (operation === 'add' ? 1 : -1) * calculateRageChange(context), 'rage balance')
    context.pet.currentRage = Math.max(minimum, next)
    const { spent } = context.resolve(balance)
    if (operation === 'add') battle.applyEffects(context, EffectTrigger.OnRageGain)
    else if (operation === 'reduce') battle.applyEffects(context, EffectTrigger.OnRageLoss)

    battle.emitMessage(BattleMessageType.RageChange, {
      player: context.target.id,
      pet: context.pet.id,
      before: before,
      after: context.pet.currentRage,
      spent,
      reason: context.reason,
    })
  }
}

function calculateRageChange(context: RageContext): number {
  const amount = evaluateEventMagnitude(context.value, context.modifierTerms)
  // The phase applies the operation's sign after settling its magnitude.
  const limited =
    context.modifiedType === 'add' && context.gainLimit !== Infinity
      ? Math.min(amount, finiteMagnitude(context.gainLimit, 'rage gain limit'))
      : amount
  return settleMagnitude(limited, 'rage change amount')
}
