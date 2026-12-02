import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { afterSkillCheck } from './skill-events'
// Reviewed native behavior; edit this TypeScript source directly.
import { actions, contexts, defineEffects, ops } from '@arcadia-eternity/battle/authoring'
import { ownerHasMark } from '../marks/mark-queries'
@effectGroup({ id: 'ignore-shield.generated' })
export class IgnoreShieldGeneratedEffects {
  static build() {
    return defineEffects({
      effect_skill_ignore_opponent_shield_if_has_shunliu: afterSkillCheck(
        actions.sequence(contexts.skillUse.apply(ops.setIgnoreShield())),
        ownerHasMark('mark_shunliu'),
      ),
    })
  }
}

export const generatedIgnoreShield = IgnoreShieldGeneratedEffects.build()
