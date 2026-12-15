import {
  defineEffects,
  conditions,
  contexts,
  targets,
  ops,
  stageDelta,
  stageLevel,
} from '@arcadia-eternity/battle/authoring'
import { EffectTrigger } from '@arcadia-eternity/const'

export function buildPassiveStages() {
  function extraSpecialDefenseStage(skillId: string) {
    return {
      triggers: [EffectTrigger.OnBeforeAddMark] as const,
      when: conditions.all(
        conditions.ownerAddsMark,
        conditions.ownerReceivesMark,
        conditions.statStageChange('spd', 'up'),
        ctx => {
          const skill = contexts.nearestSkillUse(ctx)?.skill
          return skill?.baseId === skillId && ctx.read(contexts.addMark.first())?.parent.source === skill
        },
        conditions.chance(20),
      ),
      apply: contexts.addMark.apply(
        ops.setStatLevelMarkLevel(contexts.addMark.select(event => stageLevel(event.stack + 1)).first()),
      ),
    }
  }

  return defineEffects({
    effect_ability_enhance_atk_when_spa_enhanced: {
      operations: [{ operation: 'changeStatStage', target: 'self', stat: 'atk', direction: 'up' }],
      triggers: [EffectTrigger.OnBeforeAddMark],
      priority: 0,
      when: conditions.all(conditions.ownerAddsMark, conditions.statStageChange('spa', 'up')),
      apply: targets.ownerPet.apply(
        ops.changeStatStage('atk', contexts.addMark.select(event => stageDelta(event.stack)).first()),
      ),
    },
    effect_ability_raise_spe_1_stage_when_dodge: {
      triggers: [EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.ownerIsHitTarget,
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_emblem_add_1_spd_stage_to_baonuan_20_percent: extraSpecialDefenseStage('skill_baonuan'),
    effect_emblem_add_1_spd_stage_to_rouruan_20_percent: extraSpecialDefenseStage('skill_rouruan'),
    effect_mark_reduce_opponent_atk_1_stage_when_fainted: {
      triggers: [EffectTrigger.OnDefeat],
      priority: 0,
      when: conditions.ownerIsDefeated,
      apply: targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
    },
    effect_mark_reduce_opponent_spe_1_stage_when_fainted: {
      triggers: [EffectTrigger.OnDefeat],
      priority: 0,
      when: conditions.ownerIsDefeated,
      apply: targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
    },
  })
}
