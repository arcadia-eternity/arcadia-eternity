import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../attributes/pet-values'
// Reviewed native behavior; edit this TypeScript source directly.
import { actions, conditions, contexts, defineEffects, EffectTrigger, ops } from '@arcadia-eternity/battle/authoring'
import { ownerHasMark } from '../marks/mark-queries'
@effectGroup({ id: 'damage-thresholds.generated' })
export class DamageThresholdsGeneratedEffects {
  static build() {
    return defineEffects({
      effect_mark_damage_cap_half_max_hp: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.selfBeDamaged,
        apply: actions.sequence(
          contexts.damage.apply(
            ops.setDamageThreshold({
              max: ownerPetValues.maxHpDividedBy(2),
            }),
          ),
        ),
      },
      effect_skill_min_damage_100: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(contexts.damage.apply(ops.setDamageThreshold({ min: 100 }))),
      },
      effect_skill_min_damage_95: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(contexts.damage.apply(ops.setDamageThreshold({ min: 95 }))),
      },
      effect_skill_minimum_damage_100_if_aideminyi: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_aideminyi')),
        apply: actions.sequence(contexts.damage.apply(ops.setDamageThreshold({ min: 100 }))),
      },
      effect_skill_save_hp_to_1: {
        triggers: [EffectTrigger.OnDamageReplacement],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: contexts.damage.apply(ops.surviveDamage(1)),
      },
    })
  }
}

export const generatedDamageThresholds = DamageThresholdsGeneratedEffects.build()
