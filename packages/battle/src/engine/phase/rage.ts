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
    let spent = 0

    switch (context.modifiedType) {
      case 'setting': {
        battle.applyEffects(context, EffectTrigger.BeforeRageSet)
        const previous = context.pet.currentRage
        context.pet.currentRage = Math.max(
          settleMagnitude(context.minimumBalance, 'minimum rage balance'),
          settleMagnitude(context.value, 'rage assignment'),
        )
        context.resolve(previous)
        break
      }
      case 'add': {
        battle.applyEffects(context, EffectTrigger.BeforeRageGain)
        if (!context.available) {
          context.resolve(context.pet.currentRage, 'cancelled')
          return
        }
        const balance = context.pet.currentRage
        context.pet.currentRage = Math.max(
          settleMagnitude(context.minimumBalance, 'minimum rage balance'),
          finiteMagnitude(balance + calculateRageChange(context), 'rage balance'),
        )
        context.resolve(balance)
        battle.applyEffects(context, EffectTrigger.OnRageGain)
        break
      }
      case 'reduce': {
        battle.applyEffects(context, EffectTrigger.BeforeRageLoss)
        if (!context.available) {
          context.resolve(context.pet.currentRage, 'cancelled')
          return
        }
        const rageBeforePayment = context.pet.currentRage
        context.pet.currentRage = Math.max(
          settleMagnitude(context.minimumBalance, 'minimum rage balance'),
          finiteMagnitude(rageBeforePayment - calculateRageChange(context), 'rage balance'),
        )
        spent = context.resolve(rageBeforePayment).spent
        battle.applyEffects(context, EffectTrigger.OnRageLoss)
        break
      }
      default:
        throw new Error(`Invalid rage change operation: ${context.modifiedType}`)
    }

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
