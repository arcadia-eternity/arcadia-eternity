import { Pet } from '../pet'
import { removeMark } from './RemoveMarkPhase'
import { EffectTrigger, BattleMessageType } from '@arcadia-eternity/const'
import { RemoveMarkContext, ConsumeStackContext, type EffectContext, type DamageContext } from '../context'
import { StatLevelMarkInstanceImpl, type MarkInstance } from '../mark'
import { computedStageLevel, requireBattleInteger, type ComputedStageLevel } from '../numericDomain'
import { markTarget } from '../markOwner'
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
  requireFull = false,
): number {
  if (mark.owner instanceof Pet && mark.owner.frozenBy) return 0
  const event = new ConsumeStackContext(parent, mark, amount, amount)
  if (requireFull && (!mark.isActive || amount <= 0 || mark.stack < amount)) return 0
  return parent.battle.phaseManager.run(new ConsumeStackPhase(event, requireFull)).success ? event.actualAmount : 0
}

class ConsumeStackPhase extends ContextPhase<ConsumeStackContext> {
  constructor(
    event: ConsumeStackContext,
    private readonly requireFull: boolean,
  ) {
    super(event)
  }

  protected executeOperation(): void {
    const context = this.event
    const battle = this.battle

    const mark = context.mark

    requireBattleInteger(mark.stack, 'Mark stack', 0)
    if (mark.isActive) battle.applyEffects(context, EffectTrigger.OnBeforeConsumeStack)
    context.assertValidCountWrites()
    context.setActualAmount(context.available && mark.isActive ? context.actualAmount : 0)
    if (context.actualAmount <= 0 || (this.requireFull && context.actualAmount !== context.requestedAmount)) {
      context.actualAmount = 0
      return
    }

    debitMarkStacks(mark, context.actualAmount)
    Object.freeze(context)
    battle.emitMessage(BattleMessageType.MarkUpdate, {
      ...markTarget(mark.owner),
      mark: mark.toMessage(),
    })
    battle.applyEffects(context, EffectTrigger.OnConsumeStack)

    if (mark.isActive && mark.stack <= 0) {
      removeMark(new RemoveMarkContext(context.parent, context.mark))
    }
  }
}
