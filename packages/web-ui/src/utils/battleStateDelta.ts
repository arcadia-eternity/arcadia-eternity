import type { BattleState, PetSwitchMessage } from '@arcadia-eternity/const'
import { clone, patch, type Delta } from 'jsondiffpatch'

export function applyBattleStateDelta(state: BattleState, delta: Delta) {
  // patch can insert an object from the delta by reference. Later patches must
  // only mutate the working state, since the same messages are used for replay.
  if (delta) patch(state, clone(delta) as Delta)
}

export function previewSwitchIn(state: BattleState, { data, stateDelta }: PetSwitchMessage) {
  const findPet = (snapshot: BattleState) =>
    snapshot.players.find(owner => owner.id === data.player)?.team?.find(member => member.id === data.toPet)
  const known = findPet(state)
  if (known && !known.isUnknown) return known
  if (!stateDelta) return
  try {
    const preview = clone(state) as BattleState
    applyBattleStateDelta(preview, stateDelta)
    const revealed = findPet(preview)
    if (revealed && !revealed.isUnknown) return revealed
  } catch {
    return
  }
}
