import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
// Reviewed SDK behavior; edit this TypeScript source directly.
import {
  UseSkillContext,
  defineEffects,
  EffectTrigger,
  conditions,
  targets,
  ops,
} from '@arcadia-eternity/battle/authoring'

const selfUsesSkill = conditions.all(ctx => ctx.parent instanceof UseSkillContext, conditions.selfUsesSkill)

function reduceOpponentRagePerTurn(amount: number) {
  return {
    triggers: [EffectTrigger.TurnEnd] as const,
    when: conditions.ownerIsActive,
    apply: targets.opponentActive.apply(ops.reduceRage(amount)),
  }
}

export const generatedInstantLiteralEffects = defineEffects({
  effect_mark_reduce_opponent_rage_5_per_turn: reduceOpponentRagePerTurn(5),
  effect_mark_reduce_opponent_rage_10_per_turn: reduceOpponentRagePerTurn(10),
  effect_emblem_guangming_heal_20_per_turn: {
    triggers: [EffectTrigger.TurnEnd],
    priority: 0,
    when: conditions.ownerIsActive,
    apply: targets.ownerPet.apply(ops.heal(20)),
  },
  effect_mark_add_rage_10_per_turn: {
    triggers: [EffectTrigger.TurnEnd],
    priority: 0,
    when: conditions.ownerIsActive,
    apply: targets.ownerPet.apply(ops.addRage(10)),
  },
  effect_mark_add_rage_35_per_turn: {
    triggers: [EffectTrigger.TurnEnd],
    priority: 0,
    when: conditions.ownerIsActive,
    apply: targets.ownerPet.apply(ops.addRage(35)),
  },
  effect_mark_add_rage_5_per_turn: {
    triggers: [EffectTrigger.TurnEnd],
    priority: 0,
    when: conditions.ownerIsActive,
    apply: targets.ownerPet.apply(ops.addRage(5)),
  },
  effect_mark_heal_40_per_turn: {
    triggers: [EffectTrigger.TurnEnd],
    priority: 0,
    when: conditions.ownerIsActive,
    apply: targets.ownerPet.apply(ops.heal(40)),
  },
  effect_mark_heal_self_50_turn_end: {
    triggers: [EffectTrigger.TurnEnd],
    priority: 0,
    when: conditions.ownerIsActive,
    apply: targets.ownerPet.apply(ops.heal(50)),
  },
  effect_skill_add_rage_10: {
    triggers: [EffectTrigger.OnHit],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.ownerPet.apply(ops.addRage(10)),
  },
  effect_skill_add_rage_15: {
    triggers: [EffectTrigger.OnHit],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.ownerPet.apply(ops.addRage(15)),
  },
  effect_skill_add_rage_20: {
    triggers: [EffectTrigger.OnHit],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.ownerPet.apply(ops.addRage(20)),
  },
  effect_skill_add_rage_25: {
    triggers: [EffectTrigger.OnHit],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.ownerPet.apply(ops.addRage(25)),
  },
  effect_skill_add_rage_30: {
    triggers: [EffectTrigger.OnHit],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.ownerPet.apply(ops.addRage(30)),
  },
  effect_skill_add_rage_30_hit_or_miss: {
    triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.ownerPet.apply(ops.addRage(30)),
  },
  effect_skill_add_rage_35: {
    triggers: [EffectTrigger.OnHit],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.ownerPet.apply(ops.addRage(35)),
  },
  effect_skill_heal_self_120_hp: {
    triggers: [EffectTrigger.OnHit],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.ownerPet.apply(ops.heal(120)),
  },
  effect_skill_reduce_opponent_rage_15: {
    triggers: [EffectTrigger.OnHit],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.opponentActive.apply(ops.reduceRage(15)),
  },
  effect_skill_reduce_opponent_rage_20: {
    triggers: [EffectTrigger.OnHit],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.opponentActive.apply(ops.reduceRage(20)),
  },
  effect_skill_reduce_opponent_rage_5: {
    triggers: [EffectTrigger.OnHit],
    priority: 0,
    when: selfUsesSkill,
    apply: targets.opponentActive.apply(ops.reduceRage(5)),
  },
})

@effectGroup({ id: 'instant-literals.generated' })
export class InstantLiteralsGeneratedEffects {
  static build() {
    return generatedInstantLiteralEffects
  }
}
