import type { BattleOptions } from '../engine/api'
import type { ContentCatalog } from '../engine/content/definition-catalog'
import { doublesStarters } from '../engine/opening'

export interface HostBattleInput {
  readonly players: readonly unknown[]
  readonly aiPlayerIds?: readonly string[]
  /** One fixed doubles starter shares the human seat and chooses its own attacks. */
  readonly alliedPet?: string
  readonly actions?: Readonly<Record<string, readonly string[]>>
  readonly controllers?: Readonly<Record<string, string>>
  readonly options?: BattleOptions
}

/** A fresh pair of players per battle, even when the host reuses the prepared catalog. */
export function createHostBattle(content: ContentCatalog, input: HostBattleInput) {
  if (!Array.isArray(input.players) || input.players.length !== 2) throw Error('Expected two battle players')
  const [first, second] = content.parsePlayers(input.players, {
    aiPlayerIds: input.aiPlayerIds,
    controllers: input.controllers,
    actions: input.actions,
    individualValueMax: input.options?.individualValueMax,
    enhancementActive: input.options?.enhancementActive === true,
  })
  if (input.alliedPet === undefined) return content.createBattle(first, second, input.options)
  const owner = [first, second].find(player => player.team.some(pet => pet.id === input.alliedPet))
  if (!owner || owner.controller || input.options?.format !== 'doubles')
    throw Error('Expected an allied starter on a human doubles team')
  const lead = owner.team.find(pet => pet.id === input.options?.opening?.players?.[owner.id]?.activePet)
  const ally = doublesStarters(owner.team, lead).find(pet => pet.id === input.alliedPet)
  if (!ally) throw Error('Expected an allied starter on the field')
  const battle = content.createBattle(first, second, input.options)
  owner.doubles!.ally = ally
  return battle
}
