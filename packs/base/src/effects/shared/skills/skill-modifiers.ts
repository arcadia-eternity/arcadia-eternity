import {
  EffectTrigger,
  ops,
  targets,
  type AttributeModifierOperation,
  type NumericInput,
  type SkillAttribute,
  type SkillModifierArguments,
} from '@arcadia-eternity/battle/authoring'

export function modifySkills<
  const A extends SkillAttribute,
  const O extends AttributeModifierOperation,
  const I extends NumericInput,
>(...args: SkillModifierArguments<A, O, I>) {
  return {
    triggers: [EffectTrigger.OnBattleStart] as const,
    apply: targets.ownerPet.apply(ops.addSkillModifier<A, O, I>(...args)),
  }
}
