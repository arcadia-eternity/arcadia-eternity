import { conditions, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { beforeSkillHit, onSkillHit } from '../skills/skill-events'

/** Targets and source lists are queried anew for each action, using the existing transfer lifecycle. */
@effectGroup({ id: 'mark-transfers' })
export class MarkTransfersEffects {
  static build() {
    return defineEffects({
      effect_skill_transfer_debuff_stage_to_opponent: beforeSkillHit(
        targets.opponentActive.apply(ops.transferStatStages(targets.ownerPet.first(), { strategy: 'negative' })),
      ),
      effect_skill_transfer_status_marks_to_opponent: onSkillHit(
        targets.opponentActive.apply(
          ops.transferMarks(targets.ownerMarks.where(mark => mark.tags.includes('status')).all()),
        ),
      ),
      effect_mark_transfer_to_opponent_on_hit: {
        triggers: [EffectTrigger.OnHit],
        priority: 0,
        when: conditions.all(conditions.skillActorDiffersFromOwner, conditions.ownerIsHitTarget),
        apply: targets.skillActor.apply(ops.transferMarks(targets.sourceMark.all(), { stackBonus: 1 })),
      },
    })
  }
}
