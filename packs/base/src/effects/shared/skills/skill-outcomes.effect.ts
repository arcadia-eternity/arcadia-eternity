import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { buildPassiveHitAndEvasion } from './skill-outcomes/passive-hit-and-evasion'
import { buildAccuracyAndCriticalRate } from './skill-outcomes/accuracy-and-critical-rate'
import { buildSureCritical } from './skill-outcomes/sure-critical'
import { buildSureHit } from './skill-outcomes/sure-hit'

@effectGroup({ id: 'skill-outcomes.generated' })
export class SkillOutcomesGeneratedEffects {
  static build() {
    return Object.freeze({
      ...buildPassiveHitAndEvasion(),
      ...buildAccuracyAndCriticalRate(),
      ...buildSureCritical(),
      ...buildSureHit(),
    })
  }
}

export const generatedSkillOutcomeEffects = SkillOutcomesGeneratedEffects.build()
