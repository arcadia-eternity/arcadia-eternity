import {
  conditions,
  defineEffects,
  defineEffectState,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { EffectTrigger } from '@arcadia-eternity/const'
import { opponentActiveValues } from '../attributes/pet-values'
import { changeDamageAmount } from '../damage/damage-actions'
import { nonEffectStrikeDamage } from '../damage/damage-conditions'
import { opponentHasMark, ownerHasMark } from '../marks/mark-queries'
import { evenUse } from '../skills/consecutive-uses'
import { beforeSkillHit } from '../skills/skill-events'
import { afterOpponentSkill } from '../skills/skill-queries'
import { chanceToChangeStage } from './chance-on-hit'
import { stageOf } from './positive-stages'
import { directSkillUse, stageProbabilities } from './probabilities'

export function buildLowerSpecialStages() {
  const chance = numberParam({ default: 35, tags: ['skill_effect_probability'] })
  const failed = defineEffectState({ id: 'base:spd-drop-failed', type: 'boolean', default: false })
  const defense = targets.skillTargetMarks.all().map(stageOf('spd'))
  return defineEffects({
    effect_skill_reduce_opponent_spd_1_stage_35_percent_else_add_50_damage: {
      triggers: [EffectTrigger.BeforeHit, EffectTrigger.OnBeforeCalculateDamage],
      operations: [
        { operation: 'changeStatStage', target: 'hitTarget', stat: 'spd', direction: 'down' },
        'modifyDamage',
      ],
      parameters: { chance },
      when: ctx =>
        conditions.selfUsesSkill(ctx) && (ctx.trigger === EffectTrigger.BeforeHit || nonEffectStrikeDamage(ctx)),
      apply: ctx => {
        if (ctx.trigger === EffectTrigger.BeforeHit) {
          const before = ctx.read(defense)
          if (conditions.chance(chance)(ctx)) targets.skillTarget.apply(ops.changeStatStage('spd', -1))(ctx)
          ctx.ops.setEffectState(failed, ctx.read(defense) >= before)
        } else if (ctx.getEffectState(failed)) {
          changeDamageAmount(50)(ctx)
        }
      },
    },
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
      ownerHasMark('mark_renzhezhixin'),
    ),
  })
}
