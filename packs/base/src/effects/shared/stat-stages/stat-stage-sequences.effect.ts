import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { opponentActiveValues, ownerPetValues } from '../attributes/pet-values'
import { ownerHasMark, ownerMarksById, targetMarksById } from '../marks/mark-queries'
import { beforeSkillHit } from '../skills/skill-events'
// Reviewed native behavior; edit this TypeScript source directly.
import {
  actions,
  conditions,
  defineEffects,
  EffectTrigger,
  ops,
  selectFrom,
  targets,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'stat-stage-sequences.generated' })
export class StatStageSequencesGeneratedEffects {
  static build() {
    return defineEffects({
      effect_mark_raise_def_1_when_hit_and_remove_self: {
        triggers: [EffectTrigger.OnDamage],
        priority: 0,
        when: conditions.selfBeDamaged,
        apply: actions.sequence(
          targets.ownerPet.apply(ops.changeStatStage('def', 1)),
          targets.sourceMark.apply(ops.removeMark()),
        ),
      },
      effect_skill_consume_heianwuzhi_reduce_opponent_spd_1_stage: beforeSkillHit(
        actions.sequence(
          targetMarksById('mark_heianwuzhi').apply(ops.consumeStacks(1)),
          targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
        ),
        (ctx: EffectFrame) => {
          const left = ctx.read(
            targetMarksById('mark_heianwuzhi')
              .select(mark => mark.stack)
              .all(),
          )
          const right = 0
          return right !== undefined && left.some(value => value > right)
        },
      ),
      effect_skill_consume_huanxiang_raise_spa_1_stage: beforeSkillHit(
        actions.sequence(
          ownerMarksById('mark_huanxiang').apply(ops.consumeStacks(1)),
          targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
        ),
        ownerHasMark('mark_huanxiang'),
      ),
      effect_skill_consume_huanxiang_raise_spd_1_stage: beforeSkillHit(
        actions.sequence(
          ownerMarksById('mark_huanxiang').apply(ops.consumeStacks(1)),
          targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
        ),
        ownerHasMark('mark_huanxiang'),
      ),
      effect_skill_raise_atk_1_stage_and_other_1_stage: beforeSkillHit(
        actions.sequence(
          targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
          targets.ownerPet.apply((ctx, pets) => {
            const stat = ctx.read(
              selectFrom(['def', 'spd', 'spa', 'spe'] as const)
                .shuffled()
                .first(),
            )
            if (stat !== undefined) ops.changeStatStage(stat, 1)(ctx, pets)
          }),
        ),
      ),
      effect_skill_raise_atk_def_1_stage_if_male: beforeSkillHit(
        actions.sequence(
          targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
          targets.ownerPet.apply(ops.changeStatStage('def', 1)),
        ),
        ownerPetValues.hasGender('Male'),
      ),
      effect_skill_raise_both_spe_1_stage: beforeSkillHit(
        actions.sequence(
          targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
          targets.opponentActive.apply(ops.changeStatStage('spe', 1)),
        ),
      ),
      effect_skill_raise_spa_spd_1_stage_if_female: beforeSkillHit(
        actions.sequence(
          targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
          targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
        ),
        ownerPetValues.hasGender('Female'),
      ),
      effect_skill_reduce_both_spa_1_stage: beforeSkillHit(
        actions.sequence(
          targets.ownerPet.apply(ops.changeStatStage('spa', -1)),
          targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
        ),
      ),
      effect_skill_reduce_opponent_atk_def_1_stage_if_opponent_male: beforeSkillHit(
        actions.sequence(
          targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
          targets.opponentActive.apply(ops.changeStatStage('def', -1)),
        ),
        opponentActiveValues.hasGender('Male'),
      ),
      effect_skill_reduce_opponent_spa_spd_1_stage_if_opponent_female: beforeSkillHit(
        actions.sequence(
          targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
          targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
        ),
        opponentActiveValues.hasGender('Female'),
      ),
    })
  }
}

export const generatedStatStageSequences = StatStageSequencesGeneratedEffects.build()
