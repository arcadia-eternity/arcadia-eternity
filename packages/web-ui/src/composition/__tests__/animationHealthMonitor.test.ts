/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { AnimationHealthMonitor } from '../animationHealthMonitor'
import { AnimationState } from '../animationStateMachine'
import type { AnimationStateMachine } from '../animationStateMachine'
import type { AnimationGsapManager } from '../animationGsapManager'
import type { BattleStoreLike } from '../animationTypes'

function createStoreMock(): BattleStoreLike {
  return {
    isReplayMode: false,
    installBattleSnapshot: () => true,
    isBattleEnd: false,
    battleState: { status: 'Active', currentPhase: 'SELECTION_PHASE' },
    availableActions: [],
    waitingForResponse: false,
    fetchAvailableSelection: vi.fn().mockResolvedValue([]),
    playerId: 'player-1',
    lastProcessedSequenceId: 0,
    animateQueue: { complete: vi.fn() },
    battleInterface: null,
  }
}

function createGsapManagerMock(): AnimationGsapManager {
  return {
    isAnyActive: vi.fn().mockReturnValue(false),
    killAll: vi.fn(),
  } as unknown as AnimationGsapManager
}

function createStateMachineMock(): AnimationStateMachine {
  const machine = {
    state: AnimationState.IDLE,
    get canAcceptNewTask() {
      return machine.state === AnimationState.IDLE
    },
    snapshot: vi.fn().mockReturnValue({
      state: AnimationState.IDLE,
      startTime: 0,
      expectedDuration: 10000,
      isSpriteAnimation: false,
    }),
    transition: vi.fn(),
    markStuck: vi.fn(),
    forceRecover: vi.fn(),
  }
  return machine as unknown as AnimationStateMachine
}

describe('AnimationHealthMonitor', () => {
  let stateMachine: AnimationStateMachine
  let store: BattleStoreLike
  let gsapManager: AnimationGsapManager
  let monitor: AnimationHealthMonitor

  beforeEach(() => {
    vi.useFakeTimers()
    stateMachine = createStateMachineMock()
    store = createStoreMock()
    gsapManager = createGsapManagerMock()
    monitor = new AnimationHealthMonitor(stateMachine, store, gsapManager)
  })

  afterEach(() => {
    monitor.stop()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('start sets up periodic interval with 3000ms', () => {
    const spy = vi.spyOn(globalThis, 'setInterval')
    monitor.start()
    expect(spy).toHaveBeenCalledWith(expect.any(Function), 3000)
  })

  it('stop clears interval', () => {
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval')
    monitor.start()
    monitor.stop()
    expect(clearIntervalSpy).toHaveBeenCalled()
  })

  it('does nothing when state machine is IDLE', async () => {
    ;(stateMachine as any).state = AnimationState.IDLE
    ;(stateMachine.snapshot as ReturnType<typeof vi.fn>).mockReturnValue({
      state: AnimationState.IDLE,
      startTime: 0,
      expectedDuration: 10000,
      isSpriteAnimation: false,
    })
    store.availableActions = [{ type: 'test' }]

    monitor.start()
    await vi.advanceTimersByTimeAsync(3000)

    expect(stateMachine.forceRecover).not.toHaveBeenCalled()
    expect(gsapManager.killAll).not.toHaveBeenCalled()
  })

  it('forces recovery when elapsed > maxDuration in PLAYING', async () => {
    ;(stateMachine as any).state = AnimationState.PLAYING
    const startTime = performance.now()
    ;(stateMachine.snapshot as ReturnType<typeof vi.fn>).mockReturnValue({
      state: AnimationState.PLAYING,
      startTime,
      expectedDuration: 5000,
      isSpriteAnimation: false,
    })
    store.availableActions = [{ type: 'test' }]

    monitor.start()
    await vi.advanceTimersByTimeAsync(33000)

    expect(gsapManager.killAll).toHaveBeenCalled()
    expect(stateMachine.forceRecover).toHaveBeenCalled()
  })

  it('forces recovery when all GSAP tweens dead near timeout', async () => {
    ;(stateMachine as any).state = AnimationState.PLAYING
    const startTime = performance.now()
    ;(stateMachine.snapshot as ReturnType<typeof vi.fn>).mockReturnValue({
      state: AnimationState.PLAYING,
      startTime,
      expectedDuration: 5000,
      isSpriteAnimation: false,
    })
    ;(gsapManager.isAnyActive as ReturnType<typeof vi.fn>).mockReturnValue(false)
    store.availableActions = [{ type: 'test' }]

    monitor.start()
    await vi.advanceTimersByTimeAsync(27000)

    expect(gsapManager.killAll).toHaveBeenCalled()
    expect(stateMachine.forceRecover).toHaveBeenCalled()
  })

  it('does NOT force recovery for sprite animations near timeout', async () => {
    ;(stateMachine as any).state = AnimationState.PLAYING
    const startTime = performance.now()
    ;(stateMachine.snapshot as ReturnType<typeof vi.fn>).mockReturnValue({
      state: AnimationState.PLAYING,
      startTime,
      expectedDuration: 5000,
      isSpriteAnimation: true,
    })
    ;(gsapManager.isAnyActive as ReturnType<typeof vi.fn>).mockReturnValue(false)
    store.availableActions = [{ type: 'test' }]

    monitor.start()
    await vi.advanceTimersByTimeAsync(13500)

    expect(gsapManager.killAll).not.toHaveBeenCalled()
    expect(stateMachine.forceRecover).not.toHaveBeenCalled()
  })

  it('recovers a stalled skill task well before a full minute', async () => {
    ;(stateMachine as any).state = AnimationState.PLAYING
    const startTime = performance.now()
    ;(stateMachine.snapshot as ReturnType<typeof vi.fn>).mockReturnValue({
      state: AnimationState.PLAYING,
      startTime,
      expectedDuration: 5000,
      isSpriteAnimation: true,
    })
    store.availableActions = [{ type: 'test' }]

    monitor.start()
    await vi.advanceTimersByTimeAsync(12000)
    expect(stateMachine.forceRecover).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(6000)

    expect(stateMachine.forceRecover).toHaveBeenCalled()
  })

  it('keeps the extended budget for a climax cast', async () => {
    ;(stateMachine as any).state = AnimationState.PLAYING
    const startTime = performance.now()
    ;(stateMachine.snapshot as ReturnType<typeof vi.fn>).mockReturnValue({
      state: AnimationState.PLAYING,
      startTime,
      expectedDuration: 20000,
      isSpriteAnimation: true,
    })
    store.availableActions = [{ type: 'test' }]

    monitor.start()
    await vi.advanceTimersByTimeAsync(30000)

    expect(stateMachine.forceRecover).not.toHaveBeenCalled()
  })

  it('allows a decision prompt to arrive before refreshing empty actions', async () => {
    ;(stateMachine as any).state = AnimationState.IDLE
    store.availableActions = []
    store.waitingForResponse = false

    monitor.start()
    await vi.advanceTimersByTimeAsync(3000)

    expect(store.fetchAvailableSelection).not.toHaveBeenCalled()
  })

  it('refreshes actions after two consecutive empty checks', async () => {
    ;(stateMachine as any).state = AnimationState.IDLE
    store.availableActions = []
    store.waitingForResponse = false

    monitor.start()
    await vi.advanceTimersByTimeAsync(3000)
    await vi.advanceTimersByTimeAsync(3000)

    expect(store.fetchAvailableSelection).toHaveBeenCalled()
  })

  it('keeps accepting prompts throughout an opponent switch and recovers the next action', async () => {
    store.battleState!.currentPhase = 'SWITCH_PHASE'
    monitor.start()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(stateMachine.markStuck).not.toHaveBeenCalled()
    store.battleState!.currentPhase = 'SELECTION_PHASE'
    const actions = [{ type: 'use-skill' }]
    vi.mocked(store.fetchAvailableSelection).mockResolvedValue(actions)
    await vi.advanceTimersByTimeAsync(6000)
    expect(store.availableActions).toEqual(actions)
  })

  it('keeps only one slow refresh in flight and discards its response after stop', async () => {
    const pending = Promise.withResolvers<unknown[]>()
    vi.mocked(store.fetchAvailableSelection).mockReturnValue(pending.promise)
    monitor.start()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(store.fetchAvailableSelection).toHaveBeenCalledOnce()
    monitor.stop()
    pending.resolve([{ type: 'use-skill' }])
    await vi.advanceTimersByTimeAsync(0)
    expect(store.availableActions).toEqual([])
  })

  it.each([AnimationState.PLAYING, AnimationState.PREPARING, AnimationState.PAUSED, AnimationState.RECOVERING])(
    'does not recover available actions during %s',
    async state => {
      ;(stateMachine as any).state = state
      monitor.start()
      await vi.advanceTimersByTimeAsync(12000)
      expect(store.fetchAvailableSelection).not.toHaveBeenCalled()
      expect(stateMachine.markStuck).not.toHaveBeenCalled()
      expect(stateMachine.transition).not.toHaveBeenCalled()
    },
  )

  it('ignores an action recovery response if an animation began during the fetch', async () => {
    let finish!: (actions: any[]) => void
    vi.mocked(store.fetchAvailableSelection).mockReturnValue(
      new Promise(resolve => {
        finish = resolve
      }),
    )
    monitor.start()
    await vi.advanceTimersByTimeAsync(6000)
    ;(stateMachine as any).state = AnimationState.PLAYING
    finish([{ type: 'late-action' }])
    await vi.advanceTimersByTimeAsync(0)
    expect(store.availableActions).toEqual([])
    expect(stateMachine.transition).not.toHaveBeenCalled()
  })

  it('skips availableActions check in replay mode', async () => {
    store.isReplayMode = true
    store.availableActions = []

    monitor.start()
    await vi.advanceTimersByTimeAsync(3000)
    await vi.advanceTimersByTimeAsync(3000)

    expect(store.fetchAvailableSelection).not.toHaveBeenCalled()
  })

  it('skips when battleEnded', async () => {
    store.isBattleEnd = true
    store.availableActions = []

    monitor.start()
    await vi.advanceTimersByTimeAsync(3000)
    await vi.advanceTimersByTimeAsync(3000)

    expect(store.fetchAvailableSelection).not.toHaveBeenCalled()
  })

  it('resets the refresh delay when actions become available again', async () => {
    ;(stateMachine as any).state = AnimationState.IDLE
    store.availableActions = []
    store.waitingForResponse = false

    monitor.start()
    await vi.advanceTimersByTimeAsync(3000)

    store.availableActions = [{ type: 'test' }]
    await vi.advanceTimersByTimeAsync(3000)

    store.availableActions = []
    await vi.advanceTimersByTimeAsync(3000)

    expect(store.fetchAvailableSelection).not.toHaveBeenCalled()
  })
})
