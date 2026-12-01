import { removeMark } from './RemoveMarkPhase'
import { EffectTrigger, BattleMessageType } from '@arcadia-eternity/const'
import { RemoveMarkContext, ConsumeStackContext, type EffectContext, type DamageContext } from '../context'
import { StatLevelMarkInstanceImpl, type MarkInstance } from '../mark'
import { computedStageLevel, requireBattleInteger, type ComputedStageLevel } from '../numericDomain'
import { Pet } from '../pet'
import { ContextPhase } from './base'

/** Commit a validated debit. A stat stage stores its magnitude in its signed level. */
export function debitMarkStacks(mark: MarkInstance, amount: number): void {
  const stacks = requireBattleInteger(mark.stack, 'Mark stack', 0)
  const debit = requireBattleInteger(amount, 'Stack debit', 0)
  if (debit > stacks) throw new RangeError('Stack debit exceeds available stacks')
  const remaining = stacks - debit
  if (mark instanceof StatLevelMarkInstanceImpl) {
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

    requireBattleInteger(mark.stack, 'Mark stack', 0)
    if (mark.isActive) battle.applyEffects(context, EffectTrigger.OnBeforeConsumeStack)
    context.assertValidCountWrites()
    context.setActualAmount(context.available && mark.isActive ? context.actualAmount : 0)
    if (context.actualAmount <= 0) {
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
