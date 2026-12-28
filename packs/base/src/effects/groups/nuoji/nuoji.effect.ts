import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { physicalOrSpecialDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { activeOwnerMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const N_PLAN = 'mark_nuoji_njihua'
const B_PLAN = 'mark_nuoji_bjihua'
const NB_PLAN = 'mark_nuoji_nbjihua'
const DONG_FENG = 'mark_nuoji_dongfeng'
const WANSHI = 'mark_nuoji_wanshijubei'

@effectGroup({ id: 'nuoji' })
export class NuojiEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const nPlan = requireMark(marks, N_PLAN)
    const bPlan = requireMark(marks, B_PLAN)
    const nbPlan = requireMark(marks, NB_PLAN)
    const dongFeng = requireMark(marks, DONG_FENG)
    const countdown = requireMark(marks, 'mark_nuoji_dongfeng_countdown')
    const wanshi = requireMark(marks, WANSHI)
    const pendingHeal = requireMark(marks, 'mark_nuoji_dongfeng_heal')

    const nMarks = activeOwnerMarks(N_PLAN)
    const bMarks = activeOwnerMarks(B_PLAN)
    const nbMarks = activeOwnerMarks(NB_PLAN)
    const nActive = nMarks.condition(checks.exists())
    const bActive = bMarks.condition(checks.exists())
    const nbActive = nbMarks.condition(checks.exists())
    const nPlanActive = conditions.any(nActive, nbActive)
    const bPlanActive = conditions.any(bActive, nbActive)
    const planActive = conditions.any(nActive, bActive, nbActive)

    const removeN = nMarks.apply(ops.removeMark())
    const removeB = bMarks.apply(ops.removeMark())
    const removeNB = nbMarks.apply(ops.removeMark())

    const ownerPet = targets.ownerPet

    const windMarks = activeOwnerMarks(DONG_FENG)
    const incoming = contexts.switchPet.select(event => event.switchInPet)

    return defineEffects({
      effect_ability_add_rage_self_5_at_turn_end_with_any_plan: {
        triggers: [EffectTrigger.TurnEnd],
        priority: 0,
        when: conditions.all(conditions.ownerIsActive, planActive),
        apply: ownerPet.apply(ops.addRage(5)),
      },
      effect_emblem_add_dongfeng_countdown_on_battle_start_and_switch_in: {
        triggers: [EffectTrigger.OnBattleStart, EffectTrigger.OnOwnerSwitchIn],
        priority: 0,
        when: conditions.all(conditions.ownerIsActive, conditions.not(ownerHasActiveMark(countdown.id))),
        apply: ownerPet.apply(ops.addMark(countdown, { duration: 3 })),
      },
      effect_mark_add_dongfeng_on_duration_end: {
        triggers: [EffectTrigger.OnMarkDurationEnd],
        priority: 0,
        apply: ownerPet.apply(ops.addMark(dongFeng)),
      },
      effect_skill_replace_b_or_nb_plan_with_n_plan: afterSkillCheck(
        actions.sequence(removeB, removeNB, ownerPet.apply(ops.addMark(nPlan, { stack: 1 }))),
      ),
      effect_skill_replace_n_or_nb_plan_with_b_plan: afterSkillCheck(
        actions.sequence(removeN, removeNB, ownerPet.apply(ops.addMark(bPlan, { stack: 1 }))),
      ),
      effect_skill_add_mark_self_nb_plan_for_3_turns: afterSkillCheck(
        ownerPet.apply(ops.addMark(nbPlan, { stack: 1, duration: 3 })),
      ),
      effect_skill_add_power_40_with_n_or_nb_plan: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, nPlanActive),
        apply: contexts.skillUse.apply(ops.addPower(40)),
      },
      effect_skill_set_sure_hit_with_b_or_nb_plan: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, bPlanActive),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_set_2_hits_with_n_plan_without_nb_plan: afterSkillCheck(
        contexts.skillUse.apply(ops.setMultihit(2)),
        nActive,
        conditions.not(nbActive),
      ),
      effect_skill_set_3_hits_with_nb_plan: afterSkillCheck(contexts.skillUse.apply(ops.setMultihit(3)), nbActive),
      effect_skill_raise_priority_1_with_nb_plan: {
        triggers: [EffectTrigger.BeforeSort],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, nbActive),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_raise_priority_1_with_b_plan_without_nb_plan: {
        triggers: [EffectTrigger.BeforeSort],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, bActive, conditions.not(nbActive)),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_set_sure_hit_with_n_or_nb_plan: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, nPlanActive),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_add_damage_80_with_b_or_nb_plan: skillDamageBonus(80, bPlanActive),
      effect_skill_raise_priority_1_with_n_or_nb_plan: {
        triggers: [EffectTrigger.BeforeSort],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, nPlanActive),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_set_2_hits_with_b_or_nb_plan: afterSkillCheck(
        contexts.skillUse.apply(ops.setMultihit(2)),
        bPlanActive,
      ),
      effect_skill_remove_all_plans_and_heal_self_150: afterSkillCheck(
        actions.sequence(removeN, removeB, removeNB, ownerPet.apply(ops.heal(150))),
      ),
      effect_skill_raise_atk_1_stage_plus_spa_1_without_any_plan: beforeSkillHit(
        actions.choose(
          planActive,
          ownerPet.apply(ops.changeStatStage('atk', 1)),
          actions.sequence(
            ownerPet.apply(ops.changeStatStage('atk', 1)),
            ownerPet.apply(ops.changeStatStage('spa', 1)),
          ),
        ),
      ),
      effect_skill_add_mark_self_wanshijubei_after_check: afterSkillCheck(
        ownerPet.apply(ops.addMark(wanshi, { stack: 1 })),
      ),
      effect_skill_min_attack_damage_165_with_any_plan: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, planActive, physicalOrSpecialDamage),
        apply: contexts.damage.apply(ops.setDamageThreshold({ min: 165 })),
      },
      effect_skill_add_mark_self_dongfeng_after_check: afterSkillCheck(
        ownerPet.apply(ops.addMark(dongFeng, { stack: 1 })),
      ),
      effect_skill_add_power_25_with_n_or_nb_plan: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, nPlanActive),
        apply: contexts.skillUse.apply(ops.addPower(25)),
      },
      effect_skill_add_rage_self_20_on_hit_with_b_or_nb_plan: onSkillHit(ownerPet.apply(ops.addRage(20)), bPlanActive),
      effect_skill_add_damage_65_with_b_or_nb_plan: skillDamageBonus(65, bPlanActive),
      effect_mark_increase_attack_damage_dealt_20_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, physicalOrSpecialDamage),
        apply: changeDamagePercent(20),
      },
      effect_mark_increase_attack_damage_dealt_20_percent_without_n_plan: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, physicalOrSpecialDamage, conditions.not(nActive)),
        apply: changeDamagePercent(20),
      },
      effect_mark_reduce_damage_taken_20_percent_without_b_plan: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, conditions.not(bActive)),
        apply: changeDamagePercent(-20),
      },
      effect_mark_add_speed_50_on_creation: {
        triggers: [EffectTrigger.OnMarkCreated],
        priority: 0,
        apply: ownerPet.apply(ops.addAttributeModifier('spe', 'delta', 50)),
      },
      effect_mark_consume_dongfeng_at_turn_end_to_prepare_switch_in_heal: {
        triggers: [EffectTrigger.TurnEnd],
        priority: 0,
        when: conditions.all(
          conditions.ownerIsActive,
          windMarks.condition((_, marks) => marks.length > 0),
        ),
        apply: actions.sequence(windMarks.apply(ops.removeMark()), ownerPet.apply(ops.addMark(pendingHeal))),
      },
      effect_mark_heal_other_nuojibo_half_max_hp_on_switch_in_and_consume: {
        triggers: [EffectTrigger.OnSwitchIn],
        priority: 0,
        when: ctx => {
          const donor = ctx.read(ownerPet.first())
          const { origin, switchInPet } = ctx.parent
          return donor?.owner === origin && donor !== switchInPet && switchInPet.originalSpecies.id === 'pet_nuojibo'
        },
        apply: actions.sequence(incoming.apply(ops.healByMaxHp(50)), targets.sourceMark.apply(ops.removeMark())),
      },
    })
  }
}
