import { actions, conditions, defineEffects, EffectTrigger } from '@arcadia-eternity/battle/authoring'
import { changeDamagePercent } from '../../damage/damage-actions'
import { ownerHasMark } from '../../marks/mark-queries'

export function buildFrozenDamage() {
  return defineEffects({
    effect_increase_damage_taken_once_50_percent_double_effect_if_frozen: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      consumesStacks: 1,
      when: conditions.selfBeDamaged,
      apply: actions.sequence(
        actions.choose(ownerHasMark('mark_bingdong'), changeDamagePercent(100), changeDamagePercent(50)),
      ),
    },
  })
}
