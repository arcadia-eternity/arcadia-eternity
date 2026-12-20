import { onBeforeUnmount, shallowRef } from 'vue'
import { usePreferredReducedMotion } from '@vueuse/core'
import { BattleMessageType } from '@arcadia-eternity/const'
import type { Capsule } from '@arcadia-eternity/expedition'
import { useBattleStore } from '@/stores/battle'
import { useGameSettingStore } from '@/stores/gameSetting'

export function useCapsuleFlight() {
  const store = useBattleStore()
  const settings = useGameSettingStore()
  const preference = usePreferredReducedMotion()
  const flight = shallowRef<{ item: Capsule; caught: boolean }>()
  let pending: Capsule | undefined
  let subscription: { unsubscribe: () => void } | undefined
  let disposed = false
  let finish: (() => void) | undefined
  function done() {
    finish?.()
  }
  function play(item: Capsule, caught: boolean) {
    if (disposed || preference.value === 'reduce' || settings.battleMotion === 'reduced') return Promise.resolve()
    done()
    return new Promise<void>(resolve => {
      flight.value = { item, caught }
      // A hidden WebView can suspend CSS animations while continuing battle delivery.
      const timeout = setTimeout(done, 1800)
      finish = () => {
        clearTimeout(timeout)
        finish = undefined
        flight.value = undefined
        resolve()
      }
    })
  }
  function arm(item: Capsule) {
    pending = item
    // The host emits an outcome only after an eligible action spends a capsule.
    // Enqueue before the next attack or victory can take over the scene.
    subscription ??= store._messageSubject.subscribe(msg => {
      if (!pending) return
      if (msg.type === BattleMessageType.InvalidAction || msg.type === BattleMessageType.TurnEnd) {
        pending = undefined
        return
      }
      if (msg.type !== BattleMessageType.Info || !['捕捉成功', '捕捉失败'].includes(msg.data.message)) return
      const key = pending
      pending = undefined
      const caught = msg.data.message === '捕捉成功'
      store.animateQueue.next(() => play(key, caught))
    })
  }
  onBeforeUnmount(() => {
    disposed = true
    subscription?.unsubscribe()
    done()
  })
  return { flight, arm, play, done }
}
