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
import { bindStatStage } from './AddMarkPhase'
import { SynchronousPhase } from './base'

export class MarkStackPhase extends SynchronousPhase<StackContext> {
  constructor(
    battle: Battle,
    stackContext: StackContext,
    id?: string,
    private readonly beforeCommit?: () => void,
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
    validateMarkConfigCounts(existingMark.config, 'Existing mark')
    validateMarkConfigCounts(newMark.config, 'Incoming mark')
    const existingStacks = requireBattleInteger(existingMark.stack, 'Existing mark stack', 0)
    const incomingStacks = requireBattleInteger(newMark.stack, 'Incoming mark stack', 0)
    const existingDuration = requireBattleInteger(existingMark.duration, 'Existing mark duration', -1)
    const incomingDuration = requireBattleInteger(newMark.duration, 'Incoming mark duration', -1)

    // Handle special strategies that don't modify values
    if (strategy === StackStrategy.remove) {
      this.beforeCommit?.()
      removeMark(new RemoveMarkContext(context, existingMark))
      return
    }

    if (strategy === StackStrategy.none) {
      this.beforeCommit?.()
      return
    }

    // Handle StatLevel marks with special logic
    if (existingMark instanceof StatLevelMarkInstanceImpl && newMark instanceof StatLevelMarkInstanceImpl) {
      const level = Math.max(-6, Math.min(6, existingMark.level + newMark.level)) as ComputedStageLevel
      this.beforeCommit?.()
      if (level === 0) {
        removeMark(new RemoveMarkContext(context, existingMark))
        return
      }
      const owner = existingMark.owner
      let updated = existingMark
      if (Math.sign(existingMark.level) === Math.sign(level)) {
        existingMark[computedStageLevel](level)
      } else {
        if (!owner) return
        const base = BaseStatLevelMark[computedStageLevel](existingMark.statType, level)
        updated = base.createInstance({ id: battle.allocateEventId('mark') as markId })
        updated[computedStageLevel](level)
        updated.duration = existingMark.duration
        updated.config = { ...existingMark.config }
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
        this.beforeCommit?.()
        return
    }

    // Update context with calculated values
    context.stacksAfter = requireBattleInteger(newStacks, 'Calculated mark stack', 0)
    context.durationAfter = requireBattleInteger(newDuration, 'Calculated mark duration', -1)

    // Apply OnStackBefore effects (allows effects to modify the calculated values)
    battle.applyEffects(context, EffectTrigger.OnStackBefore)
    context.assertValidCountWrites()

    // Use potentially modified values from OnStackBefore effects
    const finalStacks = Math.max(0, requireBattleInteger(context.stacksAfter, 'Stack hook mark stack'))
    const finalDuration = requireBattleInteger(context.durationAfter, 'Stack hook mark duration', -1)
    validateMarkConfigCounts(existingMark.config, 'Existing mark')
    validateMarkConfigCounts(newMark.config, 'Incoming mark')
    existingMark.attributeSystem.validateBaseValueUpdate('stack', finalStacks)
    existingMark.attributeSystem.validateBaseValueUpdate('duration', finalDuration)

    // Apply final results
    this.beforeCommit?.()
    if (strategy === StackStrategy.replace) existingMark.deferredDamage = newMark.deferredDamage
    existingMark.attributeSystem.updateBaseValue('stack', finalStacks)
    existingMark.duration = finalDuration
    existingMark.isActive = true

    // Apply OnStack effects
    battle.applyEffects(context, EffectTrigger.OnStack)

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
  const delta = requireBattleInteger(amount, 'Mark stack delta')
  const stack = requireBattleInteger(mark.stack, 'Mark stack', 0)
  validateMarkConfigCounts(mark.config, 'Mark')
  mark.stack = Math.max(0, Math.min(mark.config.maxStacks ?? Infinity, stack + delta))
}
