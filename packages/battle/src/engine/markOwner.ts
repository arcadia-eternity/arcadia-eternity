import type { BattleMessageData, BattleMessageType } from '@arcadia-eternity/const'
import type { Battle } from './battle'
import { BaseStatLevelMark, type BaseMark } from './mark'
import { Pet } from './pet'
import { Player } from './player'

export type MarkOwner = Battle | Player | Pet
export type MarkScope = 'battle' | 'player' | 'pet'

export function markOwnerBattle(owner: MarkOwner | null) {
  return owner instanceof Pet ? owner.owner?.battle : owner?.battle
}

export function ownsMarkTarget(battle: Battle, owner: MarkOwner) {
  if (owner instanceof Pet)
    return battle.petMap.get(owner.id) === owner && (owner.owner === battle.playerA || owner.owner === battle.playerB)
  return owner === battle || owner === battle.playerA || owner === battle.playerB
}

export function assertMarkScope(base: BaseMark, owner: MarkOwner, shield = base.config.isShield) {
  const scope = owner instanceof Pet ? 'pet' : owner instanceof Player ? 'player' : 'battle'
  if (base.scope && base.scope !== scope) throw new Error(`Mark ${base.id} cannot be attached to ${scope}`)
  if (scope === 'player' && (shield || base instanceof BaseStatLevelMark))
    throw new Error(`Mark ${base.id} requires a pet target`)
}

export function markTarget(
  owner: MarkOwner | null,
): Pick<BattleMessageData[BattleMessageType.MarkApply], 'target' | 'targetPlayerId'> {
  if (owner instanceof Player) return { target: 'battle', targetPlayerId: owner.id }
  return { target: owner instanceof Pet ? owner.id : 'battle' }
}
