import {
  conditions,
  EffectTrigger,
  ops,
  type Condition,
  type Parameter,
  type Pet,
  type Selector,
} from '@arcadia-eternity/battle/authoring'

export function chanceToChangeStage(
  target: Selector<Pet>,
  stat: Parameters<typeof ops.changeStatStage>[0],
  delta: -1 | 1,
  chance: Parameter<number>,
  sourceUsesSkill: Condition = conditions.selfUsesSkill,
) {
  return {
    triggers: [EffectTrigger.BeforeHit] as const,
    parameters: { chance },
    when: conditions.all(sourceUsesSkill, conditions.chance(chance)),
    apply: target.apply(ops.changeStatStage(stat, delta)),
  }
}
