import { modifierBenefits } from '../modifiers/runtime'
import type { Modifiers } from '../modifiers/definitions'
export { nectarDurations, nectarNames, type Nectar } from '../modifiers/definitions'

export function wildDoubleChance(run: { modifiers?: Modifiers }) {
  const multiplier = run.modifiers ? modifierBenefits({ modifiers: run.modifiers }).wildDoubleMultiplier : 1
  return Math.min(1, multiplier / 8)
}
