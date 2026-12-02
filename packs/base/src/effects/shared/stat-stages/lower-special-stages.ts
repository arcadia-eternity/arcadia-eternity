import { defineEffects, ops, targets } from '@arcadia-eternity/battle/authoring'
import { EffectTrigger } from '@arcadia-eternity/const'
import { opponentActiveValues } from '../attributes/pet-values'
import { opponentHasMark, ownerHasMark } from '../marks/mark-queries'
import { evenUse } from '../skills/consecutive-uses'
import { beforeSkillHit } from '../skills/skill-events'
import { afterOpponentSkill } from '../skills/skill-queries'
import { chanceToChangeStage } from './chance-on-hit'
import { directSkillUse, stageProbabilities } from './probabilities'

export function buildLowerSpecialStages() {
  return defineEffects({
    effect_skill_reduce_opponent_spa_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
    },
    effect_skill_reduce_opponent_spa_1_stage_10_percent: chanceToChangeStage(
      targets.opponentActive,
      'spa',
      -1,
      stageProbabilities.reduceOpponentSpaStage10Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spa_1_stage_15_percent: chanceToChangeStage(
      targets.opponentActive,
      'spa',
      -1,
      stageProbabilities.reduceOpponentSpaStage15Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spa_1_stage_20_percent: chanceToChangeStage(
      targets.opponentActive,
      'spa',
      -1,
      stageProbabilities.reduceOpponentSpaStage20Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spa_1_stage_5_percent: chanceToChangeStage(
      targets.opponentActive,
      'spa',
      -1,
      stageProbabilities.reduceOpponentSpaStage5Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spa_1_stage_if_bingdong: beforeSkillHit(
      targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
      opponentHasMark('mark_bingdong'),
    ),
    effect_skill_reduce_opponent_spa_1_stage_if_has_niliu: beforeSkillHit(
      targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
      ownerHasMark('mark_niliu'),
    ),
    effect_skill_reduce_opponent_spa_1_stage_if_opponent_female: beforeSkillHit(
      targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
      opponentActiveValues.hasGender('Female'),
    ),
    effect_skill_reduce_opponent_spa_1_stage_if_opponent_has_kaowen_and_last: beforeSkillHit(
      targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
      opponentHasMark('mark_kaowen'),
      afterOpponentSkill,
    ),
    effect_skill_reduce_opponent_spd_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
    },
    effect_skill_reduce_opponent_spd_1_stage_10_percent: chanceToChangeStage(
      targets.opponentActive,
      'spd',
      -1,
      stageProbabilities.reduceOpponentSpdStage10Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spd_1_stage_15_percent: chanceToChangeStage(
      targets.opponentActive,
      'spd',
      -1,
      stageProbabilities.reduceOpponentSpdStage15Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spd_1_stage_20_percent: chanceToChangeStage(
      targets.opponentActive,
      'spd',
      -1,
      stageProbabilities.reduceOpponentSpdStage20Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spd_1_stage_25_percent: chanceToChangeStage(
      targets.opponentActive,
      'spd',
      -1,
      stageProbabilities.reduceOpponentSpdStage25Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spd_1_stage_30_percent: chanceToChangeStage(
      targets.opponentActive,
      'spd',
      -1,
      stageProbabilities.reduceOpponentSpdStage30Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spd_1_stage_5_percent: chanceToChangeStage(
      targets.opponentActive,
      'spd',
      -1,
      stageProbabilities.reduceOpponentSpdStage5Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spd_1_stage_50_percent: chanceToChangeStage(
      targets.opponentActive,
      'spd',
      -1,
      stageProbabilities.reduceOpponentSpdStage50Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spd_1_stage_consecutive_2_times: beforeSkillHit(
      targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
      evenUse,
    ),
    effect_skill_reduce_opponent_spd_1_stage_if_renzhezhixin: beforeSkillHit(
      targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
      opponentHasMark('mark_renzhezhixin'),
    ),
  })
}
