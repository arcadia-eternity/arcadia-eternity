import type { Integer, IntRange, Tagged } from 'type-fest'
import type { MarkConfig } from '@arcadia-eternity/const'
import type { StageDelta, StageLevel } from './content/authoring/stages'

// Accessor inputs cannot infer arbitrary integer literals. Stages outside the battle range use StageLevel.
export type StageLevelWrite = IntRange<-6, 7> | StageLevel
export type SignedStageDeltaWrite<Value> = [Value] extends [Integer<Value> | StageDelta] ? unknown : never

export type ComputedStageLevel = Tagged<number, 'ComputedStageLevel'>
export const computedStageLevel = Symbol('computedStageLevel')
export type StoredStageLevel = StageLevelWrite | ComputedStageLevel

export type SignedStageWrite<Value> = [Value] extends [Integer<Value> | StageLevel | ComputedStageLevel]
  ? unknown
  : never

export function requireBattleInteger(value: unknown, field: string, minimum = -Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) {
    const range = minimum === -Number.MAX_SAFE_INTEGER ? '' : ` >= ${minimum}`
    throw new RangeError(`${field} must be a safe integer${range}`)
  }
  return value
}

export function validateMarkConfigCounts(
  config: Partial<MarkConfig> | undefined,
  label: string,
  separator = ' ',
): void {
  if (config?.duration !== undefined) requireBattleInteger(config.duration, `${label}${separator}duration`, -1)
  if (config?.defaultStacks !== undefined)
    requireBattleInteger(config.defaultStacks, `${label}${separator}defaultStacks`, 0)
  if (config?.maxStacks !== undefined) requireBattleInteger(config.maxStacks, `${label}${separator}maxStacks`, 0)
}
