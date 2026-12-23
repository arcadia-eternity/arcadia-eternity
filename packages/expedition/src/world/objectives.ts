import type { InitialMark } from '@arcadia-eternity/battle/engine'
import type { Run } from '../run/state'
import { due } from './contracts'
import { objectiveMark } from '@arcadia-eternity/expedition-assets/battle/world/objectives'
export * from '@arcadia-eternity/expedition-assets/battle/world/objectives'

export function objectiveOpening(run: Run): InitialMark[] {
  const objective = due(run)?.objective
  return objective?.kind === 'retreat'
    ? [{ baseId: objectiveMark, params: { objective: JSON.stringify(objective) } }]
    : []
}
