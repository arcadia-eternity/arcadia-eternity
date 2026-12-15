import {
  actions,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
  values,
  type Action,
  type MarkRelationDeclaration,
  type Parameter,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markCount, markOnHit, stackAmount } from '../../shared/marks/apply-mark'
import { modifyReceivedMark } from '../../shared/marks/mark-application'
import { activeOwnerMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit } from '../../shared/skills/skill-events'
import { nonStatusSkillUse } from '../../shared/skills/skill-queries'

const fearChance = numberParam({ default: 80, markId: 'mark_kongju', tags: ['skill_effect_probability'] })

type NumericInput = Parameters<typeof ops.addRage>[0]

const RESERVE = 'mark_youling'
const SURGE = 'mark_kuanghuanshike'
const LIGHT_WARD = 'mark_buxieanguang'
const REGENERATION = 'mark_yanhuizhongjie'
const SURGE_COST = 11
const reserve = activeOwnerMarks(RESERVE)
const reserveQuantity = reserve.first().attribute('stack')
const surge = ownerHasActiveMark(SURGE)
const summonRelations = [
  { operation: 'check', target: 'self', markId: [SURGE, RESERVE] },
  { operation: 'add', target: 'self', markId: RESERVE },
] as const
const stats = ['atk', 'def', 'spa', 'spd', 'spe'] as const
const randomStat = values.randomInt(0, stats.length - 1)
const summonDamageBonus = defineEffectState({
  id: 'base:summon-reserve-strike-bonus',
  type: 'boolean',
  default: false,
})

function randomStage(delta: 1 | -1) {
  const target = delta === 1 ? targets.ownerPet : targets.skillTarget
  const modifyStage = stats.map(stat => target.apply(ops.changeStatStage(stat, delta)))
  return (ctx => {
    modifyStage[ctx.read(randomStat)]?.(ctx)
  }) satisfies Action
}

@effectGroup({ id: 'summon-reserve' })
export class SummonReserveEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const reserveMark = requireMark(marks, RESERVE)
    const surgeMark = requireMark(marks, SURGE)
    const lightWardMark = requireMark(marks, LIGHT_WARD)
    const regenerationMark = requireMark(marks, REGENERATION)
    const fearMark = requireMark(marks, 'mark_kongju')
    const darknessMark = requireMark(marks, 'mark_global_yemu')
    const reserveStacks = stackAmount(3, RESERVE)
    const duration = markCount(3, LIGHT_WARD)
    const rage = numberParam({ default: 15, role: 'rageGain' })

    const applySurge = targets.ownerPet.apply(ops.addMark(surgeMark))
    const spendSurgeReserve = reserve.apply(ops.consumeStacks(SURGE_COST))
    const heal17 = targets.ownerPet.apply(
      ops.heal(
        targets.ownerPet
          .first()
          .attribute('maxHp')
          .map(hp => Math.floor(hp * 0.17)),
      ),
    )
    const clearStatus = targets.ownerMarks.byMark({ tag: ['status', 'exceptional'] }).apply(ops.removeMark())
    const raiseDefense = targets.ownerPet.apply(ops.changeStatStage('def', 1))
    const raiseSpecialDefense = targets.ownerPet.apply(ops.changeStatStage('spd', 1))
    const applyFear = targets.skillTarget.apply(ops.addMark(fearMark))
    const rollFear = conditions.chance(fearChance)

    function summon(amount: NumericInput) {
      const addReserve = targets.ownerPet.apply(ops.addMark(reserveMark, { stack: amount }))
      return (ctx: Parameters<Action>[0]) => {
        if (surge(ctx)) return 0
        const before = ctx.read(reserveQuantity) ?? 0
        addReserve(ctx)
        return (ctx.read(reserveQuantity) ?? 0) - before
      }
    }

    function summonOnHit(
      amount: NumericInput,
      threshold = 0,
      bonus?: Action,
      relation?: MarkRelationDeclaration,
      parameters: Record<string, Parameter<number>> = {},
    ) {
      const addReserve = summon(amount)
      const requiredGain = threshold ? markCount(threshold, RESERVE) : undefined
      return {
        parameters: requiredGain ? { ...parameters, requiredGain } : parameters,
        markRelations: relation ? [...summonRelations, relation] : summonRelations,
        triggers: [EffectTrigger.OnHit] as const,
        when: conditions.selfUsesSkill,
        apply: (ctx: Parameters<Action>[0]) => {
          const gained = addReserve(ctx)
          if (!requiredGain || gained >= ctx.read(requiredGain)) bonus?.(ctx)
        },
      }
    }

    const summonForDamage = summon(values.randomInt(1, 2))
    const damagePercent = numberParam({ default: 25, role: 'damagePercent' })
    const applyDamageBonus = changeDamagePercent(damagePercent)
    const damageThreshold = markCount(2, RESERVE)
    const defenseThreshold = markCount(3, RESERVE)

    return defineEffects({
      effect_ability_spend_11_summon_reserve_after_hits_to_enter_surge: {
        triggers: [EffectTrigger.AfterSkillHits],
        when: conditions.all(conditions.selfUsesSkill, conditions.not(surge)),
        apply: ctx => {
          if ((ctx.read(reserveQuantity) ?? 0) < SURGE_COST) return
          applySurge(ctx)
          if (surge(ctx)) spendSurgeReserve(ctx)
        },
      },
      effect_emblem_add_one_summon_reserve_to_pending_grant: modifyReceivedMark(RESERVE, 'stack', 'delta', 1),
      effect_mark_summon_surge_apply_evasion_100_free_non_climax_and_attack_priority_1: {
        triggers: [EffectTrigger.OnMarkCreated],
        rebindOnOwnerTransfer: true,
        apply: actions.sequence(
          targets.ownerPet.apply(ops.addAttributeModifier('evasion', 'delta', 100)),
          targets.ownerPet.apply(ops.addSkillModifier({ exceptCategory: 'Climax' }, 'rage', 'override', 0)),
          targets.ownerPet.apply(ops.addSkillModifier({ exceptCategory: 'Status' }, 'priority', 'delta', 1)),
        ),
      },
      effect_mark_set_strike_minimum_type_multiplier_1: afterSkillCheck(
        contexts.skillUse.apply(ops.setMinimumTypeMultiplier(1)),
        nonStatusSkillUse,
      ),
      effect_skill_gain_summon_reserve_3_on_hit: {
        ...summonOnHit(reserveStacks),
        parameters: { stack: reserveStacks },
      },
      effect_skill_deal_extra_70_if_strike_hp_loss_below_70: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          contexts.damageResult.condition((_, results) => results.some(result => result.hpLoss < 70)),
        ),
        apply: contexts.damage.flatMap(event => [event.target]).apply(ops.dealDamage(70)),
      },
      effect_skill_reduce_one_random_target_stat_stage: beforeSkillHit(randomStage(-1)),
      effect_skill_gain_summon_reserve_1_to_4_and_guard_light_at_3: summonOnHit(
        values.randomInt(1, 4),
        3,
        targets.ownerPet.apply(ops.addMark(lightWardMark, { duration })),
        { operation: 'add', target: 'self', markId: LIGHT_WARD, parameters: { duration } },
        { duration },
      ),
      effect_skill_gain_summon_reserve_1_to_3_and_fear_80_percent_at_3: summonOnHit(
        values.randomInt(1, 3),
        3,
        ctx => {
          if (rollFear(ctx)) applyFear(ctx)
        },
        { operation: 'add', target: 'skillTarget', markId: fearMark.id, parameters: { probability: fearChance } },
        { chance: fearChance },
      ),
      effect_skill_gain_summon_reserve_1_to_6_and_heal_17_percent_clear_status_at_4: {
        ...summonOnHit(values.randomInt(1, 6), 4, actions.sequence(heal17, clearStatus), {
          operation: 'remove',
          target: 'self',
          mark: { tag: ['status', 'exceptional'] },
        }),
        operations: [
          { operation: 'addMark', target: 'self' },
          { operation: 'heal', target: 'self' },
          { operation: 'removeMark', target: 'self' },
        ],
      },
      effect_skill_gain_summon_reserve_1_to_2_and_add_25_percent_damage_at_2: {
        parameters: { damagePercent, requiredGain: damageThreshold },
        markRelations: summonRelations,
        triggers: [EffectTrigger.BeforeHit, EffectTrigger.OnBeforeCalculateDamage],
        when: ctx =>
          conditions.selfUsesSkill(ctx) && (ctx.trigger === EffectTrigger.BeforeHit || nonEffectStrikeDamage(ctx)),
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.BeforeHit) {
            ctx.ops.setEffectState(summonDamageBonus, summonForDamage(ctx) >= ctx.read(damageThreshold))
          } else if (ctx.getEffectState(summonDamageBonus)) {
            applyDamageBonus(ctx)
          }
        },
      },
      effect_skill_gain_summon_reserve_1_to_2_and_raise_def_raise_spd_at_3: {
        parameters: { requiredGain: defenseThreshold },
        markRelations: summonRelations,
        ...beforeSkillHit(
          (() => {
            const addReserve = summon(values.randomInt(1, 2))
            return (ctx: Parameters<Action>[0]) => {
              raiseDefense(ctx)
              if (addReserve(ctx) >= ctx.read(defenseThreshold)) raiseSpecialDefense(ctx)
            }
          })(),
        ),
      },
      effect_skill_add_10_damage_per_summon_reserve: skillDamageBonus(reserveQuantity.map(stack => stack * 10)),
      effect_skill_clear_summon_reserve_after_hits: {
        triggers: [EffectTrigger.AfterSkillHits],
        priority: 10,
        when: conditions.selfUsesSkill,
        apply: reserve.apply(ops.removeMark()),
      },
      effect_skill_gain_summon_reserve_1_to_9_and_restore_15_rage: {
        ...summonOnHit(values.randomInt(1, 9), 0, targets.ownerPet.apply(ops.addRage(rage))),
        parameters: { rage },
      },
      effect_skill_gain_summon_reserve_1_to_5_and_raise_random_stat_set_darkness_at_3: summonOnHit(
        values.randomInt(1, 5),
        3,
        actions.sequence(randomStage(1), contexts.battle.apply(ops.addMark(darknessMark))),
        { operation: 'add', target: 'field', markId: darknessMark.id },
      ),
      effect_skill_gain_summon_reserve_1_to_3_and_clear_negative_stages_at_2: summonOnHit(
        values.randomInt(1, 3),
        2,
        targets.ownerPet.apply(ops.clearStatStages({ strategy: 'negative' })),
      ),
      effect_mark_heal_self_13_percent_max_hp_on_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: targets.ownerPet.apply(
          ops.heal(
            targets.ownerPet
              .first()
              .attribute('maxHp')
              .map(hp => Math.floor(hp * 0.13)),
          ),
        ),
      },
      effect_skill_add_mark_self_three_round_recovery_13_percent: markOnHit(targets.ownerPet, regenerationMark),
    })
  }
}
