import { addMark } from './AddMarkPhase'
import {
  EffectTrigger,
  BattleMessageType,
  type CleanStageStrategy,
  type StatTypeWithoutHp,
} from '@arcadia-eternity/const'
import {
  AddMarkContext,
  RemoveMarkContext,
  type EffectContext,
  type SwitchPetContext,
  type TurnContext,
} from '../context'
import { BaseStatLevelMark, StatLevelMarkInstanceImpl, type MarkInstance } from '../mark'
import { computedStageLevel, requireBattleInteger, type ComputedStageLevel } from '../numericDomain'
import { Pet } from '../pet'
import { markTarget } from '../markOwner'
import { ContextPhase } from './base'
import { expiringMarks, removingMarks } from '../markClock'

export function removeMark(context: RemoveMarkContext): void {
  context.battle.phaseManager.run(new RemoveMarkPhase(context))
}

/** Switch retention is independent of dispel immunity. Run the normal destruction hooks and detach once. */
export function removeMarkOnSwitch(context: SwitchPetContext, mark: MarkInstance): void {
  context.battle.phaseManager.run(new RemoveMarkPhase(new RemoveMarkContext(context, mark), { force: true }))
}

/** Finish the destruction selected by the duration phase. */
export function removeExpiredMark(turn: TurnContext, mark: MarkInstance, force: boolean): void {
  turn.battle.phaseManager.run(
    new RemoveMarkPhase(new RemoveMarkContext(turn, mark, 'expiry'), { expiry: true, force }),
  )
}

class RemoveMarkPhase extends ContextPhase<RemoveMarkContext> {
  constructor(
    context: RemoveMarkContext,
    private readonly options: { expiry?: boolean; force?: boolean } = {},
  ) {
    super(context)
  }

  protected executeOperation(): void {
    const context = this.event
    const mark = context.mark

    if (mark.owner instanceof Pet && mark.owner.frozenBy) return
    if (!mark.isActive || removingMarks.has(mark)) return
    if (!!this.options.expiry !== expiringMarks.has(mark) || (!this.options.force && !mark.config.destroyable)) return

    removingMarks.add(mark)
    try {
      this.destroy(context, mark)
    } finally {
      removingMarks.delete(mark)
    }
  }

  private destroy(context: RemoveMarkContext, mark: MarkInstance): void {
    const battle = this.battle
    // Store owner info before clearing it
    const owner = mark.owner

    // Apply effects before destroying the mark
    battle.applyEffects(context, EffectTrigger.OnMarkDestroy, mark)
    battle.applyEffects(context, EffectTrigger.OnRemoveMark)

    detachMark(battle, mark, owner)

    // Emit mark destroy message
    battle.emitMessage(BattleMessageType.MarkDestroy, {
      reason: this.options.expiry ? 'expiry' : mark.stack === 0 ? 'depleted' : 'remove',
      mark: mark.id,
      baseMarkId: mark.baseId,
      ...markTarget(owner),
    })
  }
}

/** Release bindings when the owning entity ceases to participate, without triggering dispel effects. */
export function detachMark(battle: RemoveMarkContext['battle'], mark: MarkInstance, owner = mark.owner) {
  mark.isActive = false
  mark.deferredDamage = undefined

  mark.attributeModifierCleanups.forEach(cleanup => cleanup())
  mark.attributeModifierCleanups.length = 0
  if (mark.owner instanceof Pet) mark.owner.attributeSystem.removeModifiersFromSource(mark.id)
  if (mark instanceof StatLevelMarkInstanceImpl) {
    unbindStatStage(mark)
  }

  // Clean up any transformations caused by this mark
  battle.transformationSystem.cleanupMarkTransformations(mark)

  // Remove mark from owner's marks array
  if (owner) {
    owner.marks = owner.marks.filter(m => m !== mark)
    mark.owner = null
  }

  battle.configSystem.releaseScope(mark)
}

export function unbindStatStage(mark: StatLevelMarkInstanceImpl): void {
  mark.modifierCleanupFn?.()
  mark.modifierCleanupFn = undefined
}

export function reverseStatStages(
  context: EffectContext<EffectTrigger>,
  target: Pet,
  strategy: CleanStageStrategy,
  stats: StatTypeWithoutHp[],
): void {
  for (const mark of target.getClearableStatStageMarks(strategy, ...stats)) {
    const level = -requireBattleInteger(mark.level, 'Stat stage level') as ComputedStageLevel
    removeMark(new RemoveMarkContext(context, mark))
    addMark(new AddMarkContext(context, target, BaseStatLevelMark[computedStageLevel](mark.statType, level), level))
  }
}
