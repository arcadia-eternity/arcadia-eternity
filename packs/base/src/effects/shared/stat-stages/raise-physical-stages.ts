import { conditions, defineEffects, ops, targets } from '@arcadia-eternity/battle/authoring'
import { EffectTrigger } from '@arcadia-eternity/const'
import { opponentActiveValues, ownerPetValues } from '../attributes/pet-values'
import { opponentHasMark, ownerHasMark } from '../marks/mark-queries'
import { evenUse } from '../skills/consecutive-uses'
import { beforeSkillHit } from '../skills/skill-events'
import { chanceToChangeStage } from './chance-on-hit'
import { directSkillUse, stageProbabilities } from './probabilities'

export function buildRaisePhysicalStages() {
  return defineEffects({
    effect_skill_raise_atk_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_1_stage_10_percent: chanceToChangeStage(
      targets.ownerPet,
      'atk',
      1,
      stageProbabilities.raiseAtkStage10Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_atk_1_stage_15_percent: chanceToChangeStage(
      targets.ownerPet,
      'atk',
      1,
      stageProbabilities.raiseAtkStage15Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_atk_1_stage_20_percent: chanceToChangeStage(
      targets.ownerPet,
      'atk',
      1,
      stageProbabilities.raiseAtkStage20Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_atk_1_stage_5_percent: chanceToChangeStage(
      targets.ownerPet,
      'atk',
      1,
      stageProbabilities.raiseAtkStage5Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_atk_1_stage_after_2_uses: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
      evenUse,
    ),
    effect_skill_raise_atk_1_stage_if_anyinglingyu: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
      ownerHasMark('mark_anyinglingyu'),
    ),
    effect_skill_raise_atk_1_stage_if_has_shunliu: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
      ownerHasMark('mark_shunliu'),
    ),
    effect_skill_raise_atk_1_stage_if_opponent_male: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
      opponentActiveValues.hasGender('Male'),
    ),
    effect_skill_raise_atk_1_stage_on_crit: {
      triggers: [EffectTrigger.OnCritPreDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    },
    effect_skill_raise_atk_2_stage_if_male: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('atk', 2)),
      ownerPetValues.hasGender('Male'),
    ),
    effect_skill_raise_atk_20_percent: chanceToChangeStage(
      targets.ownerPet,
      'atk',
      1,
      stageProbabilities.raiseAtk20Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_def_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.ownerPet.apply(ops.changeStatStage('def', 1)),
    },
    effect_skill_raise_def_1_stage_20_percent: chanceToChangeStage(
      targets.ownerPet,
      'def',
      1,
      stageProbabilities.raiseDefStage20Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_def_1_stage_after_2_uses: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('def', 1)),
      evenUse,
    ),
    effect_skill_raise_def_1_stage_if_aideminyi: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('def', 1)),
      ownerHasMark('mark_aideminyi'),
    ),
    effect_skill_raise_def_1_stage_if_has_shunliu: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('def', 1)),
      ownerHasMark('mark_shunliu'),
    ),
    effect_skill_raise_def_1_stage_if_opponent_has_kaowen: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('def', 1)),
      opponentHasMark('mark_kaowen'),
    ),
  })
}
