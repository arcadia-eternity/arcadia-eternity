import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { buildPassiveVitalActions } from './vital-actions/passive-vital-actions'
import { buildMarkVitalActions } from './vital-actions/mark-vital-actions'
import { buildSkillRageAndDamage } from './vital-actions/skill-rage-and-damage'
import { buildSkillHealthAndRage } from './vital-actions/skill-health-and-rage'

@effectGroup({ id: 'vital-actions.generated' })
export class VitalActionsGeneratedEffects {
  static build() {
    return Object.freeze({
      ...buildPassiveVitalActions(),
      ...buildMarkVitalActions(),
      ...buildSkillRageAndDamage(),
      ...buildSkillHealthAndRage(),
    })
  }
}

export const generatedVitalActions = VitalActionsGeneratedEffects.build()
