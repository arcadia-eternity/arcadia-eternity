import { StatTypeWithoutHp, type baseMarkId } from '@arcadia-eternity/const'
import type { AttributeSystem } from '../../src/engine/attributeSystem'
import type { StageDelta, StageLevel } from '../../src/engine/content/authoring/stages'
import { BaseStatLevelMark, CreateStatStageMark, type StatLevelMarkInstanceImpl } from '../../src/engine/mark'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'

export function checkStageBaseWrites(
  store: StatLevelMarkInstanceImpl['statLevelAttributeSystem'],
  checked: StageLevel,
  delta: StageDelta,
  integerUnion: -2 | 2,
  checkedUnion: -2 | StageLevel,
  mixedUnion: -2 | 0.5,
  widenedNumber: number,
  widenedKey: string,
): void {
  store.registerBaseAttribute('level', -2)
  store.registerBaseAttribute('level', checked)
  store.updateBaseValue('level', 0)
  store.updateBaseValue('level', integerUnion)
  store.updateBaseValue('level', checked)
  store.updateBaseValue('level', checkedUnion)

  // @ts-expect-error Fractional levels cannot be registered.
  store.registerBaseAttribute('level', -0.5)
  // @ts-expect-error Fractions are rejected on updates too.
  store.updateBaseValue('level', 0.5)
  // @ts-expect-error A widened number is not a known level.
  store.registerBaseAttribute('level', widenedNumber)
  // @ts-expect-error A widened number is not a known level.
  store.updateBaseValue('level', widenedNumber)
  // @ts-expect-error Every member of the union must be an integer.
  store.updateBaseValue('level', mixedUnion)
  // @ts-expect-error A branded delta is a distinct input.
  store.updateBaseValue('level', delta)
  // @ts-expect-error A widened key can still identify the stage level.
  store.updateBaseValue(widenedKey, widenedNumber)
}

export function checkOrdinaryBaseWrites(store: AttributeSystem<{ level: number }>, amount: number): void {
  store.registerBaseAttribute('level', 0.5)
  store.updateBaseValue('level', amount)
  store.registerBaseAttribute('active', true)
}

export function checkNativeStageWrites(
  id: baseMarkId,
  checked: StageLevel,
  delta: StageDelta,
  widened: number,
): number {
  const stat = StatTypeWithoutHp.atk
  const base = new BaseStatLevelMark(stat, -2, id)
  new BaseStatLevelMark(stat, checked, id)
  const mark = CreateStatStageMark(stat, -3).createInstance()
  CreateStatStageMark(stat, checked)
  base.initialLevel = -1
  mark.level = -6
  base.initialLevel = checked
  mark.level = checked

  // @ts-expect-error The native constructor rejects fractional levels.
  new BaseStatLevelMark(stat, -1.5, id)
  // @ts-expect-error A native constructor input must be a known level.
  new BaseStatLevelMark(stat, widened, id)
  // @ts-expect-error A delta cannot initialize a base level.
  new BaseStatLevelMark(stat, delta, id)
  // @ts-expect-error The native factory rejects fractional levels.
  CreateStatStageMark(stat, -1.5)
  // @ts-expect-error A native factory input must be a known level.
  CreateStatStageMark(stat, widened)
  // @ts-expect-error A delta cannot initialize a base level.
  CreateStatStageMark(stat, delta)
  // @ts-expect-error Mutation cannot install a fractional initial level.
  base.initialLevel = -1.5
  // @ts-expect-error Mutation cannot install a widened initial level.
  base.initialLevel = widened
  // @ts-expect-error A delta cannot replace a level.
  base.initialLevel = delta
  // @ts-expect-error An unchecked level read cannot be written back to a base.
  base.initialLevel = mark.level
  // @ts-expect-error The live setter rejects fractional levels.
  mark.level = -1.5
  // @ts-expect-error The live setter rejects widened numbers.
  mark.level = widened
  // @ts-expect-error A delta cannot replace a level.
  mark.level = delta

  return base.initialLevel + mark.level
}

export function checkNativeStageDelta(
  context: Parameters<typeof addStatStage>[0],
  target: Parameters<typeof addStatStage>[1],
  checked: StageDelta,
  level: StageLevel,
  widened: number,
): void {
  const stat = StatTypeWithoutHp.atk
  addStatStage(context, target, stat, -2)
  addStatStage(context, target, stat, checked)
  // @ts-expect-error Native stage deltas must be signed integers.
  addStatStage(context, target, stat, -1.5)
  // @ts-expect-error A widened number is not a checked stage delta.
  addStatStage(context, target, stat, widened)
  // @ts-expect-error A level is a different unit than a delta.
  addStatStage(context, target, stat, level)
}
