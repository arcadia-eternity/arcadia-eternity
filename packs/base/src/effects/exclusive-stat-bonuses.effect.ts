import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import {
  actions,
  attributeModifierPoints,
  checks,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { repeatedUse } from './consecutive-uses'
import { requireMark } from './mark-queries'

const statBonusMarks = {
  spe: 'mark_xunjiedou',
  spa: 'mark_zhimingdou',
  spd: 'mark_shanbidou',
  def: 'mark_jianqiangdou',
} as const

const statBonusIds: ReadonlySet<string> = new Set(Object.values(statBonusMarks))
const BONUS_TAG = 'exclusive_flat_stat_bonus'
const FORCE_REPEAT_MARK = 'mark_zidongsheji'
const APPLY_FORCE_REPEAT = 'effect_skill_add_mark_self_force_repeat_for_3_rounds'
const hasForceRepeat = targets.ownerMarks
  .where(mark => mark.isActive && mark.baseId === FORCE_REPEAT_MARK)
  .condition(checks.exists())
const activeBonuses = targets.ownerMarks.where(mark => mark.isActive && statBonusIds.has(mark.baseId))
const actualTarget = contexts.skillUse.flatMap(use => (use.actualTarget ? [use.actualTarget] : []))
const repeatedSkill = defineEffectState({
  id: 'base:forced-repeat-skill-instance',
  type: 'string',
  default: '',
})
const stages = ['atk', 'def', 'spa', 'spd', 'spe'] as const

@effectGroup({ id: 'exclusive-stat-bonuses' })
export class ExclusiveStatBonusEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const confusion = requireMark(marks, 'mark_hunluan')
    const forceRepeat = requireMark(marks, FORCE_REPEAT_MARK)

    const grantBonus = (stat: keyof typeof statBonusMarks) => ({
      triggers: [EffectTrigger.OnHit] as const,
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(requireMark(marks, statBonusMarks[stat]))),
    })

    const applyBonus = (stat: keyof typeof statBonusMarks) => {
      const bonus = numberParam({ default: 75, tags: [BONUS_TAG] })
      return {
        triggers: [EffectTrigger.OnMarkCreated] as const,
        parameters: { bonus },
        apply: targets.ownerPet.apply(ops.addAttributeModifier(stat, 'delta', bonus.map(attributeModifierPoints))),
      }
    }

    const confusionChance = numberParam({
      default: 10,
      tags: ['skill_effect_probability'],
    })

    return defineEffects({
      effect_skill_add_mark_self_exclusive_flat_speed_bonus: grantBonus('spe'),
      effect_skill_add_mark_self_exclusive_flat_special_attack_bonus: grantBonus('spa'),
      effect_skill_add_mark_self_exclusive_flat_special_defense_bonus: grantBonus('spd'),
      effect_skill_add_mark_self_exclusive_flat_physical_defense_bonus: grantBonus('def'),
      effect_mark_apply_exclusive_speed_bonus: applyBonus('spe'),
      effect_mark_apply_exclusive_special_attack_bonus: applyBonus('spa'),
      effect_mark_apply_exclusive_special_defense_bonus: applyBonus('spd'),
      effect_mark_apply_exclusive_physical_defense_bonus: applyBonus('def'),
      effect_emblem_add_15_to_exclusive_flat_stat_bonuses: {
        triggers: [EffectTrigger.OnBattleStart],
        apply: targets.ownerPet.apply(ops.addTaggedParameterModifier(BONUS_TAG, 'delta', 15)),
      },
      effect_ability_heal_self_35_at_turn_end_with_exclusive_flat_bonus: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(conditions.ownerIsActive, activeBonuses.condition(checks.exists())),
        apply: targets.ownerPet.apply(ops.heal(35)),
      },
      effect_skill_add_1_multihit_if_consecutive_use: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.all(conditions.selfUsesSkill, repeatedUse),
        apply: contexts.skillUse.apply(ops.addMultihitResult(1)),
      },
      effect_skill_add_power_50_if_target_hp_below_quarter: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(
          conditions.selfUsesSkill,
          actualTarget.condition((_, pets) => pets.some(pet => pet.currentHp * 4 < pet.stat.maxHp)),
        ),
        apply: contexts.skillUse.apply(ops.addPower(50)),
      },
      effect_skill_add_mark_target_confusion_10_percent: {
        triggers: [EffectTrigger.OnHit],
        parameters: { confusionChance },
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(confusionChance)),
        apply: actualTarget.apply(ops.addMark(confusion)),
      },
      effect_skill_reduce_opponent_rage_10: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actualTarget.apply(ops.reduceRage(10)),
      },
      effect_skill_reduce_each_positive_target_stage_by_1: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          ...stages.map(stat =>
            actualTarget
              .where(pet => pet.marks.some(mark => mark.isActive && mark.baseId === `stat_stage_${stat}_up`))
              .apply(ops.changeStatStage(stat, -1)),
          ),
        ),
      },
      [APPLY_FORCE_REPEAT]: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, conditions.not(hasForceRepeat)),
        apply: targets.ownerPet.apply(ops.addMark(forceRepeat)),
      },
      effect_mark_capture_repeat_enabler: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: ctx => {
          const skill = contexts.nearestSkillUse(ctx)?.skill
          if (skill) ctx.ops.setEffectState(repeatedSkill, skill.id)
        },
      },
      effect_mark_replace_selected_skill_with_repeat_enabler: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: conditions.ownerUsesSkill,
        apply: ctx => {
          const id = ctx.getEffectState(repeatedSkill)
          const replacement = targets.selfSkills.where(skill => skill.id === id).first()
          contexts.skillUse.apply(ops.setSkill(replacement, true))(ctx)
        },
      },
    })
  }
}
