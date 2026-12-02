import { actions, defineEffects, ops, targets } from '@arcadia-eternity/battle/authoring'
import { fieldHasMark } from '../../marks/mark-queries'
import { beforeSkillHit } from '../../skills/skill-events'

export function buildFieldStatReversal() {
  return defineEffects({
    effect_skill_clear_opponent_spe_up_reverse_if_field_yemu: beforeSkillHit(
      actions.sequence(
        actions.choose(
          fieldHasMark('mark_global_yemu'),
          targets.opponentActive.apply(ops.reverseStatStages({ stats: ['spe'], strategy: 'positive' })),
          targets.opponentActive.apply(ops.clearStatStages({ stats: ['spe'], strategy: 'positive' })),
        ),
      ),
    ),
  })
}
