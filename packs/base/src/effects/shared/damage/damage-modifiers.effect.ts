import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { buildAbilityAndEmblemModifiers } from './damage-modifiers/ability-and-emblem-modifiers'
import { buildMarkModifiers } from './damage-modifiers/mark-modifiers'
import { buildSkillModifiers } from './damage-modifiers/skill-modifiers'

@effectGroup({ id: 'damage-modifiers.generated' })
export class DamageModifiersGeneratedEffects {
  static build() {
    return Object.freeze({
      ...buildAbilityAndEmblemModifiers(),
      ...buildMarkModifiers(),
      ...buildSkillModifiers(),
    })
  }
}

export const generatedDamageModifierEffects = DamageModifiersGeneratedEffects.build()
