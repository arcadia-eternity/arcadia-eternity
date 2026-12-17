import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import {
  defineEffects,
  EffectTrigger,
  conditions,
  contexts,
  numberParam,
  ops,
  targets,
  type Condition,
} from '@arcadia-eternity/battle/authoring'

function healingModifier(percent: number, when: Condition = conditions.selfBeHealed) {
  return {
    triggers: [EffectTrigger.OnBeforeHeal] as const,
    when,
    apply: contexts.heal.apply(ops.modifyHeal({ percent, delta: 0 })),
  }
}

function receivedHealingReduction(percent: number) {
  const healPercent = numberParam({ default: percent, role: 'healPercent' })
  return {
    triggers: [EffectTrigger.OnMarkCreated] as const,
    rebindOnOwnerTransfer: true,
    parameters: { healPercent },
    apply: targets.ownerPet.apply(
      ops.addEventModifier({ event: 'heal', field: 'amount', target: 'self' }, 'percent', healPercent),
    ),
  }
}

/** Current YAML candidates. Fresh instances support independent catalogs and restore. */
@effectGroup({ id: 'heal-modifiers' })
export class HealModifiersEffects {
  static build() {
    return defineEffects({
      effect_mark_decrease_heal: receivedHealingReduction(-15),
      effect_mark_increase_heal_20_percent: healingModifier(20),
      effect_mark_increase_heal_40_percent: healingModifier(40),
      effect_mark_reduce_healing_50_percent: receivedHealingReduction(-50),
      effect_emblem_20percent_double_heal: healingModifier(
        100,
        conditions.all(conditions.selfBeHealed, conditions.chance(20)),
      ),
    })
  }
}

export const officialHealModifierEffects = HealModifiersEffects.build()
