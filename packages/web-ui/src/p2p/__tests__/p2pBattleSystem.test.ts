import { describe, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBattleStore } from '@/stores/battle'
import {
  DEFAULT_TIMER_CONFIG,
  BattleMessageType,
  TimerState,
  type playerId,
  type BattleMessage,
  type BattleState,
  type PlayerSelection,
} from '@arcadia-eternity/const'
import { InMemoryPeerTransport } from '@/p2p/inMemoryPeerTransport'
import { createP2PHostBattleSystem, P2PPeerBattleSystem } from '@/p2p/p2pBattleSystem'
import { createSandboxWebBattleSession } from '@/services/nativeBattleFactory'
import type { PrivateRoomSignalBridge } from '@/p2p/privateRoomSignalBridge'
vi.mock('@/services/nativeBattleFactory', () => ({ createSandboxWebBattleSession: vi.fn() }))

const DEFAULT_DISABLED_TIMER = {
  config: { ...DEFAULT_TIMER_CONFIG, enabled: false },
  states: [],
}

function createInitPayload(battleState: BattleState, availableSelections: PlayerSelection[]) {
  return {
    viewerId: 'peer',
    battleState,
    availableSelections,
    timer: DEFAULT_DISABLED_TIMER,
  }
}

describe('P2PPeerBattleSystem', () => {
  test('requests sync, accepts init snapshot, and forwards submitAction', async () => {
    const hostTransport = new InMemoryPeerTransport()
    const peerTransport = new InMemoryPeerTransport()
    hostTransport.pairWith(peerTransport)
    peerTransport.pairWith(hostTransport)

    await hostTransport.connect({ role: 'host', remotePeerId: 'peer' })
    await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })

    const hostReceived: Array<{ type: string; payload: unknown }> = []
    hostTransport.onMessage(message => hostReceived.push(message))

    const battleState = {
      status: 'On',
      currentTurn: 1,
      currentPhase: 'SELECTION_PHASE',
      players: [],
      sequenceId: 0,
    } as unknown as BattleState
    const selections = [
      {
        player: 'peer',
        type: 'do-nothing',
      },
    ] as unknown as PlayerSelection[]

    hostTransport.onMessage(message => {
      if (message.type === 'p2p-battle-sync-request') {
        void hostTransport.send({
          type: 'p2p-battle-init',
          payload: { ...createInitPayload(battleState, selections), window: 'turn-1' },
        })
      }
    })

    const peerSystem = new P2PPeerBattleSystem(
      'peer' as playerId,
      {
        transport: peerTransport,
        connect: async () => {},
        close: async () => {},
        sendMessage: async (type, payload) => {
          await peerTransport.send({ type, payload })
        },
        handleSignal: async () => {},
      },
      peerTransport,
    )

    const statePromise = peerSystem.getState()
    await Promise.resolve()

    expect(hostReceived[0]).toEqual({
      type: 'p2p-battle-sync-request',
      payload: { requesterId: 'peer', lastAppliedSequenceId: undefined },
    })

    await expect(statePromise).resolves.toEqual(battleState)
    await expect(peerSystem.getAvailableSelection()).resolves.toEqual(selections)

    const [action] = await peerSystem.getAvailableSelection()
    await peerSystem.submitAction(action)

    expect(hostReceived[1]).toEqual({
      type: 'p2p-battle-submit-action',
      payload: { selection: action, expectedWindow: 'turn-1' },
    })
  })

  test('emits remote battle events to subscribers', async () => {
    const hostTransport = new InMemoryPeerTransport()
    const peerTransport = new InMemoryPeerTransport()
    hostTransport.pairWith(peerTransport)
    peerTransport.pairWith(hostTransport)

    await hostTransport.connect({ role: 'host', remotePeerId: 'peer' })
    await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })

    const peerSystem = new P2PPeerBattleSystem(
      'peer' as playerId,
      {
        transport: peerTransport,
        connect: async () => {},
        close: async () => {},
        sendMessage: async (type, payload) => {
          await peerTransport.send({ type, payload })
        },
        handleSignal: async () => {},
      },
      peerTransport,
    )

    const messages: BattleMessage[] = []
    peerSystem.BattleEvent(message => messages.push(message))

    const event = {
      type: 'TurnStart',
      sequenceId: 1,
      data: { turn: 1 },
      stateDelta: {},
    } as unknown as BattleMessage

    await hostTransport.send({
      type: 'p2p-battle-event',
      payload: {
        viewerId: 'peer',
        message: event,
      },
    })
    await Promise.resolve()

    expect(messages).toEqual([event])
  })

  test('hydrates timer state from init snapshot and updates on timer events', async () => {
    const hostTransport = new InMemoryPeerTransport()
    const peerTransport = new InMemoryPeerTransport()
    hostTransport.pairWith(peerTransport)
    peerTransport.pairWith(hostTransport)

    await hostTransport.connect({ role: 'host', remotePeerId: 'peer' })
    await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })

    const peerSystem = new P2PPeerBattleSystem(
      'peer' as playerId,
      {
        transport: peerTransport,
        connect: async () => {},
        close: async () => {},
        sendMessage: async (type, payload) => {
          await peerTransport.send({ type, payload })
        },
        handleSignal: async () => {},
      },
      peerTransport,
    )

    hostTransport.onMessage(message => {
      if (message.type === 'p2p-battle-sync-request') {
        void hostTransport.send({
          type: 'p2p-battle-init',
          payload: {
            ...createInitPayload(
              {
                status: 'On',
                currentTurn: 1,
                currentPhase: 'SELECTION_PHASE',
                players: [],
                sequenceId: 1,
              } as unknown as BattleState,
              [],
            ),
            timer: {
              config: {
                ...DEFAULT_TIMER_CONFIG,
                enabled: true,
                turnTimeLimit: 30,
                totalTimeLimit: 1800,
              },
              states: [
                {
                  playerId: 'peer',
                  state: TimerState.Running,
                  remainingTurnTime: 30,
                  remainingTotalTime: 1800,
                  lastUpdateTime: 1,
                },
              ],
            },
          },
        })
      }
    })

    const timeoutEvents: Array<{ player: string; type: 'turn' | 'total' }> = []
    peerSystem.onTimerEvent('timerTimeout', data => {
      timeoutEvents.push({ player: data.player, type: data.type })
    })

    await peerSystem.getState()
    await expect(peerSystem.isTimerEnabled()).resolves.toBe(true)
    await expect(peerSystem.getTimerConfig()).resolves.toEqual(
      expect.objectContaining({ enabled: true, turnTimeLimit: 30, totalTimeLimit: 1800 }),
    )
    await expect(peerSystem.getPlayerTimerState('peer' as playerId)).resolves.toEqual(
      expect.objectContaining({
        playerId: 'peer',
        state: TimerState.Running,
        remainingTurnTime: 30,
        remainingTotalTime: 1800,
      }),
    )

    await hostTransport.send({
      type: 'p2p-battle-timer-event',
      payload: {
        viewerId: 'peer',
        eventType: 'timerTimeout',
        data: {
          player: 'peer',
          type: 'turn',
        },
      },
    })
    await Promise.resolve()

    expect(timeoutEvents).toEqual([{ player: 'peer', type: 'turn' }])
    await expect(peerSystem.getPlayerTimerState('peer' as playerId)).resolves.toEqual(
      expect.objectContaining({
        playerId: 'peer',
        state: TimerState.Timeout,
        remainingTurnTime: 0,
      }),
    )
  })

  test('forwards start/end animation to host and resolves remote animation id', async () => {
    const hostTransport = new InMemoryPeerTransport()
    const peerTransport = new InMemoryPeerTransport()
    hostTransport.pairWith(peerTransport)
    peerTransport.pairWith(hostTransport)

    await hostTransport.connect({ role: 'host', remotePeerId: 'peer' })
    await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })

    const hostReceived: Array<{ type: string; payload: unknown }> = []
    hostTransport.onMessage(message => {
      hostReceived.push(message)
      if (message.type === 'p2p-battle-sync-request') {
        void hostTransport.send({
          type: 'p2p-battle-init',
          payload: createInitPayload(
            {
              status: 'On',
              currentTurn: 1,
              currentPhase: 'SELECTION_PHASE',
              players: [],
              sequenceId: 1,
            } as unknown as BattleState,
            [],
          ),
        })
      }
      if (message.type === 'p2p-battle-start-animation') {
        const payload = message.payload as {
          requestId: string
          source: string
          expectedDuration: number
          ownerId: string
        }
        void hostTransport.send({
          type: 'p2p-battle-start-animation-result',
          payload: {
            viewerId: 'peer',
            requestId: payload.requestId,
            animationId: 'anim_remote_1',
          },
        })
      }
    })

    const peerSystem = new P2PPeerBattleSystem(
      'peer' as playerId,
      {
        transport: peerTransport,
        connect: async () => {},
        close: async () => {},
        sendMessage: async (type, payload) => {
          await peerTransport.send({ type, payload })
        },
        handleSignal: async () => {},
      },
      peerTransport,
    )

    await peerSystem.ready()
    await expect(peerSystem.startAnimation('skill_xxx', 1200, 'peer' as playerId)).resolves.toBe('anim_remote_1')
    await peerSystem.endAnimation('anim_remote_1', 1000)

    expect(hostReceived.some(message => message.type === 'p2p-battle-start-animation')).toBe(true)
    expect(
      hostReceived.some(message => {
        if (message.type !== 'p2p-battle-end-animation') {
          return false
        }
        return (message.payload as { animationId: string }).animationId === 'anim_remote_1'
      }),
    ).toBe(true)
  })

  test('requests resync after submitAction when no event arrives', async () => {
    const hostTransport = new InMemoryPeerTransport()
    const peerTransport = new InMemoryPeerTransport()
    hostTransport.pairWith(peerTransport)
    peerTransport.pairWith(hostTransport)

    await hostTransport.connect({ role: 'host', remotePeerId: 'peer' })
    await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })

    const hostReceived: Array<{ type: string; payload: unknown }> = []
    hostTransport.onMessage(message => hostReceived.push(message))
    hostTransport.onMessage(message => {
      if (message.type === 'p2p-battle-sync-request') {
        void hostTransport.send({
          type: 'p2p-battle-init',
          payload: createInitPayload(
            {
              status: 'On',
              currentTurn: 1,
              currentPhase: 'SELECTION_PHASE',
              players: [],
              sequenceId: 1,
            } as unknown as BattleState,
            [
              {
                player: 'peer',
                type: 'do-nothing',
              },
            ] as unknown as PlayerSelection[],
          ),
        })
      }
    })

    const peerSystem = new P2PPeerBattleSystem(
      'peer' as playerId,
      {
        transport: peerTransport,
        connect: async () => {},
        close: async () => {},
        sendMessage: async (type, payload) => {
          await peerTransport.send({ type, payload })
        },
        handleSignal: async () => {},
      },
      peerTransport,
    )

    await peerSystem.getState()
    await peerSystem.submitAction({
      player: 'peer',
      type: 'do-nothing',
    } as unknown as PlayerSelection)

    await new Promise(resolve => setTimeout(resolve, 1700))

    expect(hostReceived.some(message => message.type === 'p2p-battle-submit-action')).toBe(true)
    expect(hostReceived.filter(message => message.type === 'p2p-battle-sync-request').length).toBeGreaterThanOrEqual(2)
  })

  test('resumes from the applied baseline when a more recent event has only been received', async () => {
    const hostTransport = new InMemoryPeerTransport()
    const peerTransport = new InMemoryPeerTransport()
    hostTransport.pairWith(peerTransport)
    peerTransport.pairWith(hostTransport)

    await hostTransport.connect({ role: 'host', remotePeerId: 'peer' })
    await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })

    const hostReceived: Array<{ type: string; payload: unknown }> = []
    hostTransport.onMessage(message => hostReceived.push(message))

    const peerSystem = new P2PPeerBattleSystem(
      'peer' as playerId,
      {
        transport: peerTransport,
        connect: async () => {},
        close: async () => {},
        sendMessage: async (type, payload) => {
          await peerTransport.send({ type, payload })
        },
        handleSignal: async () => {},
      },
      peerTransport,
    )

    hostTransport.onMessage(message => {
      if (message.type === 'p2p-battle-sync-request') {
        void hostTransport.send({
          type: 'p2p-battle-init',
          payload: createInitPayload(
            {
              status: 'On',
              currentTurn: 2,
              currentPhase: 'SELECTION_PHASE',
              players: [],
              sequenceId: 3,
            } as unknown as BattleState,
            [],
          ),
        })
      }
    })

    await peerSystem.getState()
    await hostTransport.send({
      type: 'p2p-battle-event',
      payload: {
        viewerId: 'peer',
        message: {
          type: 'TurnStart',
          sequenceId: 4,
          data: { turn: 2 },
          stateDelta: {},
        } as unknown as BattleMessage,
      },
    })

    expect(hostReceived.map(message => message.type)).toEqual(['p2p-battle-sync-request'])

    await peerTransport.close()
    await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })
    await Promise.resolve()

    expect(hostReceived.at(-1)).toEqual({
      type: 'p2p-battle-sync-request',
      payload: { requesterId: 'peer', lastAppliedSequenceId: 3 },
    })
  })

  test('retries sync requests until init snapshot arrives', async () => {
    const hostTransport = new InMemoryPeerTransport()
    const peerTransport = new InMemoryPeerTransport()
    hostTransport.pairWith(peerTransport)
    peerTransport.pairWith(hostTransport)

    await hostTransport.connect({ role: 'host', remotePeerId: 'peer' })
    await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })

    let syncRequestCount = 0
    hostTransport.onMessage(message => {
      if (message.type === 'p2p-battle-sync-request') {
        syncRequestCount += 1
        if (syncRequestCount === 2) {
          void hostTransport.send({
            type: 'p2p-battle-init',
            payload: createInitPayload(
              {
                status: 'On',
                currentTurn: 3,
                currentPhase: 'SELECTION_PHASE',
                players: [],
                sequenceId: 6,
              } as unknown as BattleState,
              [
                {
                  player: 'peer',
                  type: 'do-nothing',
                },
              ] as unknown as PlayerSelection[],
            ),
          })
        }
      }
    })

    const peerSystem = new P2PPeerBattleSystem(
      'peer' as playerId,
      {
        transport: peerTransport,
        connect: async () => {},
        close: async () => {},
        sendMessage: async (type, payload) => {
          await peerTransport.send({ type, payload })
        },
        handleSignal: async () => {},
      },
      peerTransport,
    )

    const state = await peerSystem.getState()

    expect(state.sequenceId).toBe(6)
    expect(syncRequestCount).toBeGreaterThanOrEqual(2)
  })

  test('restores the timer and choices on a delta recovery without replacing the applied view', async () => {
    const peer = await connectedPeer()
    try {
      await peer.initialize([])
      const view = await peer.system.getState()
      const onSnapshot = vi.fn()
      const onTimer = vi.fn()
      peer.system.onSnapshot(onSnapshot)
      peer.system.onTimerEvent('timerSnapshot', onTimer)
      const state = {
        playerId: 'peer' as playerId,
        state: TimerState.Running,
        remainingTurnTime: 12,
        remainingTotalTime: 90,
        lastUpdateTime: 1,
      }
      await peer.hostTransport.send({
        type: 'p2p-battle-selection-update',
        payload: {
          viewerId: 'peer',
          availableSelections: [availableAction],
          timer: { config: { ...DEFAULT_TIMER_CONFIG, enabled: true }, states: [state] },
        },
      })
      expect(await peer.system.getState()).toBe(view)
      expect(await peer.system.getAvailableSelection()).toEqual([availableAction])
      expect(await peer.system.getPlayerTimerState(state.playerId)).toEqual(state)
      expect(onTimer).toHaveBeenCalledOnce()
      expect(onTimer).toHaveBeenCalledWith({
        snapshots: [expect.objectContaining({ timestamp: state.lastUpdateTime, hasActiveAnimations: false })],
      })
      expect(onSnapshot).toHaveBeenCalledWith({
        battleState: view,
        availableSelections: [availableAction],
        selectionsOnly: true,
      })
    } finally {
      await peer.cleanup()
    }
  })

  test('waits for the next decision without polling when selections are empty', async () => {
    vi.useFakeTimers()
    const peer = await connectedPeer()
    try {
      await peer.initialize([])
      await vi.advanceTimersByTimeAsync(15_000)
      expect(await peer.system.getAvailableSelection()).toEqual([])
      expect(peer.sendMessage).not.toHaveBeenCalled()
    } finally {
      await peer.cleanup()
      vi.useRealTimers()
    }
  })

  test('emits snapshot update when selections arrive after init snapshot', async () => {
    const hostTransport = new InMemoryPeerTransport()
    const peerTransport = new InMemoryPeerTransport()
    hostTransport.pairWith(peerTransport)
    peerTransport.pairWith(hostTransport)

    await hostTransport.connect({ role: 'host', remotePeerId: 'peer' })
    await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })

    const peerSystem = new P2PPeerBattleSystem(
      'peer' as playerId,
      {
        transport: peerTransport,
        connect: async () => {},
        close: async () => {},
        sendMessage: async (type, payload) => {
          await peerTransport.send({ type, payload })
        },
        handleSignal: async () => {},
      },
      peerTransport,
    )

    const snapshots: Array<{ battleState: BattleState; availableSelections: PlayerSelection[] }> = []
    peerSystem.onSnapshot(snapshot => snapshots.push(snapshot))

    hostTransport.onMessage(message => {
      if (message.type === 'p2p-battle-sync-request') {
        void hostTransport.send({
          type: 'p2p-battle-init',
          payload: createInitPayload(
            {
              status: 'On',
              currentTurn: 1,
              currentPhase: 'SELECTION_PHASE',
              players: [],
              sequenceId: 1,
            } as unknown as BattleState,
            [],
          ),
        })

        queueMicrotask(() => {
          void hostTransport.send({
            type: 'p2p-battle-selection-update',
            payload: {
              viewerId: 'peer',
              availableSelections: [
                {
                  player: 'peer',
                  type: 'do-nothing',
                },
              ] as unknown as PlayerSelection[],
            },
          })
        })
      }
    })

    await peerSystem.getState()
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(snapshots).toHaveLength(2)
    expect(snapshots[0]?.availableSelections).toHaveLength(0)
    expect(snapshots[1]?.availableSelections).toHaveLength(1)
  })
})

test('passes host admission cancellation through to the local battle factory', async () => {
  const controller = new AbortController()
  vi.mocked(createSandboxWebBattleSession).mockImplementationOnce(
    (_a, _b, _data, _config, signal) =>
      new Promise((_resolve, reject) =>
        signal!.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true }),
      ),
  )
  const transport = new InMemoryPeerTransport()
  const options: Parameters<typeof createP2PHostBattleSystem>[0] = {
    localPlayerId: 'host' as playerId,
    remotePlayerId: 'peer' as playerId,
    localPlayerName: 'Host',
    remotePlayerName: 'Peer',
    localTeam: [],
    remoteTeam: [],
    dataStore: { species: { allIds: [], byId: {} }, skills: { allIds: [], byId: {} }, marks: { allIds: [], byId: {} } },
    bridge: {
      transport,
      connect: async () => {},
      close: async () => {},
      handleSignal: async () => {},
      sendMessage: async () => {},
    },
    transport,
    signal: controller.signal,
  }
  const starting = createP2PHostBattleSystem(options)
  expect(vi.mocked(createSandboxWebBattleSession).mock.lastCall?.[4]).toBe(controller.signal)
  controller.abort()
  await expect(starting).rejects.toMatchObject({ name: 'AbortError' })
})

const activeState = (): BattleState =>
  ({
    status: 'On',
    currentTurn: 1,
    currentPhase: 'SELECTION_PHASE',
    players: [],
    sequenceId: 0,
  }) as unknown as BattleState
const availableAction = { player: 'peer', type: 'do-nothing' } as PlayerSelection
function peerEvent(sequenceId: number, terminal = false): BattleMessage {
  return {
    type: terminal ? BattleMessageType.BattleEnd : BattleMessageType.TurnStart,
    sequenceId,
    data: terminal ? { winner: 'host', reason: 'surrender' } : { turn: sequenceId },
    stateDelta: {},
  } as unknown as BattleMessage
}

async function connectedPeer(applied?: () => number | undefined) {
  const hostTransport = new InMemoryPeerTransport()
  const peerTransport = new InMemoryPeerTransport()
  hostTransport.pairWith(peerTransport)
  peerTransport.pairWith(hostTransport)
  await hostTransport.connect({ role: 'host', remotePeerId: 'peer' })
  await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })
  const sendMessage = vi.fn<PrivateRoomSignalBridge['sendMessage']>(async (type, payload) => {
    await peerTransport.send({ type, payload })
  })
  const system = new P2PPeerBattleSystem(
    'peer' as playerId,
    {
      transport: peerTransport,
      connect: async () => {},
      close: async () => {},
      handleSignal: async () => {},
      sendMessage,
    },
    peerTransport,
    applied,
  )
  return {
    system,
    hostTransport,
    peerTransport,
    sendMessage,
    initialize: (selections: PlayerSelection[] = [availableAction]) =>
      hostTransport.send({
        type: 'p2p-battle-init',
        payload: createInitPayload(activeState(), selections),
      }),
    event: (message: BattleMessage) =>
      hostTransport.send({
        type: 'p2p-battle-event',
        payload: { viewerId: 'peer', message },
      }),
    cleanup: async () => {
      await system.cleanup()
      await hostTransport.close()
      await peerTransport.close()
    },
  }
}

describe('P2P terminal delivery', () => {
  test('a gap ending in surrender requests the missing suffix and preserves the winner on snapshot fallback', async () => {
    setActivePinia(createPinia())
    const store = useBattleStore()
    const peer = await connectedPeer()
    try {
      await peer.initialize()
      peer.system.onSnapshot(({ battleState, availableSelections, selectionsOnly }) =>
        store.replaceP2PPeerState(battleState, availableSelections, selectionsOnly),
      )
      await store.initBattle(peer.system, 'peer', 'online')
      store.attachBattlePage()
      await peer.event(peerEvent(3, true))
      expect(store.lastProcessedSequenceId).toBe(0)
      expect(peer.sendMessage).toHaveBeenCalledWith('p2p-battle-sync-request', {
        requesterId: 'peer',
        lastAppliedSequenceId: 0,
      })
      const ended = { ...activeState(), status: 'Ended', sequenceId: 3 } as BattleState
      await peer.hostTransport.send({ type: 'p2p-battle-init', payload: createInitPayload(ended, []) })
      expect(store.lastProcessedSequenceId).toBe(3)
      expect(store.isBattleEnd).toBe(true)
      expect(store.victor).toBe('host')
    } finally {
      await store.resetBattleWithoutSurrender()
      await peer.cleanup()
    }
  })

  test('reconnects from the applied store cursor and requests a full snapshot after a failed patch', async () => {
    setActivePinia(createPinia())
    const store = useBattleStore()
    const peer = await connectedPeer(store.getResumableSequenceId)
    try {
      await peer.initialize()
      peer.system.onSnapshot(({ battleState, availableSelections, selectionsOnly, winner }) =>
        store.replaceP2PPeerState(battleState, availableSelections, selectionsOnly, winner),
      )
      await store.initBattle(peer.system, 'peer', 'online')
      store.attachBattlePage()
      const first = peerEvent(1)
      await peer.event(first)
      await store.applyStateDelta(first)
      await peer.event(peerEvent(2))
      await peer.peerTransport.close()
      await peer.peerTransport.connect({ role: 'peer', remotePeerId: 'host' })
      expect(peer.sendMessage).toHaveBeenLastCalledWith('p2p-battle-sync-request', {
        requesterId: 'peer',
        lastAppliedSequenceId: 1,
      })
      await store.applyStateDelta({ ...peerEvent(2), stateDelta: { status: { _t: 'a', 0: ['bad'] } } })
      expect(peer.sendMessage).toHaveBeenLastCalledWith('p2p-battle-sync-request', {
        requesterId: 'peer',
        lastAppliedSequenceId: undefined,
      })
      const ended = { ...activeState(), sequenceId: 3, status: 'Ended' } as BattleState
      await peer.hostTransport.send({
        type: 'p2p-battle-init',
        payload: { ...createInitPayload(ended, []), winner: 'host' },
      })
      expect(store.lastProcessedSequenceId).toBe(3)
      expect(store.victor).toBe('host')
    } finally {
      await store.resetBattleWithoutSurrender()
      await peer.cleanup()
    }
  })

  test('delivers events including the terminal result in order without return traffic', async () => {
    const peer = await connectedPeer()
    const received: BattleMessage[] = []
    peer.system.BattleEvent(message => received.push(message))
    const events = [peerEvent(1), peerEvent(2), peerEvent(3, true)]
    try {
      for (const event of events) await peer.event(event)
      expect(received).toEqual(events)
      expect(peer.sendMessage).not.toHaveBeenCalled()
    } finally {
      await peer.cleanup()
    }
  })

  test('propagates local subscriber failures', async () => {
    const peer = await connectedPeer()
    const failure = new Error('subscriber failed to apply battle event')
    peer.system.BattleEvent(() => {
      throw failure
    })
    const handler = peer.system as unknown as {
      handleMessage(message: { type: string; payload: unknown }): Promise<void>
    }
    try {
      await expect(
        handler.handleMessage({
          type: 'p2p-battle-event',
          payload: { viewerId: 'peer', message: peerEvent(1) },
        }),
      ).rejects.toBe(failure)
    } finally {
      await peer.cleanup()
    }
  })

  test('clears recovery and selections on terminal delivery and does not send further actions or resync', async () => {
    vi.useFakeTimers()
    const peer = await connectedPeer()
    try {
      await peer.initialize([])
      await peer.system.submitAction(availableAction)
      expect(vi.getTimerCount()).toBeGreaterThan(0)
      await peer.event(peerEvent(1, true))
      peer.sendMessage.mockClear()

      await expect(peer.system.getAvailableSelection()).resolves.toEqual([])
      await expect(peer.system.submitAction(availableAction)).rejects.toThrow()
      await peer.hostTransport.send({
        type: 'p2p-battle-selection-update',
        payload: { viewerId: 'peer', availableSelections: [availableAction] },
      })
      await expect(peer.system.getAvailableSelection()).resolves.toEqual([])
      await peer.peerTransport.close()
      await peer.peerTransport.connect({ role: 'peer', remotePeerId: 'host' })
      await vi.advanceTimersByTimeAsync(10_000)
      expect(peer.sendMessage).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      await peer.cleanup()
      expect(vi.getTimerCount()).toBe(0)
      vi.useRealTimers()
    }
  })

  test('uses local animation IDs after terminal delivery without signaling the closed room', async () => {
    const peer = await connectedPeer()
    try {
      await peer.initialize()
      await peer.event(peerEvent(1, true))
      await peer.peerTransport.close()
      peer.sendMessage.mockClear()
      const animationId = await peer.system.startAnimation('victory', 500, 'peer' as playerId)
      expect(animationId).toEqual(expect.any(String))
      expect(animationId.length).toBeGreaterThan(0)
      await peer.system.endAnimation(animationId, 500)
      await peer.system.endAnimation('old-remote-animation', 100)
      expect(peer.sendMessage).not.toHaveBeenCalled()
    } finally {
      await peer.cleanup()
    }
  })

  test('settles a pending animation start on terminal delivery and clears its timeout', async () => {
    vi.useFakeTimers()
    const peer = await connectedPeer()
    try {
      await peer.initialize()
      const starting = peer.system.startAnimation('last-hit', 300, 'peer' as playerId)
      const resolved = expect(starting).resolves.toEqual(expect.any(String))
      await Promise.resolve()
      expect(peer.sendMessage.mock.calls.some(([type]) => type === 'p2p-battle-start-animation')).toBe(true)
      await peer.event(peerEvent(1, true))
      await resolved
      const animationId = await starting
      peer.sendMessage.mockClear()
      await peer.system.endAnimation(animationId, 300)
      await vi.advanceTimersByTimeAsync(5_000)
      expect(peer.sendMessage).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      await peer.cleanup()
      expect(vi.getTimerCount()).toBe(0)
      vi.useRealTimers()
    }
  })

  test('accepts the initial snapshot after a slow host starts its battle sandbox', async () => {
    vi.useFakeTimers()
    const peer = await connectedPeer()
    try {
      const state = activeState()
      const synced = expect(peer.system.getState()).resolves.toEqual(state)
      void synced.catch(() => {})

      await vi.advanceTimersByTimeAsync(12_000)
      await peer.hostTransport.send({
        type: 'p2p-battle-init',
        payload: createInitPayload(state, [availableAction]),
      })

      await synced
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      await peer.cleanup()
      vi.useRealTimers()
    }
  })

  test('rejects an outstanding initial snapshot wait during cleanup without leaving retry timers', async () => {
    vi.useFakeTimers()
    const peer = await connectedPeer()
    try {
      const waiting = peer.system.getState()
      const rejected = expect(waiting).rejects.toThrow()
      await vi.advanceTimersByTimeAsync(0)
      expect(peer.sendMessage.mock.calls.some(([type]) => type === 'p2p-battle-sync-request')).toBe(true)
      expect(vi.getTimerCount()).toBeGreaterThan(0)
      await peer.system.cleanup()
      await rejected
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      await peer.cleanup()
      vi.useRealTimers()
    }
  })

  test('accepts an ended initial snapshot while clearing the initialization wait and stale selections', async () => {
    vi.useFakeTimers()
    const peer = await connectedPeer()
    const ended = { ...activeState(), status: 'Ended', sequenceId: 4 } as BattleState
    peer.hostTransport.onMessage(message => {
      if (message.type === 'p2p-battle-sync-request') {
        void peer.hostTransport.send({
          type: 'p2p-battle-init',
          payload: createInitPayload(ended, [availableAction]),
        })
      }
    })
    try {
      await expect(peer.system.getState()).resolves.toEqual(ended)
      await expect(peer.system.getAvailableSelection()).resolves.toEqual([])
      peer.sendMessage.mockClear()
      await vi.advanceTimersByTimeAsync(5_000)
      expect(peer.sendMessage).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      await peer.cleanup()
      vi.useRealTimers()
    }
  })

  test('rejects a pending transport wait during cleanup without leaving its timeout', async () => {
    vi.useFakeTimers()
    const peer = await connectedPeer()
    try {
      await peer.peerTransport.close()
      const waiting = peer.system.startAnimation('pending-connect', 100, 'peer' as playerId)
      const rejected = expect(waiting).rejects.toThrow()
      await Promise.resolve()
      await peer.system.cleanup()
      await rejected
      expect(vi.getTimerCount()).toBe(0)
      expect(peer.sendMessage).not.toHaveBeenCalled()
    } finally {
      await peer.cleanup()
      vi.useRealTimers()
    }
  })
})

async function connectedHost() {
  const hostTransport = new InMemoryPeerTransport()
  const peerTransport = new InMemoryPeerTransport()
  hostTransport.pairWith(peerTransport)
  peerTransport.pairWith(hostTransport)
  await hostTransport.connect({ role: 'host', remotePeerId: 'peer' })
  await peerTransport.connect({ role: 'peer', remotePeerId: 'host' })
  let relay!: (message: BattleMessage) => void
  const local = {
    BattleEvent: vi.fn((callback: (message: BattleMessage) => void) => {
      relay = callback
      return vi.fn()
    }),
    onTimerEvent: vi.fn(() => vi.fn()),
    getAvailableSelection: vi.fn(async () => [availableAction]),
    submitAction: vi.fn(async () => {}),
    ready: vi.fn(async () => {}),
    getState: vi.fn(async () => activeState()),
    getTimerConfig: vi.fn(async () => DEFAULT_DISABLED_TIMER.config),
    getAllPlayerTimerStates: vi.fn(async () => []),
    cleanup: vi.fn(async () => {}),
  }
  vi.mocked(createSandboxWebBattleSession).mockResolvedValueOnce({
    system: local,
    data: { species: [], skills: [], marks: [] },
  } as unknown as Awaited<ReturnType<typeof createSandboxWebBattleSession>>)
  const sendMessage = vi.fn<PrivateRoomSignalBridge['sendMessage']>(async (type, payload) =>
    hostTransport.send({ type, payload }),
  )
  const host = await createP2PHostBattleSystem({
    localPlayerId: 'host' as playerId,
    remotePlayerId: 'peer' as playerId,
    localPlayerName: 'Host',
    remotePlayerName: 'Peer',
    localTeam: [],
    remoteTeam: [],
    dataStore: {
      species: { allIds: [], byId: {} },
      skills: { allIds: [], byId: {} },
      marks: { allIds: [], byId: {} },
    },
    transport: hostTransport,
    bridge: {
      transport: hostTransport,
      connect: async () => {},
      close: async () => {},
      handleSignal: async () => {},
      sendMessage,
    },
  })
  const sync = async (lastAppliedSequenceId?: number) => {
    sendMessage.mockClear()
    await peerTransport.send({
      type: 'p2p-battle-sync-request',
      payload: { requesterId: 'peer', lastAppliedSequenceId },
    })
    await vi.waitFor(() => expect(sendMessage.mock.calls.at(-1)?.[0]).toMatch(/^p2p-battle-(init|selection-update)$/))
    return sendMessage.mock.calls.map(([type]) => type)
  }
  return {
    local,
    relay,
    peerTransport,
    sendMessage,
    sync,
    cleanup: async () => {
      await host.cleanup()
      await hostTransport.close()
      await peerTransport.close()
    },
  }
}

describe('P2P host delivery', () => {
  test('reads options at remote prompts and clears an accepted decision while waiting for the other player', async () => {
    const { local, relay, sendMessage, peerTransport, sync, cleanup } = await connectedHost()
    const remote = 'peer' as playerId
    try {
      relay(peerEvent(1))
      relay({ ...peerEvent(2), type: BattleMessageType.ForcedSwitch, data: { player: ['host' as playerId] } })
      expect(local.getAvailableSelection).not.toHaveBeenCalled()
      const prompts: BattleMessage[] = [
        { ...peerEvent(3), type: BattleMessageType.TurnAction, data: { player: [remote] } },
        { ...peerEvent(4), type: BattleMessageType.ForcedSwitch, data: { player: [remote] } },
        { ...peerEvent(5), type: BattleMessageType.FaintSwitch, data: { player: remote } },
      ]
      for (const prompt of prompts) {
        relay(prompt)
        await Promise.resolve()
        expect(sendMessage).toHaveBeenLastCalledWith('p2p-battle-selection-update', {
          viewerId: remote,
          availableSelections: [availableAction],
        })
        await peerTransport.send({ type: 'p2p-battle-submit-action', payload: { selection: availableAction } })
        expect(sendMessage).toHaveBeenLastCalledWith('p2p-battle-selection-update', {
          viewerId: remote,
          availableSelections: [],
        })
      }
      expect(local.getAvailableSelection).toHaveBeenCalledTimes(prompts.length)
      expect(await sync(5)).toEqual(['p2p-battle-selection-update'])
      expect(sendMessage.mock.calls[0][1]).toMatchObject({ availableSelections: [], timer: DEFAULT_DISABLED_TIMER })
      expect(local.getAvailableSelection).toHaveBeenCalledTimes(prompts.length)
    } finally {
      await cleanup()
    }
  })

  test('drops a host selection read that completes after the terminal event', async () => {
    const { local, relay, sendMessage, cleanup } = await connectedHost()
    try {
      let finish!: (actions: PlayerSelection[]) => void
      local.getAvailableSelection.mockImplementationOnce(
        () =>
          new Promise(resolve => {
            finish = resolve
          }),
      )
      relay({ ...peerEvent(1), type: BattleMessageType.TurnAction, data: { player: ['peer' as playerId] } })
      relay(peerEvent(2, true))
      finish([availableAction])
      await Promise.resolve()
      expect(sendMessage.mock.calls.map(([type]) => type)).toEqual(['p2p-battle-event', 'p2p-battle-event'])
    } finally {
      await cleanup()
    }
  })

  test('replays only a complete cached suffix and sends only the snapshot for a missing baseline or hole', async () => {
    const { local, relay, sync, sendMessage, cleanup } = await connectedHost()
    try {
      for (let sequence = 1; sequence <= 130; sequence++) relay(peerEvent(sequence))
      expect(await sync(128)).toEqual(['p2p-battle-event', 'p2p-battle-event', 'p2p-battle-selection-update'])
      expect(
        sendMessage.mock.calls
          .slice(0, 2)
          .map(([, payload]) => (payload as { message: BattleMessage }).message.sequenceId),
      ).toEqual([129, 130])
      expect(await sync(2)).toHaveLength(129)
      expect(await sync(130)).toEqual(['p2p-battle-selection-update'])
      expect(local.getState).not.toHaveBeenCalled()
      local.getState.mockResolvedValue({ ...activeState(), sequenceId: 130 })
      for (const cursor of [undefined, 1, 131]) expect(await sync(cursor)).toEqual(['p2p-battle-init'])
      relay(peerEvent(132, true))
      local.getState.mockResolvedValue({ ...activeState(), status: 'Ended', sequenceId: 132 } as BattleState)
      expect(await sync(130)).toEqual(['p2p-battle-init'])
      expect(sendMessage.mock.calls[0][1]).toMatchObject({
        winner: 'host',
        battleState: { sequenceId: 132 },
        availableSelections: [],
        timer: DEFAULT_DISABLED_TIMER,
      })
    } finally {
      await cleanup()
    }
  })
})
