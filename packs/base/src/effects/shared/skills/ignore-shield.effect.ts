import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { beforeSkillHit } from './skill-events'
// Reviewed native behavior; edit this TypeScript source directly.
import { actions, contexts, defineEffects, ops } from '@arcadia-eternity/battle/authoring'
import { ownerHasMark } from '../marks/mark-queries'
@effectGroup({ id: 'ignore-shield.generated' })
export class IgnoreShieldGeneratedEffects {
  static build() {
    return defineEffects({
      effect_skill_ignore_opponent_shield_if_has_shunliu: beforeSkillHit(
        actions.choose(ownerHasMark('mark_shunliu'), contexts.skillUse.apply(ops.setIgnoreShield())),
      ),
    })
  }
}

export const generatedIgnoreShield = IgnoreShieldGeneratedEffects.build()
