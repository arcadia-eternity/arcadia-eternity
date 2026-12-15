import { removeMark, unbindStatStage } from './RemoveMarkPhase'
import { StackStrategy, EffectTrigger, BattleMessageType, type markId } from '@arcadia-eternity/const'
import type { Battle } from '../battle'
import { RemoveMarkContext, type StackContext } from '../context'
import { BaseStatLevelMark, StatLevelMarkInstanceImpl, type MarkInstance } from '../mark'
import {
  computedStageLevel,
  requireBattleInteger,
  validateMarkConfigCounts,
  type ComputedStageLevel,
} from '../numericDomain'
import { Pet } from '../pet'
import { markTarget } from '../markOwner'
import { bindStatStage } from './AddMarkPhase'
import { SynchronousPhase } from './base'
import { durationForClock, isMarkBeingRemoved, rearmMarkClock } from '../markClock'

export class MarkStackPhase extends SynchronousPhase<StackContext> {
  public outcome: 'merged' | 'cancelled' | 'destination-lost' | 'incoming-lost' = 'cancelled'

  constructor(
    battle: Battle,
    stackContext: StackContext,
    id?: string,
    private readonly beforeCommit?: () => void,
    private readonly stackBonus = 0,
  ) {
    super(battle, id)
    this._context = stackContext
  }

  protected createContext(): StackContext {
    return this._context!
  }

  protected executeOperation(): void {
    const context = this._context!
    const battle = this.battle

    const existingMark = context.existingMark
    const newMark = context.incomingMark
    const strategy = context.stackStrategy
    const incomingOwner = newMark.owner
    const hasIncoming = () => newMark.isActive && !isMarkBeingRemoved(newMark) && newMark.owner === incomingOwner
    const owner = existingMark.owner
    const hasDestination = () =>
      existingMark.isActive &&
      owner &&
      existingMark.owner === owner &&
      owner.marks.includes(existingMark) &&
      !isMarkBeingRemoved(existingMark)

    if (!hasIncoming()) {
      this.outcome = 'incoming-lost'
      return
    }
    if (!hasDestination()) {
      this.outcome = 'destination-lost'
      return
    }

    validateMarkConfigCounts(existingMark.config, 'Existing mark')
    validateMarkConfigCounts(newMark.config, 'Incoming mark')
    const existingStacks = requireBattleInteger(existingMark.stack, 'Existing mark stack', 0)
    const incomingStacks = requireBattleInteger(newMark.stack, 'Incoming mark stack', 0)
    const existingDuration = requireBattleInteger(durationForClock(existingMark), 'Existing mark duration', -1)
    const incomingDuration = requireBattleInteger(durationForClock(newMark), 'Incoming mark duration', -1)

    // Handle special strategies that don't modify values
    if (strategy === StackStrategy.remove) {
      this.beforeCommit?.()
      this.outcome = 'merged'
      removeMark(new RemoveMarkContext(context, existingMark))
      return
    }

    if (strategy === StackStrategy.none) {
      this.beforeCommit?.()
      this.outcome = 'merged'
      if (this.stackBonus && hasDestination()) addMarkStacks(existingMark, this.stackBonus)
      return
    }

    // Handle StatLevel marks with special logic
    if (existingMark instanceof StatLevelMarkInstanceImpl && newMark instanceof StatLevelMarkInstanceImpl) {
      const level = Math.max(-6, Math.min(6, existingMark.level + newMark.level)) as ComputedStageLevel
      this.beforeCommit?.()
      this.outcome = 'merged'
      if (level === 0) {
        removeMark(new RemoveMarkContext(context, existingMark))
        return
      }
      let updated = existingMark
      if (Math.sign(existingMark.level) === Math.sign(level)) {
        existingMark[computedStageLevel](level)
      } else {
        if (!owner) return
        const base = BaseStatLevelMark[computedStageLevel](existingMark.statType, level)
        updated = base.createInstance({ id: battle.allocateEventId('mark') as markId })
        updated.appliedBy = newMark.appliedBy
        updated[computedStageLevel](level)
        updated.duration = existingMark.duration
        updated.config = { ...existingMark.config }
        if (existingMark.firstEligibleRound !== undefined) updated.firstEligibleRound = existingMark.firstEligibleRound
        updated.setOwner(owner, battle.emitter)
        const index = owner.marks.indexOf(existingMark)
        if (index !== -1) owner.marks[index] = updated
        owner.marks = owner.marks.filter(mark => mark !== existingMark)
        existingMark.owner = null
        unbindStatStage(existingMark)
        if (owner instanceof Pet) bindStatStage(updated, owner)
        existingMark.isActive = false
        battle.configSystem.releaseScope(existingMark)
      }
      battle.emitMessage(BattleMessageType.MarkUpdate, {
        ...markTarget(owner),
        mark: updated.toMessage(),
      })
      return
    }

    // Handle regular marks with standard stacking strategies
    const maxStacks = existingMark.config.maxStacks ?? Infinity
    let newStacks = existingStacks
    let newDuration = existingDuration
    const longerDuration =
      existingDuration === -1 || incomingDuration === -1 ? -1 : Math.max(existingDuration, incomingDuration)

    // Apply stacking strategy
    switch (strategy) {
      case StackStrategy.stack:
        newStacks = Math.min(newStacks + incomingStacks, maxStacks)
        newDuration = longerDuration
        break

      case StackStrategy.refresh:
        newDuration = longerDuration
        break

      case StackStrategy.extend:
        newStacks = Math.min(newStacks + incomingStacks, maxStacks)
        newDuration = longerDuration === -1 ? -1 : existingDuration + incomingDuration
        break

      case StackStrategy.max:
        newStacks = Math.min(Math.max(newStacks, incomingStacks), maxStacks)
        newDuration = longerDuration
        break

      case StackStrategy.replace:
        newStacks = Math.min(incomingStacks, maxStacks)
        newDuration = incomingDuration
        break

      default:
        return
    }

    // Update context with calculated values
    context.stacksAfter = requireBattleInteger(newStacks, 'Calculated mark stack', 0)
    context.durationAfter = requireBattleInteger(newDuration, 'Calculated mark duration', -1)

    // Apply OnStackBefore effects (allows effects to modify the calculated values)
    battle.applyEffects(context, EffectTrigger.OnStackBefore)
    context.assertValidCountWrites()
    if (!hasIncoming()) {
      this.outcome = 'incoming-lost'
      return
    }
    if (!context.available || this.isCancelled()) return
    if (!hasDestination()) {
      this.outcome = 'destination-lost'
      return
    }

    // Use potentially modified values from OnStackBefore effects
    const finalStacks = Math.max(0, requireBattleInteger(context.stacksAfter, 'Stack hook mark stack'))
    const finalDuration = requireBattleInteger(context.durationAfter, 'Stack hook mark duration', -1)
    validateMarkConfigCounts(existingMark.config, 'Existing mark')
    validateMarkConfigCounts(newMark.config, 'Incoming mark')
    existingMark.attributeSystem.validateBaseValueUpdate('stack', finalStacks)
    existingMark.attributeSystem.validateBaseValueUpdate('duration', finalDuration)

    // Apply final results
    this.beforeCommit?.()
    this.outcome = 'merged'
    if (strategy === StackStrategy.replace) {
      existingMark.deferredDamage = newMark.deferredDamage
      existingMark.appliedBy = newMark.appliedBy
    }
    rearmMarkClock(battle, existingMark)
    existingMark.attributeSystem.updateBaseValue('stack', finalStacks)
    existingMark.duration = finalDuration
    existingMark.isActive = true

    // Apply OnStack effects
    battle.applyEffects(context, EffectTrigger.OnStack)
    if (!hasDestination()) return

    // Check if mark should be destroyed (when stacks reach 0)
    if (existingMark.stack <= 0) {
      removeMark(new RemoveMarkContext(context, existingMark))
      return
    }

    // Transfer bonuses are direct stack grants after the stacking hooks.
    if (this.stackBonus) addMarkStacks(existingMark, this.stackBonus)
    battle.emitMessage(BattleMessageType.MarkUpdate, {
      ...markTarget(existingMark.owner),
      mark: existingMark.toMessage(),
    })
  }
}

/** A direct stack grant does not merge a second mark or run its stacking hooks. */
export function addMarkStacks(mark: MarkInstance, amount: number): void {
  const delta = requireBattleInteger(amount, 'Mark stack delta')
  const stack = requireBattleInteger(mark.stack, 'Mark stack', 0)
  validateMarkConfigCounts(mark.config, 'Mark')
  mark.stack = Math.max(0, Math.min(mark.config.maxStacks ?? Infinity, stack + delta))
}
