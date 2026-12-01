import { removeMark } from './RemoveMarkPhase'
import { DurationType, Modifier } from '../attributeSystem'
import type { DeferredDamage } from './skill'
import { markParameterContract, normalizeMarkInstanceParams, sameMarkInstanceParams } from '../content/mark-parameters'
import {
  EffectTrigger,
  StackStrategy,
  BattleMessageType,
  type MarkConfig,
  type markId,
  type StatTypeWithoutHp,
} from '@arcadia-eternity/const'
import { AddMarkContext, type EffectContext, RemoveMarkContext, StackContext } from '../context'
import {
  StatLevelMarkInstanceImpl,
  BaseStatLevelMark,
  CreateStatStageMark,
  type BaseMark,
  type MarkInstance,
} from '../mark'
import { Pet } from '../pet'
import { ContextPhase } from './base'
import { MarkStackPhase } from './MarkStackPhase'
import {
  assertDeferredMarkClock,
  bindMarkClock,
  durationForClock,
  isMarkBeingRemoved,
  rearmMarkClock,
  sameMarkClock,
  startsNextRound,
  usesPetWindow,
  type ActionClockBinding,
} from '../markClock'

export function addMark(context: AddMarkContext) {
  context.battle.phaseManager.run(new AddMarkPhase(context))
  return context.result
}

class AddMarkPhase extends ContextPhase<AddMarkContext> {
  protected executeOperation(): void {
    const context = this.event
    const battle = this.battle

    context.result = undefined
    // Apply OnBeforeAddMark effects
    battle.applyEffects(context, EffectTrigger.OnBeforeAddMark)
    if (!context.available) {
      return
    }

    const contract = markParameterContract(context.baseMark)
    const instanceParams = normalizeMarkInstanceParams(context.baseMark, context.instanceParams)
    contract?.assertInstalled(battle.configSystem)
    const clock =
      context.baseMark instanceof BaseStatLevelMark
        ? context.baseMark.config.durationClock
        : { ...context.baseMark.config, ...context.config }.durationClock
    const actionClock = bindMarkClock(clock, battle, context.target, context.sourceActor)
    if (context.deferredDamage) assertDeferredMarkClock(battle, context.deferredDamage, clock, actionClock)
    const parameterizedExisting = contract
      ? context.target.marks.find(mark =>
          matchesMarkApplication(mark, context.baseMark, context.deferredDamage, actionClock, clock),
        )
      : undefined
    if (parameterizedExisting && !sameMarkInstanceParams(parameterizedExisting.instanceParams, instanceParams)) {
      context.result = 'parameter-conflict'
      return
    }

    // Handle mutex group conflicts
    if (context.baseMark.config.mutexGroup) {
      // Get existing marks in the same mutex group
      const existingMarks = context.target.marks.filter(
        m =>
          m !== parameterizedExisting &&
          !isMarkBeingRemoved(m) &&
          m.config.mutexGroup === context.baseMark.config.mutexGroup,
      )

      // Remove all conflicting marks using RemoveMarkPhase
      existingMarks.forEach(mark => {
        const removeMarkContext = new RemoveMarkContext(context, mark)
        removeMark(removeMarkContext)
      })
    }

    // Create new mark instance
    const config = {
      id: battle.allocateEventId('mark') as markId,
      instanceParams,
      config: context.config,
      duration: context.duration ?? context.config?.duration,
      stack: context.stack ?? context.config?.maxStacks,
    }
    const newMark = context.baseMark.createInstance(config)
    if (actionClock) newMark.actionClock = actionClock
    newMark.deferredDamage = context.deferredDamage
    newMark.registerBattle(battle)

    // Check for existing stat level mark of the same stat type
    let existingStatLevelMark: StatLevelMarkInstanceImpl | undefined
    let existingOppositeMark: StatLevelMarkInstanceImpl | undefined

    if (newMark instanceof StatLevelMarkInstanceImpl && context.baseMark instanceof BaseStatLevelMark) {
      // For stat level marks, find by stat type instead of base id
      const baseStatLevelMark = context.baseMark as BaseStatLevelMark
      existingStatLevelMark = context.target.marks.find(
        mark =>
          mark instanceof StatLevelMarkInstanceImpl &&
          !isMarkBeingRemoved(mark) &&
          mark.base instanceof BaseStatLevelMark &&
          mark.base.statType === baseStatLevelMark.statType,
      ) as StatLevelMarkInstanceImpl | undefined

      // Check if it's an opposite mark (different sign)
      if (existingStatLevelMark && existingStatLevelMark.isOppositeMark(newMark)) {
        existingOppositeMark = existingStatLevelMark
        existingStatLevelMark = undefined
      }
    }

    // Check for existing mark of the same type (for non-stat level marks)
    const existingMark =
      existingStatLevelMark ||
      context.target.marks.find(mark =>
        matchesMarkApplication(mark, context.baseMark, context.deferredDamage, actionClock, clock),
      )

    if (existingMark || existingOppositeMark) {
      const targetMark = existingMark || existingOppositeMark!
      const strategy = targetMark.config.stackStrategy || StackStrategy.extend

      // Create StackContext with initial values (calculation will be done in MarkStackPhase)
      const stackPhase = new MarkStackPhase(
        battle,
        new StackContext(
          context,
          targetMark,
          newMark,
          targetMark.stack,
          durationForClock(targetMark),
          newMark.stack, // Initial values, will be calculated in MarkStackPhase
          durationForClock(newMark),
          strategy,
        ),
      )
      battle.phaseManager.run(stackPhase)
      if (stackPhase.outcome !== 'destination-lost') return
    }

    const target = context.target
    newMark.owner = target
    newMark.emitter = target.emitter
    rearmMarkClock(battle, newMark)
    try {
      contract?.installScope(battle.configSystem, newMark)
      battle.applyEffects(context, EffectTrigger.OnMarkCreated, newMark)
      battle.applyEffects(context, EffectTrigger.OnAnyMarkAdded)
    } catch (error) {
      battle.configSystem.releaseScope(newMark)
      throw error
    }
    // A creation hook can destroy the pending mark or install it on a different holder.
    const owner = newMark.owner
    if (!newMark.isActive || !owner) return
    if (!owner.marks.includes(newMark)) {
      if (newMark instanceof StatLevelMarkInstanceImpl && owner instanceof Pet) bindStatStage(newMark, owner)
      owner.marks.push(newMark)
    }
    battle.emitMessage(BattleMessageType.MarkApply, {
      baseMarkId: context.baseMark.id,
      target: owner instanceof Pet ? owner.id : 'battle',
      mark: newMark.toMessage(),
    })
  }
}

/** Ordinary marks and separate field positions can coexist on a battle. */
export function matchesMarkApplication(
  mark: MarkInstance,
  base: BaseMark,
  pending?: DeferredDamage,
  clock?: ActionClockBinding,
  durationClock?: MarkConfig['durationClock'],
): boolean {
  return (
    !isMarkBeingRemoved(mark) &&
    mark.baseId === base.id &&
    mark.deferredDamage?.target.playerId === pending?.target.playerId &&
    sameMarkClock(mark.actionClock, clock) &&
    usesPetWindow(mark.config.durationClock) === usesPetWindow(durationClock) &&
    startsNextRound(mark.config.durationClock) === startsNextRound(durationClock)
  )
}

export function addStatStage(
  context: EffectContext<EffectTrigger>,
  target: Pet,
  stat: StatTypeWithoutHp,
  level: number,
): void {
  addMark(new AddMarkContext(context, target, CreateStatStageMark(stat, level), level))
}

export function bindStatStage(mark: StatLevelMarkInstanceImpl, owner: Pet): void {
  mark.modifierCleanupFn?.()
  const modifier = new Modifier(
    DurationType.binding,
    `stat_stage_${mark.statType}_${mark.id}`,
    mark.stageMultiplier$,
    'percent',
    1000,
    mark,
  )
  mark.modifierCleanupFn = owner.attributeSystem.addModifier(mark.statType, modifier)
}
