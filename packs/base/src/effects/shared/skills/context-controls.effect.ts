import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { above, atMost } from '../attributes/number-conditions'
import { ownerPetValues } from '../attributes/pet-values'
import { afterSkillCheck, beforeSkillHit } from './skill-events'
// Reviewed native behavior; edit this TypeScript source directly.
import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { opponentHasMark } from '../marks/mark-queries'
@effectGroup({ id: 'context-controls.generated' })
export class ContextControlsGeneratedEffects {
  static build() {
    return defineEffects({
      effect_block_damage_under_60: {
        triggers: [EffectTrigger.OnDamageReplacement],
        priority: 0,
        when: conditions.all(
          conditions.selfBeDamaged,
          atMost(contexts.damage.select(event => event.damageResult).first(), 60),
        ),
        apply: actions.sequence(contexts.damage.apply(ops.preventDamage())),
      },
      effect_mark_confuse: afterSkillCheck(
        actions.sequence(contexts.skillUse.apply(ops.setActualTarget(targets.ownerPet.first()))),
        conditions.markInCountingRound,
      ),
      effect_mark_prevent_damage: {
        triggers: [EffectTrigger.OnDamageReplacement],
        priority: 0,
        when: conditions.sourceOwnsEvent,
        apply: actions.sequence(contexts.damage.apply(ops.preventDamage())),
      },
      effect_skill_ignore_opponent_stat_if_hp_above_quarter: beforeSkillHit(
        actions.sequence(contexts.skillUse.apply(ops.setIgnoreStageStrategy('positive'))),
        above(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.25)),
      ),
      effect_skill_ignore_stat_opponent_has_mark_kuihuazhongzi: beforeSkillHit(
        actions.sequence(contexts.skillUse.apply(ops.setIgnoreStageStrategy('positive'))),
        opponentHasMark('mark_kuihuazhongzi'),
      ),
    })
  }
}

export const generatedContextControls = ContextControlsGeneratedEffects.build()
