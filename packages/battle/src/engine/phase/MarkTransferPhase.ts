import { unbindStatStage } from './RemoveMarkPhase'
import { getCleanupBinding } from '../snapshotBindings'
import { Modifier } from '../attributeSystem'
import { ConfigModifier } from '../config'
import {
  acceptsMarkTarget,
  bindStatStage,
  clearMarkConflicts,
  markConflicts,
  matchesMarkApplication,
} from './AddMarkPhase'
import { EffectTrigger, StackStrategy } from '@arcadia-eternity/const'
import type { Battle } from '../battle'
import { SwitchPetContext, EffectContext, AddMarkContext, StackContext } from '../context'
import { StatLevelMarkInstanceImpl, type MarkInstance } from '../mark'
import { Pet } from '../pet'
import { assertMarkScope, ownsMarkTarget, type MarkOwner } from '../markOwner'
import { SynchronousPhase } from './base'
import { addMarkStacks, MarkStackPhase } from './MarkStackPhase'
import { isOwnerContribution } from '../content/owner-contributions'
import { requireBattleInteger, validateMarkConfigCounts } from '../numericDomain'
import { durationForClock, isMarkBeingRemoved, marksPendingTransfer } from '../markClock'

export function transferMarks(
  context: SwitchPetContext | EffectContext<EffectTrigger>,
  target: MarkOwner,
  ...marks: MarkInstance[]
): void {
  transferMarksWithStackBonus(context, target, marks, 0)
}

export function transferMarksWithStackBonus(
  context: SwitchPetContext | EffectContext<EffectTrigger>,
  target: MarkOwner,
  marks: readonly MarkInstance[],
  stackBonus: number,
): void {
  requireBattleInteger(stackBonus, 'Transfer stack bonus', 0)
  if (stackBonus && marks.some(mark => mark instanceof StatLevelMarkInstanceImpl)) {
    throw new Error('A transfer stack bonus cannot be applied to stat-stage marks')
  }
  context.battle.phaseManager.run(new MarkTransferPhase(context.battle, context, target, marks, stackBonus))
}

class MarkTransferPhase extends SynchronousPhase<SwitchPetContext | EffectContext<EffectTrigger>> {
  constructor(
    battle: Battle,
    transferContext: SwitchPetContext | EffectContext<EffectTrigger>,
    private readonly target: MarkOwner,
    private readonly marks: readonly MarkInstance[],
    private readonly stackBonus: number,
  ) {
    super(battle)
    this._context = transferContext
  }

  protected createContext(): SwitchPetContext | EffectContext<EffectTrigger> {
    return this._context!
  }

  protected executeOperation(): void {
    const context = this._context!
    const target = this.target
    const marks = this.marks
    const battle = this.battle
    const stackBonus = this.stackBonus

    marks.forEach(mark => {
      const source = mark.owner
      if ((source instanceof Pet && source.frozenBy) || (target instanceof Pet && target.frozenBy)) return
      if (!mark.isActive || !source || isMarkBeingRemoved(mark) || marksPendingTransfer.has(mark)) return
      if (!ownsMarkTarget(battle, source) || !ownsMarkTarget(battle, target)) throw new Error('Foreign mark target')
      assertMarkScope(mark.base, target, mark.config.isShield)
      if (mark.getEffects(EffectTrigger.OnCheckMarkTarget).length) {
        marksPendingTransfer.add(mark)
        try {
          if (!acceptsMarkTarget(context, mark, target) || !mark.isActive || mark.owner !== source) return
        } finally {
          marksPendingTransfer.delete(mark)
        }
      }
      validateMarkConfigCounts(mark.config, 'Transferred mark')
      const stack = requireBattleInteger(mark.stack, 'Transferred mark stack', 0)
      const duration = requireBattleInteger(durationForClock(mark), 'Transferred mark duration', -1)
      const detach = () => {
        mark.attributeModifierCleanups = mark.attributeModifierCleanups.filter(cleanup => {
          const binding = getCleanupBinding(cleanup)
          const modifier = binding && Reflect.get(binding, 'modifier')
          if (!(modifier instanceof Modifier || modifier instanceof ConfigModifier) || !modifier.followsMarkOwner)
            return true
          cleanup()
          return false
        })
        source.marks = source.marks.filter(member => member !== mark)
        mark.owner = null
        if (mark instanceof StatLevelMarkInstanceImpl) unbindStatStage(mark)
      }
      const existingMark = target.marks.find(
        m =>
          m !== mark &&
          matchesMarkApplication(m, mark.base, mark.deferredDamage, mark.actionClock, mark.config.durationClock),
      )
      if (existingMark) {
        if (stackBonus && existingMark instanceof StatLevelMarkInstanceImpl) {
          throw new Error('A transfer stack bonus cannot be applied to stat-stage marks')
        }
        // Create EffectContext for stacking
        const effectContext =
          context instanceof EffectContext
            ? context
            : new EffectContext(context, EffectTrigger.OnOwnerSwitchOut, mark, undefined)
        const addMarkContext = new AddMarkContext(effectContext, target, mark.base, stack, duration, mark.config)

        // Use MarkStackPhase for stacking (calculation will be done in the phase)
        const strategy = existingMark.config.stackStrategy || StackStrategy.extend
        const stackPhase = new MarkStackPhase(
          battle,
          new StackContext(
            addMarkContext,
            existingMark,
            mark,
            existingMark.stack,
            durationForClock(existingMark),
            stack, // Initial values, will be calculated in MarkStackPhase
            duration,
            strategy,
          ),
          undefined,
          detach,
          stackBonus,
        )
        // Keep source bindings until validation succeeds, while suspending the incoming mark's clock.
        marksPendingTransfer.add(mark)
        try {
          battle.phaseManager.run(stackPhase)
        } finally {
          marksPendingTransfer.delete(mark)
        }
        if (stackPhase.outcome === 'incoming-lost' || stackPhase.outcome === 'cancelled') return
        if (stackPhase.outcome === 'merged') {
          // The incoming instance has been merged and may still be in an outer update list.
          mark.isActive = false
          mark.deferredDamage = undefined
          battle.configSystem.releaseScope(mark)
          return
        }
        if (markConflicts(target, mark.config.mutexGroup, mark).length) return
      } else if (mark.config.mutexGroup && source !== target) {
        marksPendingTransfer.add(mark)
        try {
          if (!clearMarkConflicts(context, target, mark.config.mutexGroup) || !mark.isActive || mark.owner !== source)
            return
        } finally {
          marksPendingTransfer.delete(mark)
        }
      }
      detach()
      mark.owner = target
      if (mark instanceof StatLevelMarkInstanceImpl && target instanceof Pet) bindStatStage(mark, target)
      target.marks.push(mark)
      // Rebuild only trusted owner-bound contributions. No OnMarkCreated/OnAnyMarkAdded event is replayed.
      const sourceContext =
        context instanceof EffectContext ? context : new EffectContext(context, EffectTrigger.OnOwnerSwitchOut, mark)
      const creation = new AddMarkContext(sourceContext, target, mark.base, mark.stack, mark.duration, mark.config)
      for (const effect of mark.effects.filter(isOwnerContribution)) {
        const frame = new EffectContext(creation, EffectTrigger.OnMarkCreated, mark, effect)
        const actions = Array.isArray(effect.apply) ? effect.apply : [effect.apply]
        for (const apply of actions) battle.executionBudget.action(battle.currentTurn, () => apply.call(effect, frame))
      }
      if (
        stackBonus &&
        mark.isActive &&
        mark.owner === target &&
        target.marks.includes(mark) &&
        !isMarkBeingRemoved(mark)
      ) {
        addMarkStacks(mark, stackBonus)
      }
    })
  }
}
