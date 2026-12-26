import { conditions, defineEffects, ops, targets, values } from '@arcadia-eternity/battle/authoring'
import { EffectTrigger } from '@arcadia-eternity/const'
import { ownerPetValues } from '../attributes/pet-values'
import { opponentHasMark, ownerHasMark } from '../marks/mark-queries'
import { evenUse } from '../skills/consecutive-uses'
import { beforeSkillHit } from '../skills/skill-events'
import { chanceToChangeStage } from './chance-on-hit'
import { directSkillUse, stageProbabilities } from './probabilities'

export function buildRaiseSpecialStages() {
  return defineEffects({
    effect_skill_raise_self_spa_1_stage_if_3_hits: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
      ctx => ctx.parent.multihitResult === 3 && ctx.parent.landedHitCount === 1,
    ),
    effect_skill_raise_self_spa_2_stage_if_has_shijianfaze: {
      triggers: [EffectTrigger.BeforeHit],
      priority: -1,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shijianfaze')),
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 2)),
    },
    effect_skill_raise_spd_1_stage_if_hp_below_half: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
      ownerPetValues.hpBelowFraction(2),
    ),
    effect_skill_raise_spa_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
    },
    effect_skill_raise_spa_1_stage_10_percent: chanceToChangeStage(
      targets.ownerPet,
      'spa',
      1,
      stageProbabilities.raiseSpaStage10Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_spa_1_stage_15_percent: chanceToChangeStage(
      targets.ownerPet,
      'spa',
      1,
      stageProbabilities.raiseSpaStage15Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_spa_1_stage_20_percent: chanceToChangeStage(
      targets.ownerPet,
      'spa',
      1,
      stageProbabilities.raiseSpaStage20Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_spa_1_stage_after_2_uses: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
      evenUse,
    ),
    effect_skill_raise_spa_1_stage_if_has_niliu: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
      ownerHasMark('mark_niliu'),
    ),
    effect_skill_raise_spa_1_stage_or_2_below_half_hp: {
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.ownerPet.apply(
        ops.changeStatStage(
          'spa',
          values.choose<1 | 2>(
            targets.ownerPet.condition((_, pets) => pets.some(pet => pet.currentHp * 2 < pet.stat.maxHp)),
            2,
            1,
          ),
        ),
      ),
    },
    effect_skill_raise_spa_1_stage_or_2_with_shuiliangbaohe: {
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.ownerPet.apply(
        ops.changeStatStage(
          'spa',
          values.choose<1 | 2>(
            targets.ownerMarks
              .byMarkId('mark_shuiliangbaohe')
              .condition((_, marks) => marks.some(mark => mark.isActive)),
            2,
            1,
          ),
        ),
      ),
    },
    effect_skill_raise_spa_2_stage_if_female: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spa', 2)),
      ownerPetValues.hasGender('Female'),
    ),
    effect_skill_raise_spd_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
    },
    effect_skill_raise_spd_1_stage_20_percent: chanceToChangeStage(
      targets.ownerPet,
      'spd',
      1,
      stageProbabilities.raiseSpdStage20Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_spd_1_stage_after_2_uses: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
      evenUse,
    ),
    effect_skill_raise_spd_1_stage_if_has_niliu: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
      ownerHasMark('mark_niliu'),
    ),
    effect_skill_raise_spd_1_stage_if_opponent_has_tongjiling: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
      opponentHasMark('mark_tongjiling'),
    ),
  })
}
