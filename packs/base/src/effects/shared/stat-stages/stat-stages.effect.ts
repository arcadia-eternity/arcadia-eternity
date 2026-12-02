import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { buildPassiveStages } from './passive-stages'
import { buildRaisePhysicalStages } from './raise-physical-stages'
import { buildRaiseSpecialStages } from './raise-special-stages'
import { buildRaiseSpeed } from './raise-speed'
import { buildLowerPhysicalStages } from './lower-physical-stages'
import { buildLowerSpecialStages } from './lower-special-stages'
import { buildSpeedAndStatAssignment } from './speed-and-stat-assignment'
import { parameters } from './probabilities'

export const generatedStatStageCandidates = Object.freeze({
  parameters,
  effects: Object.freeze({
    ...buildPassiveStages(),
    ...buildRaisePhysicalStages(),
    ...buildRaiseSpecialStages(),
    ...buildRaiseSpeed(),
    ...buildLowerPhysicalStages(),
    ...buildLowerSpecialStages(),
    ...buildSpeedAndStatAssignment(),
  }),
})

@effectGroup({ id: 'stat-stages.generated' })
export class StatStagesGeneratedEffects {
  static build() {
    return { ...generatedStatStageCandidates, parameterMode: 'fallback' as const }
  }
}
