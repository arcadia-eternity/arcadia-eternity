import type { Integer, Tagged } from 'type-fest'

/** A checked signed change to a stat stage. */
export type StageDelta = Tagged<number, 'StageDelta'>
/** A checked signed level for a stat-stage mark. */
export type StageLevel = Tagged<number, 'StageLevel'>

/** Accept only when every member is an integer literal or the matching checked stage type. */
export type StageDeltaInput<N extends number> = [N] extends [Integer<N> | StageDelta] ? N : never
export type StageLevelInput<N extends number> = [N] extends [Integer<N> | StageLevel] ? N : never

export function safeStageInteger(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw)) {
    throw new RangeError('Expected a signed safe integer stat stage')
  }
  return raw
}

export function stageDelta(raw: number): StageDelta {
  return safeStageInteger(raw) as StageDelta
}

export function stageLevel(raw: number): StageLevel {
  return safeStageInteger(raw) as StageLevel
}
