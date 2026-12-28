import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, ref, shallowReactive } from 'vue'
import { DEFAULT_TIMER_CONFIG, TimerState, type TimerSnapshot, type playerId } from '@arcadia-eternity/const'
import SimpleBattleTimer from '@/components/SimpleBattleTimer.vue'
import { useBattleConnection } from '@/composition/battle/useBattleConnection'
import { LocalTimerCalculator } from '../localTimerCalculator'

const player = 'seat-a' as playerId
const snapshot: TimerSnapshot = {
  playerId: player,
  state: TimerState.Running,
  timestamp: 100000,
  remainingTurnTime: 15,
  remainingTotalTime: 120,
  config: { ...DEFAULT_TIMER_CONFIG, enabled: true, turnTimeLimit: 15, totalTimeLimit: 120 },
  hasActiveAnimations: false,
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

for (const skew of [-20000, 0, 20000]) {
  it(`counts from receipt despite ${skew}ms wall-clock skew and subsequent clock changes`, () => {
    vi.setSystemTime(snapshot.timestamp + skew)
    const timer = new LocalTimerCalculator()
    try {
      timer.updateSnapshots(JSON.parse(JSON.stringify([snapshot])))
      expect(timer.getPlayerTimerState(player)?.remainingTurnTime).toBe(15)
      vi.advanceTimersByTime(1500)
      vi.setSystemTime(Date.now() - 90000)
      expect(timer.getAllPlayerTimerStates()).toMatchObject([{ remainingTurnTime: 13.5, remainingTotalTime: 118.5 }])
      vi.setSystemTime(Date.now() + 180000)
      vi.advanceTimersByTime(14000)
      expect(timer.getPlayerTimerState(player)).toMatchObject({ remainingTurnTime: 0, remainingTotalTime: 104.5 })
    } finally {
      timer.cleanup()
    }
  })
}

it('orders updates per seat while preserving same-tick state transitions and animation pauses', () => {
  const timer = new LocalTimerCalculator()
  try {
    const opponent = 'seat-b' as playerId
    const paused = { ...snapshot, state: TimerState.Paused, timestamp: 101000, remainingTurnTime: 14 }
    timer.updateSnapshots([paused])
    timer.updateSnapshots([snapshot, { ...snapshot, playerId: opponent }])
    vi.advanceTimersByTime(2000)
    expect(timer.getPlayerTimerState(player)).toMatchObject({ state: TimerState.Paused, remainingTurnTime: 14 })
    expect(timer.getPlayerTimerState(opponent)?.remainingTurnTime).toBe(13)
    const animation = { ...paused, state: TimerState.Running, hasActiveAnimations: true }
    timer.updateSnapshots([animation])
    vi.advanceTimersByTime(2000)
    expect(timer.getPlayerTimerState(player)).toMatchObject({ state: TimerState.Running, remainingTurnTime: 14 })
    timer.updateSnapshots([{ ...animation, timestamp: 102000, hasActiveAnimations: false }])
    vi.advanceTimersByTime(1000)
    expect(timer.getPlayerTimerState(player)?.remainingTurnTime).toBe(13)
  } finally {
    timer.cleanup()
  }
})

function battleInterface() {
  const listeners = new Set<(event: { snapshots: TimerSnapshot[] }) => void>()
  return {
    onTimerEvent: (type: string, callback: (event: { snapshots: TimerSnapshot[] }) => void) => {
      if (type === 'timerSnapshot') listeners.add(callback)
      return () => listeners.delete(callback)
    },
    send: (snapshot: TimerSnapshot) => listeners.forEach(callback => callback({ snapshots: [snapshot] })),
    listeners,
  }
}
const store = shallowReactive({
  battleSource: 'online',
  battleInterface: battleInterface(),
  isBattleEnd: false,
  resetBattle: vi.fn(),
})
const refreshTimerSnapshotsFromServer = vi.fn(async () => {})
vi.mock('@/stores/battle', () => ({ useBattleStore: () => store }))
vi.mock('@/stores/battleClient', () => ({
  useBattleClientStore: () => ({
    currentState: { status: 'connected', battle: 'active' },
    _instance: { refreshTimerSnapshotsFromServer },
  }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({}) }))

it('resets the rendered timer and subscriptions when changing hosts', async () => {
  const first = store.battleInterface
  const timer = mount(SimpleBattleTimer, { props: { playerId: player, type: 'turn' } })
  try {
    first.send(snapshot)
    await vi.advanceTimersByTimeAsync(100)
    expect(timer.text()).toContain('0:15')
    await vi.advanceTimersByTimeAsync(900)
    expect(timer.text()).toContain('0:14')
    store.battleInterface = battleInterface()
    await nextTick()
    expect(first.listeners.size).toBe(0)
    expect(timer.text()).toBe('')
    store.battleInterface.send({ ...snapshot, timestamp: 1, remainingTurnTime: 10 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(timer.text()).toContain('0:09')
  } finally {
    timer.unmount()
  }
  expect(store.battleInterface.listeners.size).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('refreshes remote clocks when a live battle becomes visible and detaches on exit', async () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  const view = mount({
    setup() {
      useBattleConnection({
        spectator: ref(false),
        replay: ref(false),
        controller: () => null,
        disconnect: vi.fn(),
        restore: vi.fn(),
      })
      return () => null
    },
  })
  try {
    document.dispatchEvent(new Event('visibilitychange'))
    expect(refreshTimerSnapshotsFromServer).not.toHaveBeenCalled()
    visibility.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()
    expect(refreshTimerSnapshotsFromServer).toHaveBeenCalledOnce()
  } finally {
    view.unmount()
  }
  document.dispatchEvent(new Event('visibilitychange'))
  expect(refreshTimerSnapshotsFromServer).toHaveBeenCalledOnce()
})
