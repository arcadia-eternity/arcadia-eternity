import type { BattleOptions } from '../engine/api'
import type { ContentCatalog } from '../engine/content/definition-catalog'

export interface HostBattleInput {
  readonly players: readonly unknown[]
  readonly aiPlayerIds?: readonly string[]
  /** One fixed doubles starter shares the human seat and chooses its own attacks. */
  readonly alliedPet?: string
  readonly actions?: Readonly<Record<string, readonly string[]>>
  readonly controllers?: Readonly<Record<string, string>>
  readonly options?: Omit<NonNullable<BattleOptions>, 'alliedPet'>
}

/** A fresh pair of players per battle, even when the host reuses the prepared catalog. */
export function createHostBattle(content: ContentCatalog, input: HostBattleInput) {
  if (!Array.isArray(input.players) || input.players.length !== 2) throw Error('Expected two battle players')
  const [first, second] = content.parsePlayers(input.players, {
    aiPlayerIds: input.aiPlayerIds,
    alliedPet: input.alliedPet,
    controllers: input.controllers,
    actions: input.actions,
    individualValueMax: input.options?.individualValueMax,
    enhancementActive: input.options?.enhancementActive === true,
  })
  return content.createBattle(first, second, { ...input.options, alliedPet: input.alliedPet })
}
