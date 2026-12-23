import { afterEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, nextTick, ref } from 'vue'
import { useBattleStore } from '@/stores/battle'
import { useBattleFinish } from '../useBattleFinish'

afterEach(() => vi.useRealTimers())

it('invalidates a pending result after a snapshot, a replay seek and disposal', async () => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  const store = useBattleStore()
  const scope = effectScope()
  const replay = ref(false)
  const skipKnockout = ref(false)
  const playVictorySound = vi.fn()
  const result = scope.run(() =>
    useBattleFinish(
      {
        petSprites: ref({ left: null, right: null }),
        playVictorySound,
        koBannerRef: ref(null),
        gsapSet: () => {
          throw Error('no banner')
        },
        gsapTimeline: () => {
          throw Error('no banner')
        },
      },
      replay,
      () => skipKnockout.value,
    ),
  )!
  async function end() {
    store.isBattleEnd = true
    await nextTick()
    await nextTick()
  }
  await end()
  store.isBattleEnd = false
  await nextTick()
  await vi.runAllTimersAsync()
  expect(result.showBattleEndUI.value).toBe(false)
  replay.value = true
  await end()
  await vi.runAllTimersAsync()
  expect(result.showBattleEndUI.value).toBe(false)
  store.isBattleEnd = false
  await nextTick()
  replay.value = false
  await end()
  await vi.runAllTimersAsync()
  expect(result.showBattleEndUI.value).toBe(true)
  store.isBattleEnd = false
  await nextTick()
  await end()
  expect(playVictorySound).toHaveBeenCalledTimes(4)
  store.isBattleEnd = false
  await nextTick()
  skipKnockout.value = true
  await end()
  expect(result.showKoBanner.value).toBe(false)
  expect(playVictorySound).toHaveBeenCalledTimes(4)
  await vi.advanceTimersByTimeAsync(0)
  expect(result.showBattleEndUI.value).toBe(true)
  scope.stop()
  expect(vi.getTimerCount()).toBe(0)
  expect(result.showBattleEndUI.value).toBe(false)
})

it('still reveals the result when a live KO timeline is interrupted', async () => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  const store = useBattleStore()
  const scope = effectScope()
  let interrupt = () => {}
  const result = scope.run(() =>
    useBattleFinish(
      {
        petSprites: ref({ left: null, right: null }),
        playVictorySound: vi.fn(),
        koBannerRef: ref(document.createElement('img')),
        gsapSet: vi.fn(),
        gsapTimeline: options => {
          interrupt = () => options?.onInterrupt?.()
          return { to: vi.fn().mockReturnThis(), kill: interrupt } as unknown as gsap.core.Timeline
        },
      },
      ref(false),
    ),
  )!
  store.isBattleEnd = true
  await nextTick()
  await nextTick()
  expect(result.showKoBanner.value).toBe(true)
  interrupt()
  await vi.runAllTimersAsync()
  expect(result.showKoBanner.value).toBe(false)
  expect(result.showBattleEndUI.value).toBe(true)
  scope.stop()
  expect(vi.getTimerCount()).toBe(0)
})
