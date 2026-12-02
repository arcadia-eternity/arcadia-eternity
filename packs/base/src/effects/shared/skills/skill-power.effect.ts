import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { buildPassivePower } from './skill-power/passive-power'
import { buildAddedPower } from './skill-power/added-power'
import { buildMarkAndFieldMultipliers } from './skill-power/mark-and-field-multipliers'
import { buildConditionalMultipliers } from './skill-power/conditional-multipliers'

@effectGroup({ id: 'skill-power.generated' })
export class SkillPowerGeneratedEffects {
  static build() {
    return Object.freeze({
      ...buildPassivePower(),
      ...buildAddedPower(),
      ...buildMarkAndFieldMultipliers(),
      ...buildConditionalMultipliers(),
    })
  }
}

export const generatedSkillPowerEffects = SkillPowerGeneratedEffects.build()
