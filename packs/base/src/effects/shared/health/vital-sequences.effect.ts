import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { buildMarkReactions } from './vital-sequences/mark-reactions'
import { buildSkillConsumption } from './vital-sequences/skill-consumption'

@effectGroup({ id: 'vital-sequences.generated' })
export class VitalSequencesGeneratedEffects {
  static build() {
    return Object.freeze({
      ...buildMarkReactions(),
      ...buildSkillConsumption(),
    })
  }
}

export const generatedVitalSequences = VitalSequencesGeneratedEffects.build()
