import { conditions, defineEffects, ops, stageDelta, targets } from '@arcadia-eternity/battle/authoring'
import { EffectTrigger } from '@arcadia-eternity/const'
import { ownerHasMark, ownerMarksById } from '../marks/mark-queries'
import { beforeSkillHit } from '../skills/skill-events'
import { chanceToChangeStage } from './chance-on-hit'
import { directSkillUse, stageProbabilities } from './probabilities'

export function buildSpeedAndStatAssignment() {
  return defineEffects({
    effect_skill_reduce_opponent_spe_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
    },
    effect_skill_reduce_opponent_spe_1_stage_15_percent: chanceToChangeStage(
      targets.opponentActive,
      'spe',
      -1,
      stageProbabilities.reduceOpponentSpeStage15Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spe_1_stage_20_percent: chanceToChangeStage(
      targets.opponentActive,
      'spe',
      -1,
      stageProbabilities.reduceOpponentSpeStage20Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spe_1_stage_35_percent: chanceToChangeStage(
      targets.opponentActive,
      'spe',
      -1,
      stageProbabilities.reduceOpponentSpeStage35Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spe_1_stage_5_percent: chanceToChangeStage(
      targets.opponentActive,
      'spe',
      -1,
      stageProbabilities.reduceOpponentSpeStage5Percent.chance,
      directSkillUse,
    ),
    effect_skill_reduce_opponent_spe_2_stage_if_shijianfaze: {
      triggers: [EffectTrigger.BeforeHit],
      priority: -1,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shijianfaze')),
      apply: targets.opponentActive.apply(ops.changeStatStage('spe', -2)),
    },
    effect_skill_set_self_spa_to_atk: {
      operations: [{ operation: 'changeStatStage', target: 'self', stat: 'spa', direction: 'up' }],
      ...beforeSkillHit(
        targets.ownerPet.apply(
          ops.changeStatStage(
            'spa',
            ownerMarksById('stat_stage_atk_up')
              .select(mark => mark.stack)
              .all()
              .map(amounts => stageDelta(amounts[0] ?? 0)),
          ),
        ),
        ownerHasMark('stat_stage_atk_up'),
      ),
    },
  })
}
