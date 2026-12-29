import { completeFusion } from '../fusion'
import { changeRage } from './rage'
import { addMark } from './AddMarkPhase'
import { z } from 'zod'
import { ElementSchema } from '../content/schema/element'
import { BaseMark, BaseStatLevelMark } from '../mark'
import {
  EffectTrigger,
  Category,
  BattleMessageType,
  DamageType,
  ELEMENT_CHART,
  matchupMultiplier,
  type DamageOrigin,
  type Element,
  IgnoreStageStrategy,
} from '@arcadia-eternity/const'
import type { Battle } from '../battle'
import type { SkillInstance } from '../skill'
import type { Pet } from '../pet'
import { ContextPhase } from './base'
import { DamagePhase, promoteSurvivors } from './damage'
import { PhaseType } from '../config'
import {
  AddMarkContext,
  DamageContext,
  type EffectContext,
  UseSkillContext,
  RageContext,
  TurnContext,
} from '../context'
import { MarkCleanupPhase } from './MarkCleanupPhase'
import { finiteMagnitude, settleMagnitude } from '../modifierMath'
import { requireBattleInteger } from '../numericDomain'
import { startsNextRound } from '../markClock'

export class SkillPhase extends ContextPhase<UseSkillContext> {
  override readonly phaseType = PhaseType.Skill

  protected executeOperation(): void {
    const context = this.event
    const battle = this.battle
    if (context.parent instanceof TurnContext) context.parent.appledContexts.push(context)

    if (context.pet.frozenBy) return
    context.skill.appeared = true

    battle.applyEffects(context, EffectTrigger.OnSkillAttempt)
    context.updateActualTarget()
    battle.applyEffects(context, EffectTrigger.BeforeUseSkillCheck)

    // Check if skill can be used
    if (context.pet.currentHp <= 0 || !context.pet.isAlive || !context.available || !context.actualTarget) {
      promoteSurvivors(battle)
      battle.emitMessage(BattleMessageType.SkillUseFail, {
        user: context.pet.id,
        skill: context.skill.id,
        reason: !context.pet.isAlive ? 'faint' : !context.actualTarget ? 'invalid_target' : 'disabled',
      })
      return
    }

    // Check rage requirement
    const rage = context.triggered?.freeRage ? 0 : settleMagnitude(context.rage, 'skill rage cost')
    context.rage = rage
    if (context.pet.currentRage < rage) {
      promoteSurvivors(battle)
      battle.emitMessage(BattleMessageType.SkillUseFail, {
        user: context.pet.id,
        skill: context.skill.id,
        reason: 'no_rage',
      })
      return
    }

    // Like FightTurnResultParser.updateMainPosition, promote both combatants.
    // This changes presentation and the next target, never the underlying rage slots.
    if (context.origin.doubles && context.pet.isActive()) {
      const defender = context.actualTarget
      if (defender.owner?.doubles && defender.owner !== context.origin && defender.isActive()) {
        defender.owner.activePet = defender
      }
      context.origin.activePet = context.pet
    }

    // Emit skill use message
    battle.emitMessage(BattleMessageType.SkillUse, {
      user: context.pet.id,
      target: context.selectTarget,
      skill: context.skill.id,
      baseSkill: context.skill.baseId,
      rage,
    })

    const directDamage: DamageContext[] = []
    let totalHpLoss = 0
    context.landedHitCount = 0
    try {
      // Consume rage
      if (!context.triggered?.freeRage) changeRage(new RageContext(context, context.pet, 'skill', 'reduce', rage))

      // Apply after skill check effects
      battle.applyEffects(context, EffectTrigger.AfterUseSkillCheck)

      // BeforeMultiHit effects can inspect the first strike. Preserve its RNG order.
      context.updateHitResult()
      context.updateMultihitResult()
      context.updateCritResult()
      if (!context.hitResult) context.crit = false

      battle.applyEffects(context, EffectTrigger.BeforeMultiHit)

      // Retain the rolled count for combo effects and damage provenance. Only the strike is merged.
      const combined = battle.combineMultihitPower && context.category !== Category.Status && context.multihitResult > 1

      let firstStrike = true
      let landedCrit = false
      for (; context.currentHitCount <= context.multihitResult; context.currentHitCount++) {
        if (!context.pet.isAlive || !context.actualTarget.isAlive) break
        // Charge the attempt independently of damage evaluation, including misses and status moves.
        battle.executionBudget.chargeComputation()
        if (!firstStrike) {
          context.updateHitResult()
          context.updateCritResult()
        }
        firstStrike = false
        if (!context.hitResult) {
          context.crit = false
          battle.emitMessage(BattleMessageType.SkillMiss, {
            user: context.pet.id,
            target: (context.hitTarget ?? context.actualTarget).id,
            skill: context.skill.id,
            reason: 'accuracy',
            ...(!combined && context.multihitResult > 1 && { strike: context.currentHitCount }),
          })
          battle.applyEffects(context, EffectTrigger.OnMiss)
        } else {
          context.landedHitCount++
          battle.applyEffects(context, EffectTrigger.BeforeHit)

          // Calculate damage for non-status moves
          if (context.category !== Category.Status && !context.damageDeferred) {
            if (combined) context.amplifyPower(context.multihitResult)
            if (context.actualTarget)
              Object.assign(context, calculateSkillDamage(battle, context.pet, context.actualTarget, context))

            if (context.crit) battle.applyEffects(context, EffectTrigger.OnCritPreDamage)
            battle.applyEffects(context, EffectTrigger.PreDamage)

            const damageContext = makeSkillDamageContext(context, context.skill, context.actualTarget, context)
            directDamage.push(damageContext)
            battle.phaseManager.run(new DamagePhase(damageContext, undefined, Number.MAX_SAFE_INTEGER - totalHpLoss))
            totalHpLoss = requireBattleInteger(totalHpLoss + damageContext.result!.hpLoss, 'Total skill HP loss', 0)
          }

          landedCrit ||= context.crit
          battle.applyEffects(context, EffectTrigger.OnHit)
        }
        if (combined) context.currentHitCount = context.multihitResult
      }

      // Cast-wide hooks must not mistake a trailing miss for a wholly missed skill.
      const landedHit = context.landedHitCount > 0
      context.hitResult = landedHit
      context.crit = landedCrit
      battle.applyEffects(context, EffectTrigger.AfterSkillHits)

      // Hit reward rage for non-status moves
      if (context.category !== Category.Status && landedHit) {
        changeRage(new RageContext(context, context.pet, 'skillHit', 'add', 15))
      }
    } finally {
      battle.phaseManager.run(new MarkCleanupPhase(battle, context.parent as TurnContext))

      const hits = directDamage.flatMap(hit => (hit.result ? [hit.result] : []))
      context.damageSummary = Object.freeze({
        hits: Object.freeze(hits),
        totalHpLoss: hits.reduce((total, hit) => requireBattleInteger(total + hit.hpLoss, 'Total skill HP loss', 0), 0),
      })
      battle.applyEffects(context, EffectTrigger.SkillUseEnd)
      promoteSurvivors(battle)

      battle.emitMessage(BattleMessageType.SkillUseEnd, {
        user: context.pet.id,
        landedHitCount: context.landedHitCount,
      })
    }

    if (context.pendingFusion) {
      completeFusion(context.pendingFusion)
      delete context.pendingFusion
    }

    // Each cast has its own message group; all follow-ups share the original action window.
    for (const request of context.followUpCasts) {
      const { skill } = request
      const cast = new UseSkillContext(context.parent, context.origin, context.pet, skill.target, skill, request)
      cast.triggeredBy = context
      cast.updateActualTarget()
      if (!cast.pet.isActive() || !cast.pet.isAlive || !cast.actualTarget?.isActive() || !cast.actualTarget.isAlive)
        continue
      battle.phaseManager.run(new SkillPhase(cast))
    }
  }
}

interface SkillDamageFormula {
  category: Category
  power: number
  element: Element
  ignoreStageStrategy: IgnoreStageStrategy
  crit: boolean
  stabMultiplier: number
  critMultiplier: number
  minimumTypeMultiplier?: number
}

/** A one-shot view of the current combatants, shared by immediate hits and mark expiry. */
export function calculateSkillDamage(battle: Battle, attacker: Pet, target: Pet, formula: SkillDamageFormula) {
  const attack = attacker.actualStat
  const defense = target.getEffectiveStat(false, formula.ignoreStageStrategy)
  const physical =
    formula.category === Category.Physical || (formula.category === Category.Climax && attack.atk > attack.spa)
  // An effective defense of zero stays observable as zero. Only the damage divisor has a floor of one.
  const divisor = Math.max(1, requireBattleInteger(physical ? defense.def : defense.spd, 'Effective defense', 0))
  const ratio = finiteMagnitude((physical ? attack.atk : attack.spa) / divisor, 'attack-defense ratio')
  const damageType = physical ? DamageType.Physical : DamageType.Special
  const typeMultiplier = Math.max(
    finiteMagnitude(formula.minimumTypeMultiplier ?? 0, 'minimum type multiplier'),
    finiteMagnitude(
      matchupMultiplier(battle.elementMultipliers ?? ELEMENT_CHART, formula.element, target),
      'type multiplier',
    ),
  )
  const power = settleMagnitude(formula.power, 'skill power')
  const base = Math.floor(finiteMagnitude((((2 * target.level) / 5 + 2) * power * ratio) / 50 + 2, 'base skill damage'))
  const stab = attacker.elements.includes(formula.element)
    ? finiteMagnitude(formula.stabMultiplier, 'STAB multiplier')
    : 1
  const critical = formula.crit ? finiteMagnitude(formula.critMultiplier, 'critical damage multiplier') : 1
  return {
    damageType,
    typeMultiplier,
    baseDamage: Math.floor(finiteMagnitude(base * typeMultiplier * stab * critical, 'typed skill damage')),
    randomFactor: finiteMagnitude(battle.random() * 0.15 + 0.85, 'damage random factor'),
  }
}

/** Construct one skill-formula strike; the parent can equally be an identity-bearing mark expiry. */
export function makeSkillDamageContext(
  parent: UseSkillContext | EffectContext<EffectTrigger>,
  skill: SkillInstance,
  target: Pet,
  hit: ReturnType<typeof calculateSkillDamage> & Pick<UseSkillContext, 'crit' | 'ignoreShield' | 'element'>,
  origin?: DamageOrigin,
): DamageContext {
  const proposal = new DamageContext(
    parent,
    skill,
    target,
    hit.baseDamage,
    hit.damageType,
    hit.crit,
    hit.typeMultiplier,
    hit.ignoreShield,
    hit.randomFactor,
    undefined,
    undefined,
    undefined,
    hit.element,
    origin,
  )
  if (parent instanceof UseSkillContext) {
    for (const { sourceId, delta } of parent.paidDamageBonuses.splice(0)) proposal.addModified(0, delta, sourceId)
  }
  return proposal
}

const sourcePolicy = z.enum(['any', 'alive', 'active'])
const sourceOptions = {
  sourcePolicy: sourcePolicy.optional(),
  capturePower: z.boolean().optional(),
}
const optionsSchema = z.union([
  z.strictObject({
    afterTurns: z
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER - 1),
    ...sourceOptions,
  }),
  z.strictObject({ afterActions: z.int().positive(), ...sourceOptions }),
])
export type DeferredDamageOptions = z.input<typeof optionsSchema>

const id = z.string().min(1)
const descriptor = z
  .strictObject({
    kind: z.literal('damage'),
    evaluation: z.literal('on-trigger'),
    timing: z.enum(['turn-end-mark-expiry', 'action-mark-expiry']),
    id,
    origin: z
      .strictObject({ petId: id, skillId: id, skillInstanceId: id, skillSequenceId: z.int().nonnegative().optional() })
      .readonly(),
    target: z.strictObject({ kind: z.literal('active'), playerId: id }).readonly(),
    formula: z
      .strictObject({
        category: z.enum([Category.Physical, Category.Special, Category.Climax]),
        element: ElementSchema,
        tags: z.array(z.string()).readonly(),
        definitionPower: z.number().nonnegative(),
        capturedPower: z.number().nonnegative().optional(),
        combinedHits: z.int().min(2).optional(),
        ignoreStageStrategy: z.enum(IgnoreStageStrategy),
        ignoreShield: z.boolean(),
        sureCrit: z.boolean(),
      })
      .readonly(),
    sourcePolicy,
  })
  .readonly()
export type DeferredDamage = z.output<typeof descriptor>
export function readDeferredDamage(value: unknown): DeferredDamage {
  return descriptor.parse(value)
}

export function deferSkillDamage(
  effect: EffectContext<EffectTrigger>,
  cast: UseSkillContext,
  holder: BaseMark,
  options: DeferredDamageOptions,
): void {
  if (effect.trigger !== EffectTrigger.BeforeHit || effect.parent !== cast || effect.battle !== cast.battle)
    throw new Error('Deferred skill damage requires the current BeforeHit context')
  if (!(holder instanceof BaseMark) || holder instanceof BaseStatLevelMark)
    throw new Error('Deferred damage requires an ordinary mark prototype')
  if (cast.category === Category.Status || !cast.actualTarget?.owner)
    throw new Error('Deferred damage requires a damaging skill with an owned target')
  if (cast.damageDeferred) return
  const timing = optionsSchema.parse(options)
  const { sourcePolicy: policy = 'any', capturePower = false } = timing
  const clock = holder.config.durationClock
  if (startsNextRound(clock)) throw new Error('Deferred skill damage afterTurns requires an application-round clock')
  const actionDelay = 'afterActions' in timing
  if (
    actionDelay
      ? !clock || clock.kind === 'globalRound' || clock.bind !== 'source'
      : clock && clock.kind !== 'globalRound'
  )
    throw new Error('Deferred skill damage requires a clock matching its delays; action clocks must bind to source')
  // The casting round ticks global marks. A scheduled window skips action marks applied within it.
  const duration = 'afterActions' in timing ? timing.afterActions : timing.afterTurns + 1
  const application = new AddMarkContext(effect, cast.battle, holder, 1, duration, {
    ...holder.config,
    duration,
    persistent: false,
    destroyable: true,
  })
  application.sourceActor = cast.pet
  application.deferredDamage = readDeferredDamage({
    kind: 'damage',
    evaluation: 'on-trigger',
    timing: actionDelay ? 'action-mark-expiry' : 'turn-end-mark-expiry',
    id: cast.battle.allocateEventId('deferred'),
    origin: {
      petId: cast.pet.id,
      skillId: cast.skill.baseId,
      skillInstanceId: cast.skill.id,
      skillSequenceId: cast.battle.phaseManager.messageAnchors.get(cast),
    },
    target: { kind: 'active', playerId: cast.actualTarget.owner.id },
    formula: {
      category: cast.category,
      element: cast.element,
      tags: cast.skill.tags,
      definitionPower: settleMagnitude(cast.skill.base.power, 'skill definition power'),
      ...(cast.battle.combineMultihitPower && cast.multihitResult > 1 ? { combinedHits: cast.multihitResult } : {}),
      ...(capturePower ? { capturedPower: settleMagnitude(cast.power, 'captured skill power') } : {}),
      ignoreStageStrategy: cast.skill.base.ignoreOpponentStageStrategy,
      ignoreShield: cast.skill.ignoreShield,
      sureCrit: cast.skill.sureCrit,
    },
    sourcePolicy: policy,
  })
  // A cancelled mark application also consumes the cast. It cannot fall back to immediate damage.
  cast.damageDeferred = true
  addMark(application)
}
