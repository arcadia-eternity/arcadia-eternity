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
import {
  AddMarkContext,
  type EffectContext,
  MarkTargetContext,
  RemoveMarkContext,
  StackContext,
  type SwitchPetContext,
} from '../context'
import { StatLevelMarkInstanceImpl, BaseStatLevelMark, type BaseMark, type MarkInstance } from '../mark'
import { Pet } from '../pet'
import { resolveMarkApplication } from '../eventModifiers'
import { assertMarkScope, markTarget, ownsMarkTarget, type MarkOwner } from '../markOwner'
import { ContextPhase } from './base'
import { MarkStackPhase } from './MarkStackPhase'
import {
  computedStageLevel,
  requireBattleInteger,
  type ComputedStageLevel,
  type SignedStageDeltaWrite,
} from '../numericDomain'
import {
  assertDeferredMarkClock,
  bindMarkClock,
  durationForClock,
  isMarkBeingRemoved,
  marksPendingTransfer,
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

    if (context.target instanceof Pet && context.target.frozenBy) return
    context.result = undefined
    context.validateCounts()
    resolveMarkApplication(context)
    // Apply OnBeforeAddMark effects
    battle.applyEffects(context, EffectTrigger.OnBeforeAddMark)
    if (!context.available || (context.target instanceof Pet && context.target.frozenBy)) {
      return
    }
    context.validateCounts()

    const contract = markParameterContract(context.baseMark)
    const instanceParams = normalizeMarkInstanceParams(context.baseMark, context.instanceParams)
    contract?.assertInstalled(battle.configSystem)
    const config =
      context.baseMark instanceof BaseStatLevelMark
        ? context.baseMark.config
        : { ...context.baseMark.config, ...context.config }
    if (!ownsMarkTarget(battle, context.target)) throw new Error('Foreign mark target')
    assertMarkScope(context.baseMark, context.target, config.isShield)
    const clock = config.durationClock
    const actionClock = bindMarkClock(clock, battle, context.target, context.sourceActor)
    if (context.deferredDamage) assertDeferredMarkClock(battle, context.deferredDamage, clock, actionClock)
    const findExisting = () =>
      context.target.marks.find(mark =>
        matchesMarkApplication(mark, context.baseMark, context.deferredDamage, actionClock, clock),
      )
    const existing = contract || config.mutexGroup ? findExisting() : undefined
    if (contract && existing && !sameMarkInstanceParams(existing.instanceParams, instanceParams)) {
      context.result = 'parameter-conflict'
      return
    }

    const createMark = () => {
      const mark = context.baseMark.createInstance({
        id: battle.allocateEventId('mark') as markId,
        instanceParams,
        config: context.config,
        duration: context.duration ?? context.config?.duration,
        stack: context.stack ?? context.config?.maxStacks,
      })
      mark.appliedBy = context.appliedBy
      return mark
    }
    const guardedMark = context.baseMark.effects.some(effect =>
      effect.triggers.includes(EffectTrigger.OnCheckMarkTarget),
    )
      ? createMark()
      : undefined
    if (guardedMark && !acceptsMarkTarget(context, guardedMark, context.target)) return

    const stackingTarget = contract || existing?.config.stackable ? existing : undefined
    if (!clearMarkConflicts(context, context.target, config.mutexGroup, stackingTarget)) return

    const newMark = guardedMark ?? createMark()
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
    const existingMark = existingStatLevelMark || findExisting()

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
      if (stackPhase.outcome !== 'destination-lost' || markConflicts(context.target, config.mutexGroup).length) return
    }

    if (config.stackable && !(newMark instanceof StatLevelMarkInstanceImpl) && newMark.stack > config.maxStacks)
      newMark.stack = config.maxStacks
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
      ...markTarget(owner),
      mark: newMark.toMessage(),
    })
  }
}

export function markConflicts(target: MarkOwner, group: string | undefined, keep?: MarkInstance): MarkInstance[] {
  if (!group) return []
  return target.marks.filter(mark => mark !== keep && !isMarkBeingRemoved(mark) && mark.config.mutexGroup === group)
}

export function clearMarkConflicts(
  context: AddMarkContext | EffectContext<EffectTrigger> | SwitchPetContext,
  target: MarkOwner,
  group: string | undefined,
  keep?: MarkInstance,
): boolean {
  const current = markConflicts(target, group, keep)
  if (!current.length) return true
  if (current.some(mark => !mark.config.destroyable || marksPendingTransfer.has(mark))) return false
  for (const mark of current) {
    if (mark.owner === target) removeMark(new RemoveMarkContext(context, mark))
  }
  return !markConflicts(target, group, keep).length
}

/** Only the incoming mark participates; transfer must not replay ordinary add or creation hooks. */
export function acceptsMarkTarget(
  parent: AddMarkContext | EffectContext<EffectTrigger> | SwitchPetContext,
  mark: MarkInstance,
  target: MarkOwner,
): boolean {
  const check = new MarkTargetContext(parent, target)
  check.battle.applyEffects(check, EffectTrigger.OnCheckMarkTarget, mark)
  return check.available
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
    !marksPendingTransfer.has(mark) &&
    mark.baseId === base.id &&
    mark.deferredDamage?.target.playerId === pending?.target.playerId &&
    sameMarkClock(mark.actionClock, clock) &&
    usesPetWindow(mark.config.durationClock) === usesPetWindow(durationClock) &&
    startsNextRound(mark.config.durationClock) === startsNextRound(durationClock)
  )
}

export function addStatStage<Delta extends number>(
  context: EffectContext<EffectTrigger>,
  target: Pet,
  stat: StatTypeWithoutHp,
  delta: Delta & NoInfer<SignedStageDeltaWrite<Delta>>,
): void {
  // The incoming mark starts at zero, so its initial level is the signed delta.
  const initialLevel: number = delta
  const level = initialLevel as ComputedStageLevel
  addMark(new AddMarkContext(context, target, BaseStatLevelMark[computedStageLevel](stat, level), level))
}

/** Reapply the signed level of an existing stage. */
export function reapplyStatStage(
  context: EffectContext<EffectTrigger>,
  target: Pet,
  mark: StatLevelMarkInstanceImpl,
): void {
  // The level already belongs to this mark. Copying it preserves its arithmetic provenance.
  const level = requireBattleInteger(mark.level, 'Stat stage level') as ComputedStageLevel
  addMark(new AddMarkContext(context, target, BaseStatLevelMark[computedStageLevel](mark.statType, level), level))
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
