import {
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { above, atMost, below, equalTo } from '../../attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../attributes/pet-values'
import { opponentHasMark, ownerHasMark, targetHasMark, skillTargetMarks } from '../../marks/mark-queries'
import { repeatBonus } from '../consecutive-uses'
import { addSkillPower, multiplySkillPower } from '../power'
import { afterOpponentSkill } from '../skill-queries'

export function buildConditionalMultipliers() {
  return defineEffects({
    effect_skill_power_4x_if_owner_has_status: multiplySkillPower(
      4,
      targets.ownerMarks.byMark({ tag: 'status' }).condition(checks.exists()),
    ),
    effect_skill_power_2x_if_height_above_100: multiplySkillPower(2, above(ownerPetValues.height, 100)),
    effect_skill_power_2x_if_height_gt_opponent: multiplySkillPower(
      2,
      above(ownerPetValues.height, opponentActiveValues.height),
    ),
    effect_skill_power_2x_if_height_lt_opponent: multiplySkillPower(
      2,
      below(ownerPetValues.height, opponentActiveValues.height),
    ),
    effect_skill_power_2x_if_hp_above_half: multiplySkillPower(
      2,
      above(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.5)),
    ),
    effect_skill_power_2x_if_hp_below_half: multiplySkillPower(
      2,
      below(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.5)),
    ),
    effect_skill_power_2x_if_hp_lt_opponent: multiplySkillPower(2, below(ownerPetValues.hp, opponentActiveValues.hp)),
    effect_skill_power_2x_if_last: multiplySkillPower(2, afterOpponentSkill),
    effect_skill_power_2x_if_oppoent_has_yinzhiwang: multiplySkillPower(2, opponentHasMark('mark_yinzhiwang')),
    effect_skill_power_2x_if_opponent_has_mark_haipa: multiplySkillPower(2, opponentHasMark('mark_haipa')),
    effect_skill_power_2x_if_opponent_has_mark_hunmi: multiplySkillPower(2, opponentHasMark('mark_hunmi')),
    effect_skill_power_2x_if_opponent_has_mark_jingshencuoluan_and_haipa: multiplySkillPower(
      2,
      opponentHasMark('mark_jingshencuoluan'),
      opponentHasMark('mark_haipa'),
    ),
    effect_skill_power_2x_if_opponent_has_mark_mabi: multiplySkillPower(2, opponentHasMark('mark_mabi')),
    effect_skill_power_2x_if_opponent_has_shield: multiplySkillPower(
      2,
      skillTargetMarks.byMark({ tag: 'shield' }).condition(checks.exists()),
    ),
    effect_skill_power_2x_if_opponent_hunluan: multiplySkillPower(2, opponentHasMark('mark_hunluan')),
    effect_skill_power_2x_if_opponent_is_bingdong: multiplySkillPower(2, opponentHasMark('mark_bingdong')),
    effect_skill_power_2x_if_opponent_mabi: multiplySkillPower(2, opponentHasMark('mark_mabi')),
    effect_skill_power_2x_if_opponent_shuimian: multiplySkillPower(2, opponentHasMark('mark_shuimian')),
    effect_skill_power_2x_if_opponent_shuimian_or_mabi: multiplySkillPower(
      2,
      skillTargetMarks.byMarkId(['mark_shuimian', 'mark_mabi']).condition(checks.exists()),
    ),
    effect_skill_power_2x_if_opponent_zhixi: multiplySkillPower(2, opponentHasMark('mark_zhixi')),
    effect_skill_power_2x_if_self_full_hp: multiplySkillPower(2, equalTo(ownerPetValues.hp, ownerPetValues.maxHp)),
    effect_skill_power_2x_opponent_below_quarter_hp: multiplySkillPower(
      2,
      atMost(opponentActiveValues.hp, opponentActiveValues.maxHpDividedBy(4)),
    ),
    effect_skill_power_2x_opponent_maxhp: multiplySkillPower(
      2,
      equalTo(opponentActiveValues.maxHp, opponentActiveValues.hp),
    ),
    effect_skill_power_2x_opponent_shaoshang: multiplySkillPower(2, targetHasMark('mark_shaoshang')),
    effect_skill_power_4x_10_percent: (() => {
      const parameters = {
        condition_1_1_percent: numberParam({ default: 10, tags: ['skill_effect_probability'], legacyAliases: [] }),
      }
      return {
        triggers: [EffectTrigger.AfterUseSkillCheck] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_1_percent)),
        ),
        apply: contexts.skillUse.apply(ops.amplifyPower(4)),
      }
    })(),
    effect_skill_power_4x_below_1_6_hp: multiplySkillPower(
      4,
      atMost(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(6)),
    ),
    effect_skill_power_4x_if_has_mark_chaojipenti: multiplySkillPower(4, ownerHasMark('mark_chaojipenti')),
    effect_skill_power_4x_if_has_mark_qianglipenti: multiplySkillPower(4, ownerHasMark('mark_qianglipenti')),
    effect_skill_power_4x_opponent_below_quarter_hp: multiplySkillPower(
      4,
      atMost(opponentActiveValues.hp, opponentActiveValues.maxHpDividedBy(4)),
    ),
    effect_skill_power_plus_50_if_opponent_has_kongjuzhinian: addSkillPower(50, opponentHasMark('mark_kongjuzhinian')),
    effect_skill_power2x_if_heavier: multiplySkillPower(2, above(ownerPetValues.weight, opponentActiveValues.weight)),
    effect_skill_power2x_if_higher_level: multiplySkillPower(
      2,
      above(ownerPetValues.level, opponentActiveValues.level),
    ),
    effect_skill_power2x_if_opponent_has_exceptional: multiplySkillPower(
      2,
      skillTargetMarks.byMark({ tag: 'exceptional' }).condition(checks.exists()),
    ),
    effect_skill_power2x_if_opponent_has_tongjiling_and_below_half_hp: multiplySkillPower(
      2,
      opponentHasMark('mark_tongjiling'),
      below(opponentActiveValues.hp, opponentActiveValues.maxHpTimes(0.5)),
    ),
    effect_skill_power2x_if_weight_above_99: multiplySkillPower(2, above(ownerPetValues.weight, 99)),
    effect_skill_power2x_vs_wind_psychic_fighting_trait: multiplySkillPower(
      2,
      targets.opponentActive.condition((_ctx, pets) =>
        pets.some(pet => pet.elements.some(element => ['Wind', 'Psychic', 'Fighting', 'Trait'].includes(element))),
      ),
    ),
    effect_skill_reduce_power_on_consecutive_hits_10_max_20: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      tags: ['xingzhili'],
      when: conditions.all(conditions.selfUsesSkill),
      apply: contexts.skillUse.apply(ops.addPower(repeatBonus(-10, 2))),
    },
  })
}
