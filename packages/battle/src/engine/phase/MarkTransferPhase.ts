import { unbindStatStage } from './RemoveMarkPhase'
import { getCleanupBinding } from '../snapshotBindings'
import { Modifier } from '../attributeSystem'
import { bindStatStage, matchesMarkApplication } from './AddMarkPhase'
import { EffectTrigger, StackStrategy } from '@arcadia-eternity/const'
import type { Battle } from '../battle'
import { SwitchPetContext, EffectContext, AddMarkContext, StackContext } from '../context'
import { StatLevelMarkInstanceImpl, type MarkInstance } from '../mark'
import { Pet } from '../pet'
import { SynchronousPhase } from './base'
import { MarkStackPhase } from './MarkStackPhase'
import { isOwnerContribution } from '../content/owner-contributions'
import { durationForClock, isMarkBeingRemoved } from '../markClock'

export function transferMarks(
  context: SwitchPetContext | EffectContext<EffectTrigger>,
  target: Pet | Battle,
  ...marks: MarkInstance[]
): void {
  context.battle.phaseManager.run(new MarkTransferPhase(context.battle, context, target, marks))
}

class MarkTransferPhase extends SynchronousPhase<SwitchPetContext | EffectContext<EffectTrigger>> {
  constructor(
    battle: Battle,
    transferContext: SwitchPetContext | EffectContext<EffectTrigger>,
    private readonly target: Pet | Battle,
    private readonly marks: MarkInstance[],
    id?: string,
  ) {
    super(battle, id)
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

    marks.forEach(mark => {
      const source = mark.owner
      if (!mark.isActive || !source || isMarkBeingRemoved(mark)) return
      const sourceIndex = source.marks.indexOf(mark)
      mark.attributeModifierCleanups = mark.attributeModifierCleanups.filter(cleanup => {
        const binding = getCleanupBinding(cleanup)
        const modifier = binding && Reflect.get(binding, 'modifier')
        if (!(modifier instanceof Modifier) || !modifier.followsMarkOwner) return true
        cleanup()
        return false
      })
      source.marks = source.marks.filter(member => member !== mark)
      mark.owner = null
      if (mark instanceof StatLevelMarkInstanceImpl) {
        unbindStatStage(mark)
      }
      const existingMark = target.marks.find(m =>
        matchesMarkApplication(m, mark.base, mark.deferredDamage, mark.actionClock, mark.config.durationClock),
      )
      let destination = target
      if (existingMark) {
        // Create EffectContext for stacking
        const effectContext =
          context instanceof EffectContext
            ? context
            : new EffectContext(context, EffectTrigger.OnOwnerSwitchOut, mark, undefined)
        const addMarkContext = new AddMarkContext(
          effectContext,
          target,
          mark.base,
          mark.stack,
          mark.duration,
          mark.config,
        )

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
            mark.stack, // Initial values, will be calculated in MarkStackPhase
            durationForClock(mark),
            strategy,
          ),
        )
        battle.phaseManager.run(stackPhase)
        if (stackPhase.outcome === 'incoming-lost') return
        if (stackPhase.outcome === 'merged') {
          // The incoming instance has been merged and may still be in an outer update list.
          mark.isActive = false
          mark.deferredDamage = undefined
          battle.configSystem.releaseScope(mark)
          return
        }
        if (stackPhase.outcome === 'cancelled') destination = source
      }

      mark.owner = destination
      if (mark instanceof StatLevelMarkInstanceImpl && destination instanceof Pet) bindStatStage(mark, destination)
      if (destination === source && sourceIndex !== -1) destination.marks.splice(sourceIndex, 0, mark)
      else destination.marks.push(mark)
      // Rebuild only trusted owner-bound contributions. No OnMarkCreated/OnAnyMarkAdded event is replayed.
      const sourceContext =
        context instanceof EffectContext ? context : new EffectContext(context, EffectTrigger.OnOwnerSwitchOut, mark)
      const creation = new AddMarkContext(sourceContext, destination, mark.base, mark.stack, mark.duration, mark.config)
      for (const effect of mark.effects.filter(isOwnerContribution)) {
        const frame = new EffectContext(creation, EffectTrigger.OnMarkCreated, mark, effect)
        const actions = Array.isArray(effect.apply) ? effect.apply : [effect.apply]
        for (const apply of actions) battle.executionBudget.action(battle.currentTurn, () => apply.call(effect, frame))
      }
    })
  }
}
