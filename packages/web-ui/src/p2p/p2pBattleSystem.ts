import {
  bindSelectionWindow,
  selectionWindow,
  DEFAULT_TIMER_CONFIG,
  BattleMessageType,
  TimerState,
  type BattleMessage,
  type BattleState,
  type Events,
  type PlayerSelection,
  type PlayerTimerState,
  type TimerConfig,
  type TimerSnapshot,
  type playerId,
} from '@arcadia-eternity/const'
import type { IBattleSystem } from '@arcadia-eternity/interface'
import { browserSandboxStartup } from '@arcadia-eternity/battle/sandbox'
import {
  createSandboxWebBattleSession,
  type WebBattleHost,
  type NativeGameDataStoreLike,
  type NativeWebBattleConfig,
} from '@/services/nativeBattleFactory'
import type { PetSchemaType } from '@arcadia-eternity/schema'
import type { PeerTransport } from '@arcadia-eternity/p2p-transport'
import type { PrivateRoomSignalBridge } from '@/p2p/privateRoomSignalBridge'
import { type P2PBattleMessage, type P2PTimerSyncPayload, isP2PBattleMessage } from './battleProtocol'

type BattleMessageHandler = (message: BattleMessage) => void
type SnapshotHandler = (snapshot: {
  battleState: BattleState
  availableSelections: PlayerSelection[]
  winner?: playerId | null
  selectionsOnly?: boolean
}) => void
type TimerEventType = keyof Events

const P2P_TIMER_EVENT_TYPES: TimerEventType[] = [
  'timerStart',
  'timerUpdate',
  'timerPause',
  'timerResume',
  'timerTimeout',
  'teamSelectionTimerStart',
  'teamSelectionTimerStop',
  'teamSelectionTimeout',
  'timerSnapshot',
  'timerStateChange',
  'animationStart',
  'animationEnd',
]
const P2P_TIMER_EVENT_TYPE_SET = new Set<TimerEventType>(P2P_TIMER_EVENT_TYPES)

export async function createP2PHostBattleSystem(options: {
  localPlayerId: playerId
  remotePlayerId: playerId
  localPlayerName: string
  remotePlayerName: string
  localTeam: PetSchemaType[]
  remoteTeam: PetSchemaType[]
  dataStore: NativeGameDataStoreLike
  bridge: PrivateRoomSignalBridge
  transport: PeerTransport
  battleConfig?: NativeWebBattleConfig
  signal?: AbortSignal
  onFault?: () => void
}): Promise<IBattleSystem> {
  const { system: localSystem } = await createSandboxWebBattleSession(
    { id: options.localPlayerId, name: options.localPlayerName, team: options.localTeam },
    { id: options.remotePlayerId, name: options.remotePlayerName, team: options.remoteTeam },
    options.dataStore,
    options.battleConfig,
    options.signal,
    options.onFault,
  )

  return new P2PHostBattleSystem(
    localSystem,
    options.localPlayerId,
    options.remotePlayerId,
    options.bridge,
    options.transport,
  )
}

class P2PHostBattleSystem implements IBattleSystem {
  private readonly messageUnsubscribe: () => void
  private readonly relayUnsubscribe: () => void
  private readonly timerRelayUnsubscribers: Array<() => void>
  private readonly remoteEventBacklog: BattleMessage[] = []
  private readiness?: Promise<void>
  private readonly pendingSyncs = new Set<number | undefined>()
  private remoteDecision?: symbol
  private winner?: playerId | null
  private ended = false
  private closed = false
  private animationSequence = 0

  constructor(
    private readonly localSystem: WebBattleHost,
    private readonly localPlayerId: playerId,
    private readonly remotePlayerId: playerId,
    private readonly bridge: PrivateRoomSignalBridge,
    private readonly transport: PeerTransport,
  ) {
    this.messageUnsubscribe = this.transport.onMessage(message => {
      void this.handlePeerMessage(message).catch(error => {
        if (!this.ended && !this.closed) console.error('Failed to handle P2P message:', error)
      })
    })

    this.relayUnsubscribe = this.localSystem.BattleEvent(
      message => {
        if (message.type === BattleMessageType.BattleEnd) {
          this.ended = true
          this.winner = message.data.winner
          this.remoteDecision = undefined
        }
        this.recordRemoteEvent(message)
        this.sendBackgroundMessage('p2p-battle-event', {
          viewerId: this.remotePlayerId,
          message,
        } satisfies P2PBattleMessage['payload'])
        if (
          message.type === BattleMessageType.TeamSelectionStart ||
          (message.type === BattleMessageType.TurnAction && message.data.player.includes(this.remotePlayerId)) ||
          (message.type === BattleMessageType.ForcedSwitch && message.data.player.includes(this.remotePlayerId)) ||
          (message.type === BattleMessageType.FaintSwitch && message.data.player === this.remotePlayerId)
        ) {
          this.openRemoteDecision()
        } else if (message.type === BattleMessageType.TeamSelectionComplete) {
          this.clearRemoteDecision()
        }
      },
      { viewerId: this.remotePlayerId, showHidden: false },
    )
    this.timerRelayUnsubscribers = P2P_TIMER_EVENT_TYPES.map(eventType =>
      this.localSystem.onTimerEvent(eventType, data => {
        if (this.ended || this.closed) return
        if (eventType === 'timerTimeout' && (data as Events['timerTimeout']).player === this.remotePlayerId)
          this.clearRemoteDecision()
        this.sendBackgroundMessage('p2p-battle-timer-event', {
          viewerId: this.remotePlayerId,
          eventType,
          data,
        } satisfies P2PBattleMessage['payload'])
      }),
    )
  }

  private sendBackgroundMessage(type: string, payload: P2PBattleMessage['payload']): void {
    if (this.closed || this.transport.getState() === 'failed' || this.transport.getState() === 'closed') return
    void this.bridge.sendMessage(type, payload).catch(error => {
      if (
        !this.ended &&
        !this.closed &&
        this.transport.getState() !== 'failed' &&
        this.transport.getState() !== 'closed'
      )
        console.error('Failed to send P2P message:', error)
    })
  }

  async ready(): Promise<void> {
    if (this.ended || this.closed) return
    await (this.readiness ??= this.localSystem.ready())
  }

  async getState(viewerId?: playerId, showHidden?: boolean): Promise<BattleState> {
    return this.localSystem.getState(viewerId ?? this.localPlayerId, showHidden)
  }

  async getAvailableSelection(viewerId: playerId): Promise<PlayerSelection[]> {
    if (this.ended || this.closed) return []
    const selections = await this.localSystem.getAvailableSelection(viewerId)
    return this.ended || this.closed ? [] : selections
  }

  async submitAction(selection: PlayerSelection, expectedWindow = selectionWindow(selection)): Promise<void> {
    if (this.ended || this.closed) throw new Error('P2P battle has ended')
    await this.localSystem.submitAction(selection, expectedWindow)
  }

  BattleEvent(callback: (message: BattleMessage) => void): () => void {
    return this.localSystem.BattleEvent(callback, { viewerId: this.localPlayerId, showHidden: false })
  }

  async isTimerEnabled(): Promise<boolean> {
    return this.localSystem.isTimerEnabled()
  }

  async getPlayerTimerState(pid: playerId): Promise<PlayerTimerState | null> {
    return this.localSystem.getPlayerTimerState(pid)
  }

  async getAllPlayerTimerStates(): Promise<PlayerTimerState[]> {
    return this.localSystem.getAllPlayerTimerStates()
  }

  async getTimerConfig(): Promise<TimerConfig> {
    return this.localSystem.getTimerConfig()
  }

  async startAnimation(source: string, expectedDuration: number, ownerId: playerId): Promise<string> {
    if (this.ended || this.closed) return `p2p-local-animation:${this.animationSequence++}`
    try {
      return await this.localSystem.startAnimation(source, expectedDuration, ownerId)
    } catch (error) {
      if (this.ended || this.closed) return `p2p-local-animation:${this.animationSequence++}`
      throw error
    }
  }

  async endAnimation(animationId: string, actualDuration?: number): Promise<void> {
    if (this.ended || this.closed || animationId.startsWith('p2p-local-animation:')) return
    try {
      await this.localSystem.endAnimation(animationId, actualDuration)
    } catch (error) {
      if (!this.ended && !this.closed) throw error
    }
  }

  onTimerEvent<K extends keyof Events>(eventType: K, handler: (data: Events[K]) => void): () => void {
    return this.localSystem.onTimerEvent(eventType, handler)
  }

  offTimerEvent<K extends keyof Events>(eventType: K, handler: (data: Events[K]) => void): void {
    this.localSystem.offTimerEvent(eventType, handler)
  }

  async cleanup(): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.messageUnsubscribe()
    this.relayUnsubscribe()
    this.timerRelayUnsubscribers.forEach(unsubscribe => unsubscribe())
    await this.localSystem.cleanup()
  }

  private async handlePeerMessage(message: { type: string; payload: unknown }): Promise<void> {
    if (this.closed || !isP2PBattleMessage(message)) return

    if (message.type === 'p2p-battle-sync-request') {
      const { requesterId, lastAppliedSequenceId } = message.payload
      if (requesterId !== this.remotePlayerId || this.pendingSyncs.has(lastAppliedSequenceId)) return
      this.pendingSyncs.add(lastAppliedSequenceId)
      try {
        await this.ready()
        await this.syncRemoteView(lastAppliedSequenceId)
      } finally {
        this.pendingSyncs.delete(lastAppliedSequenceId)
      }
      return
    }

    if (message.type === 'p2p-battle-submit-action') {
      if (this.ended || message.payload.selection.player !== this.remotePlayerId) return
      const decision = this.remoteDecision
      await this.localSystem.submitAction(message.payload.selection, message.payload.expectedWindow)
      if (decision === this.remoteDecision) {
        // A doubles seat may still owe a second input in the same window.
        if ('actor' in message.payload.selection && message.payload.selection.actor) this.openRemoteDecision()
        else this.clearRemoteDecision()
      }
      return
    }

    if (message.type === 'p2p-battle-start-animation') {
      const animationId = await this.startAnimation(
        message.payload.source,
        message.payload.expectedDuration,
        message.payload.ownerId,
      )
      await this.bridge.sendMessage('p2p-battle-start-animation-result', {
        viewerId: this.remotePlayerId,
        requestId: message.payload.requestId,
        animationId,
      } satisfies P2PBattleMessage['payload'])
      return
    }

    if (message.type === 'p2p-battle-end-animation') {
      await this.endAnimation(message.payload.animationId, message.payload.actualDuration)
    }
  }

  private openRemoteDecision(): void {
    if (this.closed || this.ended) return
    const decision = Symbol()
    this.remoteDecision = decision
    void this.localSystem
      .getAvailableSelection(this.remotePlayerId)
      .then(availableSelections => {
        if (this.remoteDecision === decision) {
          if (!availableSelections.length) return this.clearRemoteDecision()
          this.sendBackgroundMessage('p2p-battle-selection-update', {
            viewerId: this.remotePlayerId,
            availableSelections,
            window: selectionWindow(availableSelections[0]),
          })
        }
      })
      .catch(error => {
        if (!this.closed && this.remoteDecision === decision) console.error('Failed to read P2P selections:', error)
      })
  }

  private clearRemoteDecision(): void {
    if (!this.remoteDecision) return
    this.remoteDecision = undefined
    this.sendBackgroundMessage('p2p-battle-selection-update', {
      viewerId: this.remotePlayerId,
      availableSelections: [],
    })
  }

  private recordRemoteEvent(message: BattleMessage): void {
    if (
      message.sequenceId === undefined ||
      message.sequenceId !== (this.remoteEventBacklog.at(-1)?.sequenceId ?? -1) + 1
    )
      this.remoteEventBacklog.length = 0
    if (message.sequenceId === undefined) return
    this.remoteEventBacklog.push(message)
    if (this.remoteEventBacklog.length > 128) this.remoteEventBacklog.shift()
  }

  private async syncRemoteView(applied?: number): Promise<void> {
    if (this.closed) return
    const first = this.remoteEventBacklog[0]?.sequenceId
    const last = this.remoteEventBacklog.at(-1)?.sequenceId
    const canReplay =
      applied !== undefined &&
      Number.isSafeInteger(applied) &&
      first !== undefined &&
      last !== undefined &&
      applied >= first - 1 &&
      applied <= last
    let battleState: BattleState | undefined
    if (canReplay) {
      for (const message of this.remoteEventBacklog.slice(applied - first + 1)) {
        if (this.closed) return
        await this.bridge.sendMessage('p2p-battle-event', { viewerId: this.remotePlayerId, message })
      }
    } else {
      battleState = await this.localSystem.getState(this.remotePlayerId, false)
    }

    const timer = await this.getRemoteTimerSync()
    // A selection can be accepted or a new prompt can open while the worker is responding.
    let decision: typeof this.remoteDecision
    let availableSelections: PlayerSelection[]
    do {
      decision = this.remoteDecision
      availableSelections = decision ? await this.localSystem.getAvailableSelection(this.remotePlayerId) : []
    } while (decision !== this.remoteDecision)
    if (this.closed) return
    if (this.ended) {
      timer.config = { ...timer.config, enabled: false }
      timer.states = timer.states.map(state => ({ ...state, state: TimerState.Stopped }))
    }
    const controls = {
      viewerId: this.remotePlayerId,
      availableSelections,
      timer,
      window: selectionWindow(availableSelections[0]),
    }
    if (battleState) {
      if (this.ended && battleState.status !== 'Ended')
        battleState = await this.localSystem.getState(this.remotePlayerId, false)
      if (!this.closed)
        await this.bridge.sendMessage('p2p-battle-init', {
          ...controls,
          battleState,
          winner: this.winner,
        } satisfies P2PBattleMessage['payload'])
    } else {
      await this.bridge.sendMessage('p2p-battle-selection-update', controls)
    }
  }

  private async getRemoteTimerSync(): Promise<P2PTimerSyncPayload> {
    const [config, states] = await Promise.all([
      this.localSystem.getTimerConfig(),
      this.localSystem.getAllPlayerTimerStates(),
    ])
    return { config, states }
  }
}

export class P2PPeerBattleSystem implements IBattleSystem {
  readonly battleRuntimeType = 'p2p-peer'
  private battleState: BattleState | null = null
  private availableSelections: PlayerSelection[] = []
  private readonly callbacks = new Set<BattleMessageHandler>()
  private readonly snapshotCallbacks = new Set<SnapshotHandler>()
  private readonly timerCallbacks = new Map<TimerEventType, Set<(data: Events[TimerEventType]) => void>>()
  private readonly timerStates = new Map<playerId, PlayerTimerState>()
  private timerConfig: TimerConfig = { ...DEFAULT_TIMER_CONFIG, enabled: false }
  private readonly offMessage: () => void
  private readonly offStateChange: () => void
  private initWaiters: Array<(state: BattleState) => void> = []
  private syncInflight: Promise<void> | null = null
  private snapshotSequenceId?: number
  private ended = false
  private closed = false
  private readonly pendingWaits = new Set<(error: Error) => void>()
  private actionRecoveryTimer: ReturnType<typeof setTimeout> | null = null
  private actionRecoveryAttempts = 0
  private animationRequestSeq = 0
  private readonly pendingAnimationStarts = new Map<
    string,
    {
      resolve: (animationId: string) => void
      reject: (error: Error) => void
      timeout: ReturnType<typeof setTimeout>
    }
  >()

  constructor(
    private readonly localPlayerId: playerId,
    private readonly bridge: PrivateRoomSignalBridge,
    private readonly transport: PeerTransport,
    private readonly appliedSequence: () => number | undefined = () => this.snapshotSequenceId,
  ) {
    this.offMessage = this.transport.onMessage(message => {
      void this.handleMessage(message)
    })
    this.offStateChange = this.transport.onStateChange(state => {
      if (state === 'connected' && this.battleState && !this.ended && !this.closed) {
        void this.requestResync().catch(error => {
          if (!this.ended && !this.closed) console.error('Failed to resync P2P battle:', error)
        })
      }
    })
  }

  async ready(): Promise<void> {
    await this.ensureInitialized()
  }

  async getState(): Promise<BattleState> {
    await this.ensureInitialized()
    if (!this.battleState) {
      throw new Error('P2P peer battle state is not initialized')
    }
    return this.battleState
  }

  async getAvailableSelection(): Promise<PlayerSelection[]> {
    if (this.ended || this.closed) return []
    await this.ensureInitialized()
    return this.availableSelections
  }

  async submitAction(selection: PlayerSelection, expectedWindow = selectionWindow(selection)): Promise<void> {
    if (this.ended || this.closed) throw new Error('P2P battle has ended')
    await this.waitForTransportConnected()
    if (this.ended || this.closed) throw new Error('P2P battle has ended')
    const current = selectionWindow(this.availableSelections[0])
    if (expectedWindow !== undefined && current !== undefined && expectedWindow !== current)
      throw new Error('Stale battle decision')
    this.scheduleActionRecovery()
    try {
      await this.bridge.sendMessage('p2p-battle-submit-action', {
        selection,
        ...(expectedWindow !== undefined && { expectedWindow }),
      })
    } catch (error) {
      this.clearActionRecovery()
      throw error
    }
  }

  BattleEvent(callback: (message: BattleMessage) => void): () => void {
    this.callbacks.add(callback)
    return () => this.callbacks.delete(callback)
  }

  onSnapshot(handler: SnapshotHandler): () => void {
    this.snapshotCallbacks.add(handler)
    return () => this.snapshotCallbacks.delete(handler)
  }

  async isTimerEnabled(): Promise<boolean> {
    await this.ensureInitialized()
    return this.timerConfig.enabled
  }

  async getPlayerTimerState(pid: playerId): Promise<PlayerTimerState | null> {
    await this.ensureInitialized()
    const state = this.timerStates.get(pid)
    if (!state) {
      return null
    }
    return { ...state }
  }

  async getAllPlayerTimerStates(): Promise<PlayerTimerState[]> {
    await this.ensureInitialized()
    return Array.from(this.timerStates.values()).map(state => ({ ...state }))
  }

  async getTimerConfig(): Promise<TimerConfig> {
    await this.ensureInitialized()
    return { ...this.timerConfig }
  }

  async startAnimation(source: string, expectedDuration: number, ownerId: playerId): Promise<string> {
    if (this.ended || this.closed) return this.localAnimationId()
    try {
      await this.waitForTransportConnected()
    } catch (error) {
      if (this.ended) return this.localAnimationId()
      throw error
    }
    if (this.ended || this.closed) return this.localAnimationId()

    const requestId = `${this.localPlayerId}:${Date.now()}:${this.animationRequestSeq++}`
    const result = new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingAnimationStarts.delete(requestId)
        reject(new Error('Timed out waiting for remote animation start response'))
      }, 3000)
      this.pendingAnimationStarts.set(requestId, { resolve, reject, timeout })
    })

    void this.bridge
      .sendMessage('p2p-battle-start-animation', {
        requestId,
        source,
        expectedDuration,
        ownerId,
      } satisfies P2PBattleMessage['payload'])
      .catch(error => {
        const pending = this.pendingAnimationStarts.get(requestId)
        if (!pending) return
        this.pendingAnimationStarts.delete(requestId)
        clearTimeout(pending.timeout)
        pending.reject(error instanceof Error ? error : new Error(String(error)))
      })

    return result
  }

  async endAnimation(animationId: string, actualDuration?: number): Promise<void> {
    if (!animationId || this.ended || this.closed || animationId.startsWith('p2p-local-animation:')) {
      return
    }
    try {
      await this.waitForTransportConnected()
      if (this.ended || this.closed) return
      await this.bridge.sendMessage('p2p-battle-end-animation', {
        animationId,
        actualDuration,
      } satisfies P2PBattleMessage['payload'])
    } catch (error) {
      if (!this.ended && !this.closed) throw error
    }
  }

  onTimerEvent<K extends keyof Events>(eventType: K, handler: (data: Events[K]) => void): () => void {
    const normalizedEventType = eventType as TimerEventType
    let handlers = this.timerCallbacks.get(normalizedEventType)
    if (!handlers) {
      handlers = new Set<(data: Events[TimerEventType]) => void>()
      this.timerCallbacks.set(normalizedEventType, handlers)
    }
    handlers.add(handler as (data: Events[TimerEventType]) => void)
    return () => {
      this.offTimerEvent(eventType, handler)
    }
  }

  offTimerEvent<K extends keyof Events>(eventType: K, handler: (data: Events[K]) => void): void {
    const normalizedEventType = eventType as TimerEventType
    const handlers = this.timerCallbacks.get(normalizedEventType)
    if (!handlers) {
      return
    }
    handlers.delete(handler as (data: Events[TimerEventType]) => void)
    if (handlers.size === 0) {
      this.timerCallbacks.delete(normalizedEventType)
    }
  }

  async cleanup(): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.clearActionRecovery()
    for (const pending of this.pendingAnimationStarts.values()) {
      clearTimeout(pending.timeout)
      pending.reject(new Error('P2P peer battle system cleaned up'))
    }
    this.pendingAnimationStarts.clear()
    for (const cancel of [...this.pendingWaits]) cancel(new Error('P2P peer battle system cleaned up'))
    this.initWaiters = []
    this.timerCallbacks.clear()
    this.timerStates.clear()
    this.offMessage()
    this.offStateChange()
  }

  private async ensureInitialized(): Promise<void> {
    if (this.closed) throw new Error('P2P peer battle system cleaned up')
    if (this.battleState) return
    if (this.syncInflight) {
      await this.syncInflight
      return
    }

    this.syncInflight = (async () => {
      await this.waitForTransportConnected()
      const initPromise = new Promise<BattleState>(resolve => {
        this.initWaiters.push(resolve)
      })
      // The transport can connect before the host has created its battle worker.
      const syncDeadline = Date.now() + browserSandboxStartup.initializeMs
      while (!this.battleState && Date.now() < syncDeadline) {
        await this.waitForPending(
          this.bridge.sendMessage('p2p-battle-sync-request', {
            requesterId: this.localPlayerId,
          }),
        )
        if (!this.battleState) await this.waitForSyncRetry(initPromise)
      }
      if (!this.battleState) {
        throw new Error('Timed out waiting for P2P battle init snapshot')
      }
      if (this.battleState) {
        for (const resolve of this.initWaiters.splice(0)) {
          resolve(this.battleState)
        }
      }
      await initPromise
    })()

    try {
      await this.syncInflight
    } catch (error) {
      if (!this.ended || !this.battleState || this.closed) throw error
    } finally {
      this.syncInflight = null
    }
  }

  // The store needs a host view when a delta cannot follow its current baseline.
  // A terminal event may itself be the first event after a gap.
  async requestViewSync(lastAppliedSequenceId?: number): Promise<void> {
    if (this.closed) return
    await this.bridge.sendMessage('p2p-battle-sync-request', {
      requesterId: this.localPlayerId,
      lastAppliedSequenceId,
    })
  }

  async requestResync(): Promise<void> {
    if (this.syncInflight || this.ended || this.closed) return
    await this.requestViewSync(this.appliedSequence())
  }

  private async waitForTransportConnected(timeoutMs = 20_000): Promise<void> {
    if (this.closed) throw new Error('P2P battle has ended')
    if (this.transport.getState() === 'connected') return
    await new Promise<void>((resolve, reject) => {
      let settled = false
      const finish = (error?: Error) => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        off()
        this.pendingWaits.delete(cancel)
        if (error) reject(error)
        else resolve()
      }
      const cancel = (error: Error) => finish(error)
      const timeout = setTimeout(
        () => finish(new Error(`Timed out waiting for P2P transport connection after ${timeoutMs}ms`)),
        timeoutMs,
      )

      const off = this.transport.onStateChange(state => {
        if (state === 'connected') finish()
        else if (state === 'failed' || state === 'closed')
          finish(new Error(`P2P transport became ${state} before battle sync`))
      })
      this.pendingWaits.add(cancel)
    })
  }

  private waitForPending<T>(task: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const cancel = (error: Error) => {
        this.pendingWaits.delete(cancel)
        reject(error)
      }
      this.pendingWaits.add(cancel)
      void task.then(value => {
        this.pendingWaits.delete(cancel)
        resolve(value)
      }, cancel)
    })
  }

  private waitForSyncRetry(initialized: Promise<BattleState>): Promise<void> {
    let timer: ReturnType<typeof setTimeout>
    const delay = new Promise<void>(resolve => {
      timer = setTimeout(resolve, 500)
    })
    return this.waitForPending(Promise.race([initialized.then(() => {}), delay])).finally(() => clearTimeout(timer))
  }

  private localAnimationId(): string {
    return `p2p-local-animation:${this.localPlayerId}:${this.animationRequestSeq++}`
  }

  private markEnded(): void {
    this.ended = true
    this.availableSelections = []
    this.clearActionRecovery()
    this.timerConfig = { ...this.timerConfig, enabled: false }
    for (const state of this.timerStates.values()) state.state = TimerState.Stopped
    for (const pending of this.pendingAnimationStarts.values()) {
      clearTimeout(pending.timeout)
      pending.resolve(this.localAnimationId())
    }
    this.pendingAnimationStarts.clear()
    if (this.battleState) {
      for (const cancel of [...this.pendingWaits]) cancel(new Error('P2P battle has ended'))
    }
  }

  private async handleMessage(message: { type: string; payload: unknown }): Promise<void> {
    if (this.closed || !isP2PBattleMessage(message)) return

    if ('viewerId' in message.payload && message.payload.viewerId !== this.localPlayerId) {
      return
    }

    if (message.type === 'p2p-battle-init') {
      if (this.ended && message.payload.battleState.status !== 'Ended') return
      if (
        (message.payload.battleState.sequenceId ?? -1) <
        Math.max(this.appliedSequence() ?? -1, this.snapshotSequenceId ?? -1)
      )
        return
      this.clearActionRecovery()
      this.battleState = message.payload.battleState
      this.availableSelections = bindSelectionWindow(message.payload.availableSelections, message.payload.window)
      this.applyTimerSync(message.payload.timer)
      if (this.battleState.status === 'Ended') this.markEnded()
      this.snapshotSequenceId = message.payload.battleState.sequenceId
      this.snapshotCallbacks.forEach(callback =>
        callback({
          winner: message.payload.winner,
          battleState: this.battleState as BattleState,
          availableSelections: this.availableSelections,
        }),
      )
      for (const resolve of this.initWaiters.splice(0)) {
        resolve(this.battleState)
      }
      return
    }

    if (message.type === 'p2p-battle-selection-update') {
      if (message.payload.timer && (!this.ended || !message.payload.timer.config.enabled))
        this.applyTimerSync(message.payload.timer)
      if (this.ended) return
      this.availableSelections = bindSelectionWindow(message.payload.availableSelections, message.payload.window)
      this.clearActionRecovery()
      if (this.battleState) {
        this.snapshotCallbacks.forEach(callback =>
          callback({
            battleState: this.battleState as BattleState,
            availableSelections: this.availableSelections,
            selectionsOnly: true,
          }),
        )
      }
      return
    }

    if (message.type === 'p2p-battle-start-animation-result') {
      const pending = this.pendingAnimationStarts.get(message.payload.requestId)
      if (!pending) {
        return
      }
      this.pendingAnimationStarts.delete(message.payload.requestId)
      clearTimeout(pending.timeout)
      pending.resolve(message.payload.animationId)
      return
    }

    if (message.type === 'p2p-battle-timer-event') {
      if (this.ended) return
      const { eventType, data } = message.payload
      if (!P2P_TIMER_EVENT_TYPE_SET.has(eventType)) {
        return
      }
      this.applyTimerEvent(eventType, data)
      this.emitTimerEvent(eventType, data)
      return
    }

    if (message.type === 'p2p-battle-event') {
      this.clearActionRecovery()
      if (message.payload.message.type === BattleMessageType.BattleEnd) this.markEnded()
      this.callbacks.forEach(callback => callback(message.payload.message))
    }
  }

  private applyTimerSync(sync: P2PTimerSyncPayload): void {
    this.timerConfig = { ...sync.config }
    this.timerStates.clear()
    for (const state of sync.states) {
      this.timerStates.set(state.playerId, { ...state })
    }

    const snapshots = this.createSnapshotsFromStates(sync.states, sync.config)
    if (snapshots.length > 0) {
      this.emitTimerEvent('timerSnapshot', { snapshots })
    }
  }

  private createSnapshotsFromStates(states: PlayerTimerState[], config: TimerConfig): TimerSnapshot[] {
    return states.map(state => ({
      timestamp: state.lastUpdateTime,
      playerId: state.playerId,
      state: state.state,
      remainingTurnTime: state.remainingTurnTime,
      remainingTotalTime: state.remainingTotalTime,
      config: { ...config },
      hasActiveAnimations: state.hasActiveAnimations ?? false,
      pauseReason: state.state === TimerState.Paused ? 'system' : undefined,
    }))
  }

  private applyTimerEvent(eventType: TimerEventType, data: Events[TimerEventType]): void {
    switch (eventType) {
      case 'timerSnapshot': {
        const payload = data as Events['timerSnapshot']
        this.applyTimerSnapshots(payload.snapshots)
        return
      }
      case 'timerUpdate': {
        const payload = data as Events['timerUpdate']
        const state = this.ensureTimerState(payload.player)
        state.remainingTurnTime = payload.remainingTurnTime
        state.remainingTotalTime = payload.remainingTotalTime
        state.lastUpdateTime = Date.now()
        return
      }
      case 'timerStateChange': {
        const payload = data as Events['timerStateChange']
        const state = this.ensureTimerState(payload.playerId)
        state.state = payload.newState as TimerState
        state.lastUpdateTime = payload.timestamp
        return
      }
      case 'timerStart': {
        const payload = data as Events['timerStart']
        const now = Date.now()
        for (const pid of payload.player) {
          const state = this.ensureTimerState(pid)
          state.state = TimerState.Running
          state.remainingTurnTime = payload.turnTimeLimit === null ? Number.MAX_SAFE_INTEGER : payload.turnTimeLimit
          const totalTime = payload.remainingTotalTime[pid]
          if (typeof totalTime === 'number') {
            state.remainingTotalTime = totalTime
          }
          state.lastUpdateTime = now
        }
        return
      }
      case 'timerPause': {
        const payload = data as Events['timerPause']
        const now = Date.now()
        for (const pid of payload.player) {
          const state = this.ensureTimerState(pid)
          state.state = TimerState.Paused
          state.lastUpdateTime = now
        }
        return
      }
      case 'timerResume': {
        const payload = data as Events['timerResume']
        const now = Date.now()
        for (const pid of payload.player) {
          const state = this.ensureTimerState(pid)
          state.state = TimerState.Running
          state.lastUpdateTime = now
        }
        return
      }
      case 'timerTimeout': {
        const payload = data as Events['timerTimeout']
        const state = this.ensureTimerState(payload.player)
        state.state = TimerState.Timeout
        if (payload.type === 'turn') {
          state.remainingTurnTime = 0
        } else {
          state.remainingTotalTime = 0
        }
        state.lastUpdateTime = Date.now()
        return
      }
      default:
        return
    }
  }

  private applyTimerSnapshots(snapshots: TimerSnapshot[]): void {
    if (snapshots.length === 0) {
      return
    }
    const firstSnapshot = snapshots[0]
    if (!firstSnapshot) {
      return
    }
    const localSnapshot = snapshots.find(snapshot => snapshot.playerId === this.localPlayerId)
    const configSource = localSnapshot ?? firstSnapshot
    this.timerConfig = { ...configSource.config }

    for (const snapshot of snapshots) {
      this.timerStates.set(snapshot.playerId, {
        playerId: snapshot.playerId,
        state: snapshot.state,
        remainingTurnTime: snapshot.remainingTurnTime,
        remainingTotalTime: snapshot.remainingTotalTime,
        lastUpdateTime: snapshot.timestamp,
        ...(snapshot.hasActiveAnimations && { hasActiveAnimations: true }),
      })
    }
  }

  private ensureTimerState(pid: playerId): PlayerTimerState {
    const existing = this.timerStates.get(pid)
    if (existing) {
      return existing
    }
    const next: PlayerTimerState = {
      playerId: pid,
      state: TimerState.Stopped,
      remainingTurnTime: this.timerConfig.turnTimeLimit || Number.MAX_SAFE_INTEGER,
      remainingTotalTime: this.timerConfig.totalTimeLimit || Number.MAX_SAFE_INTEGER,
      lastUpdateTime: Date.now(),
    }
    this.timerStates.set(pid, next)
    return next
  }

  private emitTimerEvent<K extends TimerEventType>(eventType: K, data: Events[K]): void {
    const handlers = this.timerCallbacks.get(eventType)
    if (!handlers || handlers.size === 0) {
      return
    }
    for (const handler of handlers) {
      handler(data as Events[TimerEventType])
    }
  }

  private scheduleActionRecovery(): void {
    this.clearActionRecovery()
    if (this.ended || this.closed || !this.battleState || this.battleState.status !== 'On') {
      return
    }

    const attemptRecovery = () => {
      if (this.ended || this.closed || !this.battleState || this.battleState.status !== 'On') {
        this.clearActionRecovery()
        return
      }

      if (this.actionRecoveryAttempts >= 3) {
        this.clearActionRecovery()
        return
      }

      this.actionRecoveryAttempts += 1
      this.actionRecoveryTimer = setTimeout(() => {
        this.actionRecoveryTimer = null
        void this.requestResync().catch(error => {
          if (!this.ended && !this.closed) console.error('Failed to recover P2P action:', error)
        })
        attemptRecovery()
      }, 1500)
    }

    attemptRecovery()
  }

  private clearActionRecovery(): void {
    this.actionRecoveryAttempts = 0
    if (this.actionRecoveryTimer) {
      clearTimeout(this.actionRecoveryTimer)
      this.actionRecoveryTimer = null
    }
  }
}
