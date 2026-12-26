import {
  conditions,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { beforeSkillHit, onSkillHit } from '../skills/skill-events'

/** Targets and source lists are queried anew for each action, using the existing transfer lifecycle. */
@effectGroup({ id: 'mark-transfers' })
export class MarkTransfersEffects {
  static build() {
    const source = targets.sourceMark.first()
    const retained = defineEffectState({ id: 'base:multi-turn-retained', type: 'boolean', default: false })
    return defineEffects({
      // Apply once at creation or refresh. A multi-turn grant keeps its last remaining turn too.
      effect_mark_keep_on_switch_if_applied_for_multiple_turns: {
        operations: [{ operation: 'addMarkModifier', target: 'self' }],
        triggers: [EffectTrigger.OnMarkCreated, EffectTrigger.OnStack],
        when: ctx => {
          const mark = ctx.read(source)
          return (
            !!mark &&
            (ctx.trigger === EffectTrigger.OnMarkCreated || ctx.parent.existingMark === mark) &&
            mark.duration > 1 &&
            !ctx.getEffectState(retained)
          )
        },
        apply: ctx => {
          const mark = ctx.read(source)
          if (!mark) return
          targets.ownerPet.apply(
            ops.addMarkModifier({ target: 'self', markId: mark.baseId }, 'keepOnSwitchOut', 'override', true),
          )(ctx)
          ctx.ops.setEffectState(retained, true)
        },
      },
      effect_skill_transfer_debuff_stage_to_opponent: beforeSkillHit(
        targets.opponentActive.apply(ops.transferStatStages(targets.ownerPet.first(), { strategy: 'negative' })),
      ),
      effect_skill_transfer_status_marks_to_opponent: onSkillHit(
        targets.opponentActive.apply(ops.transferMarks(targets.ownerMarks.byMark({ tag: 'status' }).all())),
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
