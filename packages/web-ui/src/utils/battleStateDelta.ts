import type { BattleState } from '@arcadia-eternity/const'
import { clone, patch, type Delta } from 'jsondiffpatch'

export function applyBattleStateDelta(state: BattleState, delta: Delta) {
  // patch can insert an object from the delta by reference. Later patches must
  // only mutate the working state, since the same messages are used for replay.
  if (delta) patch(state, clone(delta) as Delta)
}
