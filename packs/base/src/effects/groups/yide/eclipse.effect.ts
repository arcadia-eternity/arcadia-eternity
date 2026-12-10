import {
  actions,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { activeOwnerMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const solar = 'mark_rishi'
const lunar = 'mark_yueshi'
const firstEntry = defineEffectState({ id: 'base:eclipse-has-entered', type: 'boolean', default: false })
const damageBalance = defineEffectState({ id: 'base:eclipse-round-damage-balance', type: 'number', default: 0 })

@effectGroup({ id: 'yide' })
export class EclipseEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const owner = targets.ownerPet
    const hasSolar = ownerHasActiveMark(solar)
    const hasLunar = ownerHasActiveMark(lunar)
    const add = (id: string) => owner.apply(ops.addMark(requireMark(marks, id)))
    const switchToSolar = actions.sequence(activeOwnerMarks(lunar).apply(ops.removeMark()), add(solar))
    const switchToLunar = actions.sequence(activeOwnerMarks(solar).apply(ops.removeMark()), add(lunar))
    const grantStarSurge = add('mark_xingyong')
    const extendStarSurge = targets.sourceMark.apply(ops.addMarkDuration(1))
    const skipReapplication = contexts.addMark.apply(ops.disableContext())
    const reduceIncomingDamage = changeDamagePercent(-35)
    const starfireChance = numberParam({ default: 45, tags: ['skill_effect_probability'] })
    const climaxChance = numberParam({ default: 20, tags: ['skill_effect_probability'] })
    return defineEffects({
      effect_ability_grant_solar_eclipse_on_first_entry: {
        triggers: [EffectTrigger.OnBattleStart, EffectTrigger.OnSwitchIn],
        when: ctx =>
          !ctx.getEffectState(firstEntry) &&
          (ctx.trigger === EffectTrigger.OnBattleStart
            ? conditions.ownerIsActive(ctx)
            : conditions.ownerSwitchesIn(ctx)),
        apply: actions.sequence(add(solar), ctx => ctx.ops.setEffectState(firstEntry, true)),
      },
      effect_ability_select_eclipse_by_round_damage_balance: {
        triggers: [EffectTrigger.TurnStart, EffectTrigger.OnDamage, EffectTrigger.TurnEnd],
        priority: -20,
        when: ctx => ctx.trigger === EffectTrigger.TurnStart || conditions.ownerIsActive(ctx),
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.TurnStart) {
            ctx.ops.setEffectState(damageBalance, 0)
            return
          }
          const balance = ctx.getEffectState(damageBalance)
          if (ctx.trigger === EffectTrigger.OnDamage) {
            const damage = ctx.parent
            const self = ctx.read(owner.first())
            const opponent = ctx.read(targets.opponentActive.first())
            if (!self || !opponent) return
            const lost = damage.result?.hpLoss ?? 0
            if (damage.origin.petId === self.id && damage.target === opponent) {
              ctx.ops.setEffectState(damageBalance, balance + lost)
            } else if (damage.origin.petId === opponent.id && damage.target === self) {
              ctx.ops.setEffectState(damageBalance, balance - lost)
            }
            return
          }
          if (balance > 0 && !hasSolar(ctx)) switchToSolar(ctx)
          if (balance < 0 && !hasLunar(ctx)) switchToLunar(ctx)
          ctx.ops.setEffectState(damageBalance, 0)
        },
      },
      effect_skill_heal_self_17_percent_max_hp_in_solar_eclipse: onSkillHit(
        owner.apply(ops.heal(owner.first().map(pet => Math.floor((pet.stat.maxHp * 17) / 100)))),
        hasSolar,
      ),
      effect_skill_add_power_50_in_lunar_eclipse: afterSkillCheck(contexts.skillUse.apply(ops.addPower(50)), hasLunar),
      effect_skill_grant_next_round_damage_reduction_in_solar_eclipse: onSkillHit(grantStarSurge, hasSolar),
      effect_mark_reduce_incoming_damage_35_percent_next_round: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage, EffectTrigger.OnBeforeAddMark],
        when: ctx =>
          conditions.markInCountingRound(ctx) &&
          (ctx.trigger === EffectTrigger.OnBeforeAddMark
            ? conditions.ownerReceivesMark(ctx) && ctx.parent.baseMark.id === 'mark_xingyong'
            : conditions.selfBeDamaged(ctx)),
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.OnBeforeAddMark) {
            // Extend the live protection without restarting the clock during this round.
            if (ctx.read(targets.sourceMark.first())?.duration === 1) extendStarSurge(ctx)
            skipReapplication(ctx)
          } else {
            reduceIncomingDamage(ctx)
          }
        },
      },
      effect_skill_add_mark_target_chanrao: onSkillHit(
        targets.skillTarget.apply(ops.addMark(requireMark(marks, 'mark_chanrao'))),
      ),
      effect_mark_lose_35_hp_at_turn_end_at_or_below_half_hp: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(
          conditions.ownerIsActive,
          owner.condition((_, pets) => pets.some(pet => pet.currentHp * 2 <= pet.stat.maxHp)),
        ),
        apply: owner.apply(ops.dealDamage(35)),
      },
      effect_skill_floor_damage_120_in_lunar_eclipse: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, hasLunar, nonEffectStrikeDamage),
        apply: contexts.damage.apply(ops.setDamageThreshold({ min: 120 })),
      },
      effect_skill_raise_priority_1_in_solar_eclipse: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, hasSolar),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_sure_hit_in_lunar_eclipse: afterSkillCheck(contexts.skillUse.apply(ops.setSureHit()), hasLunar),
      effect_skill_raise_def_in_solar_or_spa_in_lunar_eclipse_20_percent: {
        parameters: { chance: climaxChance },
        ...beforeSkillHit(
          actions.choose(
            hasSolar,
            owner.apply(ops.changeStatStage('def', 1)),
            actions.choose(hasLunar, owner.apply(ops.changeStatStage('spa', 1))),
          ),
          conditions.chance(climaxChance),
        ),
      },
      effect_skill_raise_spa_1_stage_in_solar_eclipse_45_percent: {
        parameters: { chance: starfireChance },
        ...beforeSkillHit(owner.apply(ops.changeStatStage('spa', 1)), hasSolar, conditions.chance(starfireChance)),
      },
      effect_skill_add_self_rage_20_in_lunar_eclipse: onSkillHit(owner.apply(ops.addRage(20)), hasLunar),
      effect_skill_sure_crit_in_lunar_eclipse: afterSkillCheck(contexts.skillUse.apply(ops.setSureCrit()), hasLunar),
      effect_emblem_reduce_xingrunshu_rage_cost_5: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, casts) => casts.some(cast => cast.skill.baseId === 'skill_xingrunshu')),
        ),
        apply: contexts.skillUse
          .property('rage')
          .apply(ops.assign(contexts.skillUse.select(cast => Math.max(0, cast.rage - 5)).first())),
      },
    })
  }
}
