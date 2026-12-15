import { actions, defineEffects, numberParam, ops, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { beforeSkillHit, chanceAcrossHits } from '../skills/skill-events'
import { chanceToChangeStage } from './chance-on-hit'
import { copyBoosts } from './positive-stages'
import { stageOperations } from './stage-operations'

function stageChance(percent: number) {
  return numberParam({ default: percent, tags: ['skill_effect_probability'] })
}

function stageAcrossHits(stat: Parameters<typeof ops.changeStatStage>[0], delta: -1 | 1, percent: number) {
  const chance = stageChance(percent)
  const target = delta === 1 ? targets.ownerPet : targets.opponentActive
  return {
    ...beforeSkillHit(target.apply(ops.changeStatStage(stat, delta)), chanceAcrossHits(chance)),
    parameters: { chance },
  }
}

@effectGroup({ id: 'additional-hit-stages' })
export class AdditionalStages {
  static build() {
    const chance = stageChance(20)
    const owner = targets.ownerPet
    return defineEffects({
      effect_skill_reduce_opponent_def_1_stage_10_percent_across_hits: stageAcrossHits('def', -1, 10),
      effect_skill_reduce_opponent_def_1_stage_20_percent_across_hits: stageAcrossHits('def', -1, 20),
      effect_skill_reduce_opponent_atk_1_stage_15_percent_across_hits: stageAcrossHits('atk', -1, 15),
      effect_skill_reduce_opponent_atk_1_stage_20_percent_across_hits: stageAcrossHits('atk', -1, 20),
      effect_skill_raise_atk_1_stage_20_percent_across_hits: stageAcrossHits('atk', 1, 20),
      effect_skill_raise_def_1_stage_20_percent_across_hits: stageAcrossHits('def', 1, 20),
      effect_skill_raise_spa_1_stage_20_percent_across_hits: stageAcrossHits('spa', 1, 20),
      effect_skill_raise_spd_1_stage_20_percent_across_hits: stageAcrossHits('spd', 1, 20),
      effect_skill_raise_spe_1_stage_20_percent_across_hits: stageAcrossHits('spe', 1, 20),
      effect_skill_raise_spd_1_stage_35_percent: chanceToChangeStage(owner, 'spd', 1, stageChance(35)),
      effect_skill_raise_def_1_stage_35_percent: chanceToChangeStage(owner, 'def', 1, stageChance(35)),
      effect_skill_raise_atk_1_stage_25_percent: chanceToChangeStage(owner, 'atk', 1, stageChance(25)),
      effect_skill_reduce_opponent_atk_1_stage_50_percent: chanceToChangeStage(
        targets.opponentActive,
        'atk',
        -1,
        stageChance(50),
      ),
      effect_skill_raise_spa_and_def_1_stage_20_percent: {
        ...beforeSkillHit(
          actions.sequence(owner.apply(ops.changeStatStage('spa', 1)), owner.apply(ops.changeStatStage('def', 1))),
          chanceAcrossHits(chance),
        ),
        parameters: { chance },
      },
      effect_skill_copy_positive_stages: {
        ...beforeSkillHit(copyBoosts()),
        operations: stageOperations('self', 'up'),
      },
      effect_skill_copy_positive_stages_capped_at_2: {
        ...beforeSkillHit(copyBoosts(2)),
        operations: stageOperations('self', 'up'),
      },
    })
  }
}
