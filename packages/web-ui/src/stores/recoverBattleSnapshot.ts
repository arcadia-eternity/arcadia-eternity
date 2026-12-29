import type { BattleState } from '@arcadia-eternity/const'
import type { BattleClient } from '@arcadia-eternity/client'
import type { useBattleStore } from './battle'

type Store = ReturnType<typeof useBattleStore>
type Recovery = (snapshot: BattleState, current: () => boolean) => Promise<void>
const pages = new WeakMap<Store, Recovery>()

/** The mounted player's controller owns both the socket snapshot and its own live reads. */
export function attachBattleRecovery(store: Store, recover: Recovery) {
  pages.set(store, recover)
  return () => {
    if (pages.get(store) === recover) pages.delete(store)
  }
}

export async function recoverBattleSnapshot(
  store: Store,
  snapshot: BattleState,
  isCurrent: () => boolean,
  client: Pick<BattleClient, 'refreshTimerSnapshotsFromServer'> | null,
) {
  if (!isCurrent()) return
  const recover = pages.get(store)
  if (recover) return recover(snapshot, isCurrent)

  // The room can resume during page preparation or while spectating.
  if (!store.installBattleSnapshot(snapshot)) return
  if (snapshot.status === 'Ended' || !store.playerId) {
    store.availableActions = []
    store.waitingForResponse = false
    return
  }
  const system = store.battleInterface
  const generation = store._initializationGeneration
  const view = store.battleState
  const sequence = store.lastProcessedSequenceId
  const current = () =>
    isCurrent() &&
    generation === store._initializationGeneration &&
    system === store.battleInterface &&
    view === store.battleState &&
    sequence === store.lastProcessedSequenceId
  try {
    const actions = await store.fetchAvailableSelection(current)
    if (!current() || store.isBattleEnd) return
    store.availableActions = actions
    store.waitingForResponse = false
    store.errorMessage = null
    await client?.refreshTimerSnapshotsFromServer?.()
  } catch (error) {
    if (current()) console.warn('Failed to refresh battle after reconnect:', error)
  }
}
