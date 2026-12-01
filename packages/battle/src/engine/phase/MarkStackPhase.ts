import { removeMark, unbindStatStage } from './RemoveMarkPhase'
import { StackStrategy, EffectTrigger, BattleMessageType, type markId } from '@arcadia-eternity/const'
import type { Battle } from '../battle'
import { RemoveMarkContext, type StackContext } from '../context'
import { CreateStatStageMark, StatLevelMarkInstanceImpl, type MarkInstance } from '../mark'
import { Pet } from '../pet'
import { bindStatStage } from './AddMarkPhase'
import { SynchronousPhase } from './base'
import { durationForClock, isMarkBeingRemoved, rearmMarkClock } from '../markClock'

export class MarkStackPhase extends SynchronousPhase<StackContext> {
  public outcome: 'merged' | 'cancelled' | 'destination-lost' | 'incoming-lost' = 'cancelled'

  constructor(battle: Battle, stackContext: StackContext, id?: string) {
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
    const hasIncoming = () => newMark.isActive && !isMarkBeingRemoved(newMark) && newMark.owner === null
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

    // Handle special strategies that don't modify values
    if (strategy === StackStrategy.remove) {
      this.outcome = 'merged'
      removeMark(new RemoveMarkContext(context, existingMark))
      return
    }

    if (strategy === StackStrategy.none) {
      this.outcome = 'merged'
      return
    }

    // Handle StatLevel marks with special logic
    if (existingMark instanceof StatLevelMarkInstanceImpl && newMark instanceof StatLevelMarkInstanceImpl) {
      this.outcome = 'merged'
      const level = Math.max(-6, Math.min(6, existingMark.level + newMark.level))
      if (level === 0) {
        removeMark(new RemoveMarkContext(context, existingMark))
        return
      }
      let updated = existingMark
      if (Math.sign(existingMark.level) === Math.sign(level)) {
        existingMark.level = level
      } else {
        if (!owner) return
        const base = CreateStatStageMark(existingMark.base.statType, level)
        updated = base.createInstance({ id: battle.allocateEventId('mark') as markId })
        updated.level = level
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
        target: owner instanceof Pet ? owner.id : 'battle',
        mark: updated.toMessage(),
      })
      return
    }

    // Handle regular marks with standard stacking strategies
    const maxStacks = existingMark.config.maxStacks ?? Infinity
    let newStacks = existingMark.stack
    let newDuration = durationForClock(existingMark)
    const incomingDuration = durationForClock(newMark)

    // Apply stacking strategy
    switch (strategy) {
      case StackStrategy.stack:
        newStacks = Math.min(newStacks + newMark.stack, maxStacks)
        newDuration = Math.max(newDuration, incomingDuration)
        break

      case StackStrategy.refresh:
        newDuration = Math.max(newDuration, incomingDuration)
        break

      case StackStrategy.extend:
        newStacks = Math.min(newStacks + newMark.stack, maxStacks)
        newDuration += incomingDuration
        break

      case StackStrategy.max:
        newStacks = Math.min(Math.max(newStacks, newMark.stack), maxStacks)
        newDuration = Math.max(newDuration, incomingDuration)
        break

      case StackStrategy.replace:
        newStacks = Math.min(newMark.stack, maxStacks)
        newDuration = incomingDuration
        break

      default:
        return
    }

    // Update context with calculated values
    context.stacksAfter = newStacks
    context.durationAfter = newDuration

    // Apply OnStackBefore effects (allows effects to modify the calculated values)
    battle.applyEffects(context, EffectTrigger.OnStackBefore)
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
    const finalStacks = context.stacksAfter
    const finalDuration = context.durationAfter

    // Apply final results
    this.outcome = 'merged'
    if (strategy === StackStrategy.replace) existingMark.deferredDamage = newMark.deferredDamage
    rearmMarkClock(battle, existingMark)
    existingMark.attributeSystem.updateBaseValue('stack', Math.max(0, finalStacks))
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

    // Emit mark update message
    battle.emitMessage(BattleMessageType.MarkUpdate, {
      target: existingMark.owner instanceof Pet ? existingMark.owner.id : 'battle',
      mark: existingMark.toMessage(),
    })
  }
}

/** A direct stack grant does not merge a second mark or run its stacking hooks. */
export function addMarkStacks(mark: MarkInstance, amount: number): void {
  mark.stack = Math.min(mark.config.maxStacks ?? Infinity, mark.stack + amount)
}
