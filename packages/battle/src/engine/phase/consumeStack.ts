import { removeMark } from './RemoveMarkPhase'
import { EffectTrigger, BattleMessageType } from '@arcadia-eternity/const'
import { RemoveMarkContext, ConsumeStackContext, type EffectContext, type DamageContext } from '../context'
import { StatLevelMarkInstanceImpl, type MarkInstance } from '../mark'
import { computedStageLevel, type ComputedStageLevel } from '../numericDomain'
import { Pet } from '../pet'
import { ContextPhase } from './base'

/** Commit a validated debit. A stat stage stores its magnitude in its signed level. */
export function debitMarkStacks(mark: MarkInstance, amount: number): void {
  const remaining = mark.stack - amount
  if (mark instanceof StatLevelMarkInstanceImpl) {
    // Arbitrary stack debits can leave a fractional magnitude.
    mark[computedStageLevel]((Math.sign(mark.level) * remaining) as ComputedStageLevel)
  } else mark.stack = remaining
}

export function consumeMarkStacks(
  parent: EffectContext<EffectTrigger> | DamageContext,
  mark: MarkInstance,
  amount: number,
): number {
  const event = new ConsumeStackContext(parent, mark, amount, amount)
  return parent.battle.phaseManager.run(new ConsumeStackPhase(event)).success ? event.actualAmount : 0
}

class ConsumeStackPhase extends ContextPhase<ConsumeStackContext> {
  protected executeOperation(): void {
    const context = this.event
    const battle = this.battle

    const mark = context.mark

    if (mark.isActive) battle.applyEffects(context, EffectTrigger.OnBeforeConsumeStack)
    context.setActualAmount(context.available && mark.isActive ? context.actualAmount : 0)
    if (!Number.isFinite(context.actualAmount) || context.actualAmount <= 0) {
      context.actualAmount = 0
      return
    }

    debitMarkStacks(mark, context.actualAmount)
    Object.freeze(context)
    battle.emitMessage(BattleMessageType.MarkUpdate, {
      target: mark.owner instanceof Pet ? mark.owner.id : 'battle',
      mark: mark.toMessage(),
    })
    battle.applyEffects(context, EffectTrigger.OnConsumeStack)

    if (mark.isActive && mark.stack <= 0) {
      removeMark(new RemoveMarkContext(context.parent, context.mark))
    }
  }
}
