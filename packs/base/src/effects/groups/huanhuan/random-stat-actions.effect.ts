import {
  actions,
  conditions,
  defineEffects,
  EffectTrigger,
  ops,
  selectFrom,
  targets,
  type Action,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { opponentActiveValues } from '../../shared/attributes/pet-values'
import { ownerHasMark } from '../../shared/marks/mark-queries'

/** Select first, then execute. Each selected action queries its target at execution time. */
function randomAction(...choices: readonly Action[]): Action {
  const chosen = selectFrom(choices).shuffled().first()
  return actions.custom(choices, ctx => ctx.read(chosen)?.(ctx))
}
const when = conditions.all(
  conditions.selfUsesSkill,
  ownerHasMark('mark_emblem_wuxing'),
  opponentActiveValues.hasGender('NoGender'),
)

/** Explicit candidates; the two flat historical choices correct eager action execution. */
@effectGroup({ id: 'random-stat-actions' })
export class RandomStatActionsEffects {
  static build() {
    return defineEffects({
      effect_skill_reduce_opponent_atk_or_spa_1_stage_if_opponent_nogender_and_self_has_wuxing: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 0,
        when,
        apply: randomAction(
          targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
          targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
        ),
      },
      effect_skill_raise_atk_or_spe_1_stage_if_opponent_nogender_and_self_has_wuxing: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 0,
        when,
        apply: randomAction(
          targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
          targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
        ),
      },
      effect_skill_reduce_opponent_atk_def_or_spa_spd_1_stage_if_opponent_nogender_and_self_has_wuxing: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 0,
        when,
        apply: randomAction(
          actions.sequence(
            targets.opponentActive.apply(ops.changeStatStage('atk', -1)),
            targets.opponentActive.apply(ops.changeStatStage('def', -1)),
          ),
          actions.sequence(
            targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
            targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
          ),
        ),
      },
    })
  }
}
