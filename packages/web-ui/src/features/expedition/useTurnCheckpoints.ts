import { toRaw, watch, type ShallowRef } from 'vue'
import { selectionWindow } from '@arcadia-eternity/const'
import { commitCheckpoint, type Checkpoint, type ExpeditionContent, type SaveStore } from '@arcadia-eternity/expedition'
import { useBattleStore } from '@/stores/battle'

// Request a snapshot at the offer boundary, before another command can enter the Worker.
// Writes may finish later, but must reach storage in order and before victory settlement.
export function useTurnCheckpoints(
  content: ExpeditionContent,
  saves: SaveStore,
  save: ShallowRef<Checkpoint>,
  saved: (value: Checkpoint) => void,
  fail: (error: unknown) => void,
) {
  const store = useBattleStore()
  let previous: string | undefined
  let writes = Promise.resolve()
  let failed = false
  const stop = watch(
    () => selectionWindow(toRaw(store.availableActions[0])),
    window => {
      const host = store.battleInterface
      if (!window || window === previous || !host?.createRuntimeSnapshot || failed || store.battleEndReceived) return
      const first = previous === undefined
      previous = window
      // The encounter or restored snapshot already covers the initial offer.
      if (first) return
      writes = Promise.all([writes, host.createRuntimeSnapshot()])
        .then(async ([, snapshot]) => {
          if (failed) return
          const current = save.value
          const next = await commitCheckpoint(saves, content, current, current.campaign, snapshot)
          save.value = next
          saved(next)
        })
        .catch(error => {
          failed = true
          stop()
          fail(error)
        })
    },
    { flush: 'sync' },
  )
  return async () => {
    stop()
    await writes
    return !failed
  }
}
