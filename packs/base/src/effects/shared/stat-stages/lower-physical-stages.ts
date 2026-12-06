import { combineMultihitPower } from '../skills/skill-queries'
import { conditions, defineEffects, numberParam, ops, targets, values } from '@arcadia-eternity/battle/authoring'
import { EffectTrigger } from '@arcadia-eternity/const'
import { below } from '../attributes/number-conditions'
import { opponentActiveValues } from '../attributes/pet-values'
import { ownerHasMark } from '../marks/mark-queries'
import { beforeSkillHit } from '../skills/skill-events'
import { chanceToChangeStage } from './chance-on-hit'
import { directSkillUse, stageProbabilities } from './probabilities'

export function buildLowerPhysicalStages() {
  const perHit = numberParam({ default: 15, tags: ['skill_effect_probability'] })
  const combined = numberParam({ default: 50, tags: ['skill_effect_probability'] })
  return defineEffects({
    effect_skill_reduce_opponent_def_1_stage_15_per_hit_or_50_combined: {
      triggers: [EffectTrigger.BeforeHit],
      parameters: { perHit, combined },
      when: conditions.all(directSkillUse, conditions.chance(values.choose(combineMultihitPower, combined, perHit))),
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_atk_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
    },
    effect_skill_reduce_opponent_atk_1_stage_10_percent: chanceToChangeStage(
      targets.opponentActive,
      'atk',
      -1,
      stageProbabilities.reduceOpponentAtkStage10Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_atk_1_stage_15_percent: chanceToChangeStage(
      targets.opponentActive,
      'atk',
      -1,
      stageProbabilities.reduceOpponentAtkStage15Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_atk_1_stage_20_percent: chanceToChangeStage(
      targets.opponentActive,
      'atk',
      -1,
      stageProbabilities.reduceOpponentAtkStage20Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_atk_1_stage_30_percent: chanceToChangeStage(
      targets.opponentActive,
      'atk',
      -1,
      stageProbabilities.reduceOpponentAtkStage30Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_atk_1_stage_5_percent: chanceToChangeStage(
      targets.opponentActive,
      'atk',
      -1,
      stageProbabilities.reduceOpponentAtkStage5Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_atk_1_stage_if_opponent_male: beforeSkillHit(
      targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
      opponentActiveValues.hasGender('Male'),
    ),
    effect_skill_reduce_opponent_def_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
    },
    effect_skill_reduce_opponent_def_1_stage_10_percent: chanceToChangeStage(
      targets.opponentActive,
      'def',
      -1,
      stageProbabilities.reduceOpponentDefStage10Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_def_1_stage_15_percent: chanceToChangeStage(
      targets.opponentActive,
      'def',
      -1,
      stageProbabilities.reduceOpponentDefStage15Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_def_1_stage_20_percent: chanceToChangeStage(
      targets.opponentActive,
      'def',
      -1,
      stageProbabilities.reduceOpponentDefStage20Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_def_1_stage_35_percent: chanceToChangeStage(
      targets.opponentActive,
      'def',
      -1,
      stageProbabilities.reduceOpponentDefStage35Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_def_1_stage_5_percent: chanceToChangeStage(
      targets.opponentActive,
      'def',
      -1,
      stageProbabilities.reduceOpponentDefStage5Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_def_1_stage_50_percent: chanceToChangeStage(
      targets.opponentActive,
      'def',
      -1,
      stageProbabilities.reduceOpponentDefStage50Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_def_1_stage_if_has_shunliu: beforeSkillHit(
      targets.opponentActive.apply(ops.changeStatStage('def', -1)),
      ownerHasMark('mark_shunliu'),
    ),
    effect_skill_reduce_opponent_def_1_stage_if_rage_lt_30: beforeSkillHit(
      targets.opponentActive.apply(ops.changeStatStage('def', -1)),
      below(targets.selfPlayer.select(player => player.currentRage).first(), 30),
    ),
    effect_skill_reduce_opponent_def_1_stage_if_wuzhezhixin: beforeSkillHit(
      targets.opponentActive.apply(ops.changeStatStage('def', -1)),
      ownerHasMark('mark_wuzhezhixin'),
    ),
  })
}
