import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { fieldHasMark, ownerHasActiveMark } from '../marks/mark-queries'
import { beforeSkillHit } from '../skills/skill-events'
// Reviewed native behavior; edit this TypeScript source directly.
import { actions, conditions, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'stat-stage-clears.generated' })
export class StatStageClearsGeneratedEffects {
  static build() {
    return defineEffects({
      effect_skill_clear_opponent_atk_spa_stage: beforeSkillHit(
        actions.sequence(
          targets.opponentActive.apply(ops.clearStatStages({ stats: ['atk', 'spa'], strategy: 'positive' })),
        ),
      ),
      effect_skill_clear_opponent_def_spd_stage: beforeSkillHit(
        actions.sequence(
          targets.opponentActive.apply(ops.clearStatStages({ stats: ['def', 'spd'], strategy: 'positive' })),
        ),
      ),
      effect_skill_clear_opponent_def_stage_if_has_mark_yinghua: beforeSkillHit(
        actions.sequence(targets.opponentActive.apply(ops.clearStatStages({ stats: ['def'], strategy: 'positive' }))),
        ownerHasActiveMark('mark_yinghua'),
      ),
      effect_skill_clear_opponent_spd_stage_if_has_mark_yinghua: beforeSkillHit(
        actions.sequence(targets.opponentActive.apply(ops.clearStatStages({ stats: ['spd'], strategy: 'positive' }))),
        ownerHasActiveMark('mark_yinghua'),
      ),
      effect_skill_clear_opponent_spe_stage: beforeSkillHit(
        actions.sequence(targets.opponentActive.apply(ops.clearStatStages({ stats: ['spe'], strategy: 'positive' }))),
      ),
      effect_skill_clear_self_negative_stage: beforeSkillHit(
        actions.sequence(targets.ownerPet.apply(ops.clearStatStages({ stats: [], strategy: 'negative' }))),
      ),
      effect_skill_clear_self_negative_stage_if_field_yemu: beforeSkillHit(
        actions.sequence(targets.ownerPet.apply(ops.clearStatStages({ stats: [], strategy: 'negative' }))),
        fieldHasMark('mark_global_yemu'),
      ),
      effect_skill_clear_stage: beforeSkillHit(
        actions.sequence(targets.ownerPet.apply(ops.clearStatStages({ stats: [], strategy: 'negative' }))),
      ),
      effect_skill_opponent_clear_stage: beforeSkillHit(
        actions.sequence(targets.opponentActive.apply(ops.clearStatStages({ stats: [], strategy: 'positive' }))),
      ),
      effect_skill_opponent_clear_stage_hit_or_miss: {
        triggers: [EffectTrigger.BeforeHit, EffectTrigger.OnMiss],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(targets.opponentActive.apply(ops.clearStatStages({ stats: [], strategy: 'positive' }))),
      },
      effect_skill_reverse_self_negative_stage: beforeSkillHit(
        actions.sequence(targets.ownerPet.apply(ops.reverseStatStages({ stats: [], strategy: 'negative' }))),
      ),
    })
  }
}

export const generatedStatStageClears = StatStageClearsGeneratedEffects.build()
