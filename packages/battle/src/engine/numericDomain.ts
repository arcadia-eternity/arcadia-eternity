import type { Integer, IntRange, Tagged } from 'type-fest'
import type { StageDelta, StageLevel } from './content/authoring/stages'

// Accessor inputs cannot infer arbitrary integer literals. Stages outside the battle range use StageLevel.
export type StageLevelWrite = IntRange<-6, 7> | StageLevel
export type SignedStageDeltaWrite<Value> = [Value] extends [Integer<Value> | StageDelta] ? unknown : never

// Stack consumption has historically allowed fractional debits. Computed levels may retain them.
export type ComputedStageLevel = Tagged<number, 'ComputedStageLevel'>
export const computedStageLevel = Symbol('computedStageLevel')
export type StoredStageLevel = StageLevelWrite | ComputedStageLevel

export type SignedStageWrite<Value> = [Value] extends [Integer<Value> | StageLevel | ComputedStageLevel]
  ? unknown
  : never
