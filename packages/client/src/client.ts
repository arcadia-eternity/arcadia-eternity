import {
  bindSelectionWindow,
  selectionWindow,
  type BattleState,
  type BattleMessage,
  BattleHistory,
  type BattleHistoryView,
  BattleStatus,
  BattleMessageType,
  type PlayerBattleMessage,
  notifyBattleMessage,
  publicBattleMessage,
  type playerId,
  type PlayerTimerState,
  type TimerConfig,
  type TimerSnapshot,
  TimerState,
  type Events,
} from '@arcadia-eternity/const'
import {
  type ClientToServerEvents,
  type PrivateRoomPeerSignalEvent,
  type ServerToClientEvents,
  type SuccessResponse,
  type ErrorResponse,
  type PrivateRoomBattleStartInfo,
  type CreatePrivateRoomRequest,
  type GetPrivateRoomInfoRequest,
  type JoinPrivateRoomRequest,
  type JoinPrivateRoomSpectatorRequest,
  type ServerEnvironmentAcceptance,
  type MatchmakingRequest,
  type ServerState,
  type SubmitPrivateRoomTeamRequest,
  type SendPrivateRoomPeerSignalRequest,
} from '@arcadia-eternity/protocol'
import { type PlayerSelectionSchemaType, type PetSchemaType } from '@arcadia-eternity/schema'
import { io, type ManagerOptions, type Socket } from 'socket.io-client'
import { nanoid } from 'nanoid'

// 私人房间相关类型定义
export type PrivateRoomConfig = CreatePrivateRoomRequest['config']
export type CreatePrivateRoomData = CreatePrivateRoomRequest
export type JoinPrivateRoomData = JoinPrivateRoomRequest
export type JoinSpectatorData = JoinPrivateRoomSpectatorRequest

export type SendPrivateRoomPeerSignalData = SendPrivateRoomPeerSignalRequest

type BattleClientOptions = {
  serverUrl: string
  socketPath?: string
  autoReconnect?: boolean
  reconnectAttempts?: number
  actionTimeout?: number
  sessionId?: string // 预设的 sessionId
  auth?: {
    getToken?: () => string | null
    /** Current room seat ID, never a local profile UID or authentication proof. */
    getPlayerId?: () => string
    /** Stable for a server session even if its token is refreshed. */
    getSessionId?: () => string | null
    refreshAuth?: () => Promise<void>
  }
}

type ClientEvents = ServerToClientEvents & {
  battleTerminated: (event: { reason: string }) => void
  battleRoomMissing: (event: { roomId: string }) => void
} & {
  [Type in BattleMessageType]: (message: PlayerBattleMessage<Type>) => void
}
type EventHandler = (...args: unknown[]) => void

type ClientState = {
  status: 'disconnected' | 'connecting' | 'connected'
  matchmaking: 'idle' | 'searching' | 'matched'
  battle: 'idle' | 'active' | 'ended'
  roomId?: string
  opponent?: { id: string; name: string }
}

// These events are dispatched by the client's permanent socket listeners. Other
// events are subscribed directly, with one removable socket callback per subscription.
const messageTypes = new Set(Object.values(BattleMessageType))
const dispatchedEvents = new Set<keyof ClientEvents>([
  ...messageTypes,
  'updateState',
  'battleEvent',
  'roomClosed',
  'opponentDisconnected',
  'opponentReconnected',
  'battleReconnect',
  'reconnectTest',
  'privateRoomEvent',
  'privateRoomPeerSignal',
  'battleTerminated',
  'battleRoomMissing',
  'matchSuccess',
  'matchmakingError',
])

function isDirectSocketEvent(event: keyof ClientEvents): event is keyof ServerToClientEvents {
  return !dispatchedEvents.has(event)
}

export class BattleClient {
  private messageHistory?: BattleHistory
  private messageBattleId?: string
  private lastMessageSequence = -1

  get history(): BattleHistoryView {
    return (this.messageHistory ??= new BattleHistory())
  }

  private resetBattleMessages() {
    this.messageHistory?.reset()
    this.messageBattleId = undefined
    this.lastMessageSequence = -1
  }
  private matchmakingGeneration = 0
  private timedOutMatchmaking = false
  private socket: Socket<ServerToClientEvents, ClientToServerEvents>
  private eventHandlers = new Map<keyof ClientEvents, Set<EventHandler>>()
  private subscriptions = new Map<keyof ClientEvents, Map<EventHandler, Set<EventHandler>>>()
  private timerEventHandlers = new Map<string, Set<(data: unknown) => void>>()
  private state: ClientState = {
    status: 'disconnected',
    matchmaking: 'idle',
    battle: 'idle',
  }
  private options: Required<Omit<BattleClientOptions, 'auth'>> & { auth?: BattleClientOptions['auth'] }

  // 专门的状态变化监听器
  private stateChangeListeners = new Set<(state: ClientState) => void>()

  // 新架构：Timer快照本地缓存
  private timerSnapshots = new Map<playerId, TimerSnapshot>()
  private timerRefresh = 0
  private lastBattleEndEventAt: number = 0
  private currentBattleTurn: number | null = null
  private battleGeneration = 0

  // 多实例支持：会话管理
  private sessionId: string
  private authIdentity: string | null | undefined
  private connectionTask?: Promise<void>
  private connecting = false
  private connectionEpoch = 0
  private cancelConnection?: (error: Error) => void

  /** Endpoint of this connection, used to scope its server-owned content catalog. */
  get serverUrl(): string {
    return this.options.serverUrl
  }

  constructor(options: BattleClientOptions) {
    this.options = {
      socketPath: '/socket.io',
      autoReconnect: true,
      reconnectAttempts: 5,
      actionTimeout: 30000,
      ...options,
    } as Required<BattleClientOptions>

    // 使用预设的 sessionId 或创建新的
    this.sessionId = options.sessionId || this.getOrCreateSessionId()

    // 在构造函数中就创建socket
    this.socket = this.createSocket()
    this.setupEventListeners()
  }

  private createSocket() {
    const socketConfig: Partial<ManagerOptions> = {
      autoConnect: false,
      reconnection: this.options.autoReconnect,
      reconnectionAttempts: this.options.reconnectAttempts,
      reconnectionDelay: 1000,
      path: this.normalizeSocketPath(this.options.socketPath),
    }

    // 初始化时设置认证信息
    this.updateSocketAuth(socketConfig)

    return io(this.options.serverUrl, socketConfig)
  }

  private normalizeSocketPath(pathValue: string): string {
    const trimmed = pathValue.trim()
    if (!trimmed) return '/socket.io'
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  }

  private getOrCreateSessionId(): string {
    try {
      // 首先尝试从 sessionStorage 获取（标签页级别）
      let sessionId = sessionStorage.getItem('battle-session-id')

      if (!sessionId) {
        // 直接用 nanoid 生成全局唯一ID
        sessionId = nanoid()
        sessionStorage.setItem('battle-session-id', sessionId)
      }

      return sessionId
    } catch {
      // 如果 sessionStorage 不可用，直接生成
      return nanoid()
    }
  }

  private updateSocketAuth(config?: Record<string, unknown>) {
    // Socket.IO invokes this for every handshake, including automatic reconnects.
    // Profile and seat IDs are deliberately absent: only the server token authorizes a session.
    const auth = (callback: (data: { token?: string }) => void) => {
      let token: string | null
      let sessionId: string | null
      try {
        token = this.options.auth?.getToken?.() ?? null
        sessionId = this.options.auth?.getSessionId?.() ?? null
      } catch (error) {
        token = null
        sessionId = null
        console.warn('Failed to read session credentials:', error)
      }

      const identity = token ? (sessionId ? `session:${sessionId}` : `token:${token}`) : null
      if (this.authIdentity !== undefined && this.authIdentity !== identity) {
        if (this.state.battle === 'active' || this.state.roomId) {
          this.markBattleEnded('session-changed')
        }
        this.resetState()
      }
      this.authIdentity = identity
      callback(token ? { token } : {})
    }

    if (config) {
      config.auth = auth
      config.query = {}
    } else {
      this.socket.auth = auth
      this.socket.io.opts.query = {}
    }
  }

  // 公开的状态获取方法
  get currentState() {
    return { ...this.state }
  }

  // 获取实例信息
  get instanceInfo() {
    return {
      sessionId: this.sessionId,
    }
  }

  // 公开的状态重置方法
  resetState() {
    this.resetBattleMessages()
    this.timedOutMatchmaking = false
    this.updateState({
      matchmaking: 'idle',
      battle: 'idle',
      roomId: undefined,
      opponent: undefined,
    })
    this.lastBattleEndEventAt = 0
    this.currentBattleTurn = null

    // 清理Timer快照缓存
    this.clearTimerSnapshots()
  }

  private prepareBattleRoom(roomId: string) {
    if (this.state.battle === 'active' && this.state.roomId === roomId) return false
    this.resetBattleMessages()
    this.clearTimerSnapshots()
    this.lastBattleEndEventAt = 0
    this.currentBattleTurn = null
    return true
  }

  /** A room snapshot and the start event can arrive in either order. */
  adoptPrivateRoomBattle(roomId: string): void {
    if (!this.prepareBattleRoom(roomId)) return
    this.updateState({ matchmaking: 'matched', battle: 'active', roomId, opponent: undefined })
  }

  async connect(): Promise<void> {
    return this.startConnection()
  }

  private startConnection(refreshFirst = false): Promise<void> {
    if (this.connectionTask) return this.connectionTask
    this.connecting = true
    const epoch = this.connectionEpoch
    this.connectionTask = (async () => {
      if (refreshFirst) {
        await this.options.auth?.refreshAuth?.()
      }
      await this.connectWithRetry(epoch)
    })().finally(() => {
      this.connecting = false
      this.connectionTask = undefined
    })
    return this.connectionTask
  }

  private async connectWithRetry(epoch: number, retryCount = 0): Promise<void> {
    if (epoch !== this.connectionEpoch) throw new Error('Connection cancelled')
    const maxRetries = 2

    try {
      await this.attemptConnection()
    } catch (error) {
      if (epoch !== this.connectionEpoch) throw new Error('Connection cancelled', { cause: error })
      if (this.isAuthError(error) && retryCount < maxRetries && this.options.auth?.refreshAuth) {
        await this.options.auth.refreshAuth()
        return this.connectWithRetry(epoch, retryCount + 1)
      }

      this.updateState({ status: 'disconnected' })
      throw error
    }
  }

  private attemptConnection(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.socket?.connected) return resolve()
      this.updateSocketAuth()

      const cleanup = () => {
        clearTimeout(connectTimeout)
        this.socket.off('connect', onConnect)
        this.socket.off('connect_error', onError)
        this.cancelConnection = undefined
      }
      const onConnect = () => {
        cleanup()
        this.updateState({ status: 'connected' })
        this.socket.emit('getServerState', response => {
          if (response.status === 'SUCCESS') {
            this.eventHandlers.get('updateState')?.forEach(handler => handler(response.data))
          }
        })
        resolve()
      }
      const onError = (error: Error) => {
        cleanup()
        this.updateState({ status: 'disconnected' })
        reject(error)
      }
      const connectTimeout = setTimeout(() => {
        onError(new Error('Connection timeout'))
        this.socket.disconnect()
      }, this.options.actionTimeout)

      this.cancelConnection = onError
      this.socket.once('connect', onConnect)
      this.socket.once('connect_error', onError)
      this.updateState({ status: 'connecting' })
      this.socket.connect()
    })
  }

  private isAuthError(error: unknown): boolean {
    const message = error && typeof error === 'object' && 'message' in error ? error.message : undefined
    const errorMessage = typeof message === 'string' ? message : typeof error === 'string' ? error : ''
    return (
      errorMessage.includes('INVALID_TOKEN') ||
      errorMessage.includes('INVALID_SESSION') ||
      errorMessage.includes('SESSION_EXPIRED') ||
      errorMessage.includes('SESSION_REQUIRED') ||
      errorMessage.includes('TOKEN_REQUIRED') ||
      errorMessage.includes('TOKEN_REQUIRED_FOR_REGISTERED_USER') ||
      errorMessage.includes('AUTHENTICATION_ERROR')
    )
  }

  disconnect() {
    this.connectionEpoch += 1
    this.cancelConnection?.(new Error('Connection cancelled'))
    if (this.socket) {
      this.socket.disconnect()
    }
    this.updateState({
      status: 'disconnected',
      matchmaking: 'idle',
      battle: 'idle',
      roomId: undefined,
      opponent: undefined,
    })

    // 清理事件处理器和缓存
    this.clearEventHandlers()
    this.resetBattleMessages()
    this.clearTimerSnapshots()
  }

  async joinMatchmaking(data: MatchmakingRequest): Promise<void> {
    this.verifyConnection()
    if (this.timedOutMatchmaking) throw new Error('仍在确认上次匹配已取消，请稍后重试')
    const generation = ++this.matchmakingGeneration
    this.updateState({ matchmaking: 'searching' })
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (generation === this.matchmakingGeneration && this.state.matchmaking === 'searching') {
          // The queue belongs to the seat, which may have other connected sockets.
          this.timedOutMatchmaking = true
          this.retryTimedOutCancellation()
        }
        reject(new Error('Matchmaking timeout'))
      }, this.options.actionTimeout)
      this.socket.emit('joinMatchmaking', data, response => {
        clearTimeout(timeout)
        if (generation !== this.matchmakingGeneration) {
          resolve()
          return
        }
        this.handleMatchmakingResponse(response, resolve, reject)
      })
    })
  }

  async cancelMatchmaking(): Promise<void> {
    if (this.state.matchmaking !== 'searching' && !this.timedOutMatchmaking) {
      throw new Error('当前没有在匹配队列中')
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('取消匹配超时'))
      }, this.options.actionTimeout)

      this.socket.emit('cancelMatchmaking', response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          this.timedOutMatchmaking = false
          ++this.matchmakingGeneration
          this.updateState({
            matchmaking: 'idle',
            roomId: undefined,
            opponent: undefined,
          })
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  getServerState(): Promise<ServerState> {
    if (!this.socket.connected) return Promise.reject(new Error('BattleClient not connected'))
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Server state request timed out')), this.options.actionTimeout)
      this.socket.emit('getServerState', response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') resolve(response.data)
        else reject(new Error(response.code))
      })
    })
  }

  async sendplayerSelection(
    selection: PlayerSelectionSchemaType,
    expectedWindow = selectionWindow(selection),
  ): Promise<void> {
    const generation = this.verifyBattleActive()
    const expectedTurn = this.currentBattleTurn ?? (await this.getBattleState()).currentTurn
    this.assertCurrentBattle(generation)
    const request = {
      ...selection,
      expectedTurn,
      requestId: nanoid(),
      ...(expectedWindow !== undefined && { expectedWindow }),
    }
    return new Promise((resolve, reject) => {
      let timeout: ReturnType<typeof setTimeout>
      let settled = false
      let attempts = 0
      const send = () => {
        attempts += 1
        timeout = setTimeout(() => {
          if (settled) return
          if (attempts < 2 && this.socket.connected && generation === this.battleGeneration) {
            // An acknowledgement may be lost after the server accepted the action.
            // Retransmit the exact request so the server can return its saved result.
            send()
          } else {
            settled = true
            reject(new Error('Action timeout'))
          }
        }, this.options.actionTimeout)

        this.socket.emit('submitPlayerSelection', request, response => {
          if (settled) return
          settled = true
          clearTimeout(timeout)
          try {
            this.battleResult(generation, response)
            resolve()
          } catch (error) {
            reject(error)
          }
        })
      }
      send()
    })
  }

  async getBattleState(): Promise<BattleState> {
    const generation = this.verifyBattleActive()
    const response = await this.socket.timeout(this.options.actionTimeout).emitWithAck('getState')
    const state = this.battleResult(generation, response).data
    if (!state) throw new Error('Invalid battle state response')
    this.currentBattleTurn = Math.max(this.currentBattleTurn ?? 0, state.currentTurn)
    if (state.status === BattleStatus.Ended) this.markBattleEnded('state-ended')
    return state
  }

  async getAvailableSelection(): Promise<PlayerSelectionSchemaType[]> {
    const generation = this.verifyBattleActive()
    const response = await this.socket.timeout(this.options.actionTimeout).emitWithAck('getAvailableSelection')
    const result = this.battleResult(generation, response)
    return bindSelectionWindow(result.data ?? [], result.window)
  }

  async ready(): Promise<void> {
    const generation = this.verifyBattleActive()
    const response = await this.socket.timeout(this.options.actionTimeout).emitWithAck('ready')
    this.battleResult(generation, response)
  }

  // 计时器相关方法
  async isTimerEnabled(): Promise<boolean> {
    const generation = this.verifyBattleActive()
    const response = await this.socket.timeout(this.options.actionTimeout).emitWithAck('isTimerEnabled')
    return this.battleResult(generation, response).data
  }

  async getPlayerTimerState(playerId: playerId): Promise<PlayerTimerState | null> {
    const generation = this.verifyBattleActive()
    const response = await this.socket
      .timeout(this.options.actionTimeout)
      .emitWithAck('getPlayerTimerState', { playerId })
    return this.battleResult(generation, response).data
  }

  async getAllPlayerTimerStates(): Promise<PlayerTimerState[]> {
    const generation = this.verifyBattleActive()
    const response = await this.socket.timeout(this.options.actionTimeout).emitWithAck('getAllPlayerTimerStates')
    return this.battleResult(generation, response).data
  }

  async getTimerConfig(): Promise<TimerConfig> {
    const generation = this.verifyBattleActive()
    const response = await this.socket.timeout(this.options.actionTimeout).emitWithAck('getTimerConfig')
    return this.battleResult(generation, response).data
  }

  async refreshTimerSnapshotsFromServer(): Promise<void> {
    const generation = this.verifyBattleActive()
    const refresh = ++this.timerRefresh
    const before = new Map(this.timerSnapshots)
    const [timerStates, timerConfig] = await Promise.all([this.getAllPlayerTimerStates(), this.getTimerConfig()])
    this.assertCurrentBattle(generation)
    if (refresh !== this.timerRefresh) return
    // A push may supersede the query while we wait for the other acknowledgement.
    // Keep timestamps on the host's clock so subsequent pushes remain comparable.
    const snapshots: TimerSnapshot[] = timerStates
      .filter(({ playerId }) => before.get(playerId) === this.timerSnapshots.get(playerId))
      .map(timerState => ({
        timestamp: Math.max(timerState.lastUpdateTime, before.get(timerState.playerId)?.timestamp ?? 0),
        playerId: timerState.playerId,
        state: timerState.state,
        remainingTurnTime: timerState.remainingTurnTime,
        remainingTotalTime: timerState.remainingTotalTime,
        config: timerConfig,
        hasActiveAnimations: timerState.hasActiveAnimations ?? false,
        pauseReason: timerState.state === TimerState.Paused ? 'system' : undefined,
      }))

    if (!snapshots.length) return
    this.updateTimerSnapshots(snapshots)

    const snapshotHandlers = this.timerEventHandlers.get('timerSnapshot')
    if (snapshotHandlers) {
      const payload = { snapshots }
      snapshotHandlers.forEach(handler => handler(payload))
    }
  }

  async startAnimation(source: string, expectedDuration: number, ownerId: playerId): Promise<string> {
    const generation = this.verifyBattleActive()
    const response = await this.socket
      .timeout(this.options.actionTimeout)
      .emitWithAck('startAnimation', { source, expectedDuration, ownerId })
    return this.battleResult(generation, response).data
  }

  async endAnimation(animationId: string, actualDuration?: number): Promise<void> {
    this.verifyBattleActive()

    return new Promise(resolve => {
      this.socket.emit('endAnimation', { animationId, actualDuration })
      resolve()
    })
  }

  // 私人房间相关方法
  async createPrivateRoom(data: CreatePrivateRoomData): Promise<string> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Create room timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('createPrivateRoom', data, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve(response.data.roomCode)
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async joinPrivateRoom(data: JoinPrivateRoomData): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Join room timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('joinPrivateRoom', data, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async joinPrivateRoomAsSpectator(data: JoinSpectatorData): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Join as spectator timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('joinPrivateRoomAsSpectator', data, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async leavePrivateRoom(): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Leave room timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('leavePrivateRoom', response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          this.resetState()
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async submitPrivateRoomTeam(request: SubmitPrivateRoomTeamRequest): Promise<void> {
    this.verifyConnection()
    const result = await this.socket.timeout(this.options.actionTimeout).emitWithAck('submitPrivateRoomTeam', request)
    if (result.status !== 'SUCCESS') throw this.parseError(result)
  }

  async togglePrivateRoomReady(team?: PetSchemaType[], environment?: ServerEnvironmentAcceptance): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Toggle ready timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('togglePrivateRoomReady', { team, ...(environment && { environment }) }, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async startPrivateRoomBattle(
    hostTeam?: PetSchemaType[],
    environment?: ServerEnvironmentAcceptance,
  ): Promise<PrivateRoomBattleStartInfo> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Start battle timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('startPrivateRoomBattle', { hostTeam, ...(environment && { environment }) }, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve(response.data)
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async finishPrivateRoomBattle(data: { winner: string | null; reason: string; battleRoomId?: string }): Promise<void> {
    this.verifyConnection()
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Finish battle timeout')), this.options.actionTimeout)
      this.socket.emit('finishPrivateRoomBattle', data, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') resolve()
        else reject(this.parseError(response))
      })
    })
  }

  async sendPrivateRoomPeerSignal(data: SendPrivateRoomPeerSignalData): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Send private room peer signal timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('sendPrivateRoomPeerSignal', data, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async getPrivateRoomInfo(
    roomCode: string,
    knownEnvironment?: GetPrivateRoomInfoRequest['knownEnvironment'],
  ): Promise<unknown> {
    this.verifyConnection()
    const response = await this.socket
      .timeout(this.options.actionTimeout)
      .emitWithAck('getPrivateRoomInfo', knownEnvironment ? { roomCode, knownEnvironment } : { roomCode })
    if (response.status !== 'SUCCESS') throw this.parseError(response)
    return response.data
  }

  async getCurrentPrivateRoom(): Promise<unknown> {
    this.verifyConnection()

    const response = await this.socket.timeout(this.options.actionTimeout).emitWithAck('getCurrentPrivateRoom')
    if (response.status !== 'SUCCESS') throw this.parseError(response)
    return response.data
  }

  async updatePrivateRoomRuleSet(data: { ruleSetId: string }): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Update rule set timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('updatePrivateRoomRuleSet', data, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async updatePrivateRoomConfig(data: {
    ruleSetId?: string
    allowSpectators?: boolean
    maxSpectators?: number
    spectatorMode?: 'free' | 'player1' | 'player2' | 'god'
    isPrivate?: boolean
    password?: string
  }): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Update room config timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('updatePrivateRoomConfig', data, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async transferPrivateRoomHost(targetPlayerId: string): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Transfer host timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('transferPrivateRoomHost', { targetPlayerId }, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async kickPlayerFromPrivateRoom(targetPlayerId: string): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Kick player timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('kickPlayerFromPrivateRoom', { targetPlayerId }, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async switchToSpectator(): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Switch to spectator timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('switchToSpectator', {}, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async switchToPlayer(team: PetSchemaType[]): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Switch to player timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('switchToPlayer', { team }, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async joinSpectateBattle(battleRoomId: string): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Join spectate battle timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('joinSpectateBattle', { battleRoomId }, response => {
        clearTimeout(timeout)
        if (response.status === 'SUCCESS') {
          // Update battle state to active for spectators
          this.updateState({
            battle: 'active',
            roomId: battleRoomId,
          })
          resolve()
        } else {
          reject(this.parseError(response))
        }
      })
    })
  }

  async leaveSpectateBattle(): Promise<void> {
    this.verifyConnection()

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Leave spectate battle timeout'))
      }, this.options.actionTimeout)

      this.socket.emit('leaveSpectateBattle', {}, (response: { status: string; error?: string }) => {
        clearTimeout(timeout)
        if (response.status === 'LEFT_SPECTATE') {
          // Update battle state to idle for spectators
          this.updateState({
            battle: 'idle',
            roomId: undefined,
          })
          resolve()
        } else {
          reject(new Error(response.error || 'Failed to leave spectate battle'))
        }
      })
    })
  }

  // 新架构：Timer快照相关方法

  /**
   * 获取玩家Timer快照（优先使用本地缓存）
   */
  getPlayerTimerSnapshot(playerId: playerId): TimerSnapshot | null {
    return this.timerSnapshots.get(playerId) || null
  }

  /**
   * 获取所有Timer快照
   */
  getAllTimerSnapshots(): TimerSnapshot[] {
    return Array.from(this.timerSnapshots.values())
  }

  /**
   * 更新Timer快照缓存
   */
  private updateTimerSnapshots(snapshots: TimerSnapshot[]): void {
    snapshots.forEach(snapshot => {
      this.timerSnapshots.set(snapshot.playerId, snapshot)
    })
  }

  /**
   * 清理Timer快照缓存
   */
  private clearTimerSnapshots(): void {
    this.timerSnapshots.clear()
  }

  /** Remove external subscriptions while preserving the client's own socket listeners. */
  private clearEventHandlers(): void {
    for (const [event, handlers] of this.eventHandlers) {
      if (!isDirectSocketEvent(event)) continue
      for (const handler of handlers) this.socket.off(event, handler as never)
    }
    for (const subscriptions of this.subscriptions.values())
      for (const wrappers of subscriptions.values()) wrappers.clear()
    this.eventHandlers.clear()
    this.subscriptions.clear()
    this.timerEventHandlers.clear()
    this.stateChangeListeners.clear()
  }

  once<T extends keyof ClientEvents>(event: T, listener: ClientEvents[T]): this {
    this.subscribe(event, listener, true)
    return this
  }

  on<T extends keyof ClientEvents>(event: T, handler: ClientEvents[T]): () => void {
    return this.subscribe(event, handler, false)
  }

  private subscribe<T extends keyof ClientEvents>(event: T, handler: ClientEvents[T], once: boolean): () => void {
    const original = handler as EventHandler
    const handlers = this.eventHandlers.get(event) ?? new Set()
    const subscriptions = this.subscriptions.get(event) ?? new Map()
    const wrappers = subscriptions.get(original) ?? new Set()
    const wrapper = (...args: unknown[]) => {
      if (once) unsubscribe()
      return original(...args)
    }
    const unsubscribe = () => {
      if (!wrappers.delete(wrapper)) return
      handlers.delete(wrapper)
      if (isDirectSocketEvent(event)) this.socket.off(event, wrapper as never)
      if (!wrappers.size) subscriptions.delete(original)
      if (!handlers.size) this.eventHandlers.delete(event)
      if (!subscriptions.size) this.subscriptions.delete(event)
    }
    handlers.add(wrapper)
    wrappers.add(wrapper)
    subscriptions.set(original, wrappers)
    this.eventHandlers.set(event, handlers)
    this.subscriptions.set(event, subscriptions)
    if (isDirectSocketEvent(event)) this.socket.on(event, wrapper as never)
    return unsubscribe
  }

  off<T extends keyof ClientEvents>(event: T, handler: ClientEvents[T]): void {
    const original = handler as EventHandler
    const wrappers = this.subscriptions.get(event)?.get(original)
    if (!wrappers) return
    for (const wrapper of wrappers) {
      this.eventHandlers.get(event)?.delete(wrapper)
      if (isDirectSocketEvent(event)) this.socket.off(event, wrapper as never)
    }
    this.subscriptions.get(event)?.delete(original)
    if (!this.eventHandlers.get(event)?.size) this.eventHandlers.delete(event)
    if (!this.subscriptions.get(event)?.size) this.subscriptions.delete(event)
    wrappers.clear()
  }

  // 状态变化监听器管理
  onStateChange(listener: (state: ClientState) => void): () => void {
    this.stateChangeListeners.add(listener)
    return () => this.offStateChange(listener)
  }

  offStateChange(listener: (state: ClientState) => void): void {
    this.stateChangeListeners.delete(listener)
  }

  // 计时器事件订阅方法
  onTimerEvent<K extends keyof Events>(eventType: K, handler: (data: Events[K]) => void): () => void {
    if (!this.timerEventHandlers.has(eventType)) {
      this.timerEventHandlers.set(eventType, new Set())
    }

    this.timerEventHandlers.get(eventType)?.add(handler as unknown as (data: unknown) => void)

    return () => this.offTimerEvent(eventType, handler)
  }

  offTimerEvent<K extends keyof Events>(eventType: K, handler: (data: Events[K]) => void): void {
    const handlers = this.timerEventHandlers.get(eventType)
    if (handlers) {
      handlers.delete(handler as unknown as (data: unknown) => void)
      if (handlers.size === 0) {
        this.timerEventHandlers.delete(eventType)
      }
    }
  }

  private retryTimedOutCancellation() {
    if (!this.timedOutMatchmaking || !this.socket.connected) return
    this.socket.emit('cancelMatchmaking', response => {
      if (response.status === 'SUCCESS') {
        this.timedOutMatchmaking = false
        ++this.matchmakingGeneration
        if (this.state.matchmaking === 'searching') this.updateState({ matchmaking: 'idle' })
      } else if (response.code === 'MATCH_ALREADY_STARTED') this.timedOutMatchmaking = false
    })
  }

  private setupEventListeners() {
    // 连接状态事件
    this.socket.on('connect', () => {
      this.updateState({ status: 'connected' })
      this.retryTimedOutCancellation()
    })

    this.socket.on('disconnect', () => {
      ++this.battleGeneration
      ++this.matchmakingGeneration
      if (this.state.matchmaking === 'searching') this.updateState({ matchmaking: 'idle' })
      // 保留 battle/matchmaking 状态，避免短暂断线被误判为战斗结束
      this.updateState({
        status: 'disconnected',
      })
    })

    this.socket.on('connect_error', error => {
      if (!this.connecting && this.options.autoReconnect && this.isAuthError(error) && this.options.auth?.refreshAuth) {
        // Middleware auth rejection stops Socket.IO's automatic reconnect. Obtain a
        // new server session explicitly; its identity change clears the old room.
        void this.startConnection(true).catch(refreshError => {
          this.updateState({ status: 'disconnected' })
          console.warn('Failed to reconnect session:', refreshError)
        })
      }
    })

    // 服务器状态更新事件
    this.socket.on('updateState', serverState => {
      const handlers = this.eventHandlers.get('updateState')
      if (handlers) {
        handlers.forEach(handler => handler(serverState))
      }
    })

    // 游戏事件
    this.socket.on('matchmakingError', response => {
      this.timedOutMatchmaking = false
      ++this.matchmakingGeneration
      if (this.state.matchmaking === 'searching') this.updateState({ matchmaking: 'idle' })
      this.eventHandlers.get('matchmakingError')?.forEach(handler => handler(response))
    })

    this.socket.on('matchSuccess', response => {
      if (response.status === 'SUCCESS') {
        this.prepareBattleRoom(response.data.roomId)
        this.timedOutMatchmaking = false
        this.updateState({
          matchmaking: 'matched',
          battle: 'active',
          roomId: response.data.roomId,
          opponent: response.data.opponent,
        })
        this.eventHandlers.get('matchSuccess')?.forEach(handler => handler(response))
      } else {
        console.error('❌ Match success event with error status:', response)
      }
    })

    this.socket.on('battleEvent', message => this.dispatchBattleMessage(message))
    this.socket.on('battleEventBatch', messages => {
      for (const message of messages) this.dispatchBattleMessage(message)
    })

    // 房间关闭通知（服务端强制结束/清理）
    this.socket.on('roomClosed', message => {
      const closedSoonAfterBattleEnd = Date.now() - this.lastBattleEndEventAt < 15000
      if (this.state.roomId === message.roomId && !closedSoonAfterBattleEnd) {
        this.markBattleEnded('room-closed')
      }
      const handlers = this.eventHandlers.get('roomClosed')
      if (handlers) {
        handlers.forEach(handler => handler(message))
      }
    })

    // 计时器事件处理
    this.socket.on('timerEvent', event => {
      const handlers = this.timerEventHandlers.get(event.type)
      if (handlers) {
        handlers.forEach(handler => handler(event.data))
      }
    })

    // 新架构：Timer快照事件处理
    this.socket.on('timerSnapshot', data => {
      const snapshots = (data.snapshots as TimerSnapshot[] | undefined)?.filter(
        snapshot => !(snapshot.timestamp < (this.timerSnapshots.get(snapshot.playerId)?.timestamp ?? 0)),
      )
      if (snapshots?.length) {
        this.updateTimerSnapshots(snapshots)

        // 触发timerSnapshot事件处理器
        const handlers = this.timerEventHandlers.get('timerSnapshot')
        if (handlers) {
          handlers.forEach(handler => handler({ snapshots }))
        }
      }
    })

    // 新架构：Timer事件批处理
    this.socket.on('timerEventBatch', events => {
      const batch = events as Array<{ type: string; data: unknown }>
      batch.forEach(event => {
        const handlers = this.timerEventHandlers.get(event.type)
        if (handlers) {
          handlers.forEach(handler => handler(event.data))
        }
      })
    })

    // 掉线重连事件处理
    this.socket.on('opponentDisconnected', data => {
      const handlers = this.eventHandlers.get('opponentDisconnected')
      if (handlers) {
        handlers.forEach(handler => handler(data))
      }
    })

    this.socket.on('opponentReconnected', data => {
      const handlers = this.eventHandlers.get('opponentReconnected')
      if (handlers) {
        handlers.forEach(handler => handler(data))
      }
    })

    // 战斗重连事件处理（用于页面刷新后自动跳转）
    this.socket.on('battleReconnect', data => {
      this.prepareBattleRoom(data.roomId)
      if (data.fullBattleState)
        this.currentBattleTurn = Math.max(this.currentBattleTurn ?? 0, data.fullBattleState.currentTurn)
      this.messageHistory?.reconnect(this.currentBattleTurn ?? 0, data.fullBattleState?.sequenceId)
      const handlers = this.eventHandlers.get('battleReconnect')
      this.updateState({
        matchmaking: 'matched',
        battle: 'active',
        roomId: data.roomId,
      })
      if (handlers) {
        handlers.forEach(handler => handler(data))
      }
    })

    // 重连测试事件处理（用于验证消息发送是否正常）
    this.socket.on('reconnectTest', data => {
      const handlers = this.eventHandlers.get('reconnectTest')
      if (handlers) {
        handlers.forEach(handler => handler(data))
      }
    })

    // 私人房间事件处理
    this.socket.on('privateRoomEvent', event => {
      if (event.type === 'battleStarted' && event.data.battleMode === 'server' && event.data.battleRoomId)
        this.adoptPrivateRoomBattle(event.data.battleRoomId)
      const handlers = this.eventHandlers.get('privateRoomEvent')
      if (handlers) {
        handlers.forEach(handler => {
          handler(event)
        })
      }
    })

    this.socket.on('privateRoomPeerSignal', (event: PrivateRoomPeerSignalEvent) => {
      const handlers = this.eventHandlers.get('privateRoomPeerSignal')
      if (handlers) {
        handlers.forEach(handler => handler(event))
      }
    })

    // 心跳处理
    this.socket.on('ping', async () => this.socket.emit('pong'))
  }

  private dispatchBattleMessage(message: BattleMessage) {
    if (this.messageBattleId !== message.battleId) {
      this.messageBattleId = message.battleId
      this.lastMessageSequence = -1
    }
    if (message.sequenceId === undefined || message.sequenceId > this.lastMessageSequence) {
      if (message.sequenceId !== undefined) this.lastMessageSequence = message.sequenceId
      this.trackBattleTurn(message)
      this.messageHistory?.accept(message)
      const handlers = this.eventHandlers.get(message.type)
      if (handlers?.size && messageTypes.has(message.type)) {
        const delivery = structuredClone(publicBattleMessage(message))
        for (const handler of [...handlers]) notifyBattleMessage(handler, delivery)
      }
    }
    this.eventHandlers.get('battleEvent')?.forEach(handler => handler(message))
    if (this.isBattleEndMessageType(message.type)) this.lastBattleEndEventAt = Date.now()
  }

  private trackBattleTurn(message: BattleMessage): void {
    if (message.type === BattleMessageType.TurnStart) {
      this.currentBattleTurn = message.data.turn
    }
    const delta = message.stateDelta
    if (delta && typeof delta === 'object' && !Array.isArray(delta) && 'currentTurn' in delta) {
      const change = delta.currentTurn
      if (Array.isArray(change) && (change.length === 1 || change.length === 2)) {
        const turn = change.at(-1)
        if (typeof turn === 'number') this.currentBattleTurn = turn
      }
    }
  }

  private updateState(partialState: Partial<ClientState>) {
    const next = { ...this.state, ...partialState }
    if (next.roomId !== this.state.roomId || next.battle !== this.state.battle) ++this.battleGeneration
    this.state = next

    // 触发专门的状态变化监听器
    this.stateChangeListeners.forEach(listener => {
      try {
        listener(this.state)
      } catch (error) {
        console.error('State change listener error:', error)
      }
    })
  }

  private verifyConnection() {
    if (!this.socket?.connected) {
      throw new Error('Not connected to server')
    }
  }

  private verifyBattleActive() {
    this.verifyConnection()
    if (this.state.battle !== 'active') {
      throw new Error('Battle is not active')
    }
    return this.battleGeneration
  }

  private assertCurrentBattle(generation: number) {
    if (generation !== this.battleGeneration) throw new Error('Stale battle request')
  }

  private battleResult<T extends SuccessResponse<unknown>>(generation: number, response: T | ErrorResponse): T {
    this.assertCurrentBattle(generation)
    if (response.status === 'SUCCESS') return response
    // Only a request targeting the active battle can invalidate its room.
    // A failed join or lookup by room code says nothing about this seat.
    if (response.code === 'ROOM_NOT_FOUND' && this.state.roomId) {
      const roomId = this.state.roomId
      this.eventHandlers.get('battleRoomMissing')?.forEach(handler => handler({ roomId }))
    }
    throw this.parseError(response)
  }

  private handleMatchmakingResponse(
    response: SuccessResponse<{ status: 'QUEUED' }> | ErrorResponse,
    resolve: () => void,
    reject: (error: Error) => void,
  ) {
    if (response.status === 'SUCCESS') {
      // 确认协议中返回的数据结构
      if (!response.data) {
        reject(new Error('Invalid matchmaking response'))
        return
      }
      resolve()
    } else {
      this.updateState({ matchmaking: 'idle' })
      reject(this.parseError(response))
    }
  }

  private parseError(response: ErrorResponse): Error {
    this.handlePotentialBattleUnavailable(response)
    return new Error(response.details ? `${response.code}: ${response.details}` : response.code)
  }

  private markBattleEnded(reason: string): void {
    if (this.state.battle === 'ended' && !this.state.roomId && !this.state.opponent) {
      return
    }

    this.updateState({
      matchmaking: 'idle',
      battle: 'ended',
      roomId: undefined,
      opponent: undefined,
    })

    const handlers = this.eventHandlers.get('battleTerminated')
    if (handlers) {
      handlers.forEach(handler => handler({ reason }))
    }
  }

  private handlePotentialBattleUnavailable(response: ErrorResponse): void {
    const code = response.code
    const details = response.details ?? ''
    const detailUpper = details.toUpperCase()

    const directTerminalCodes = new Set(['NOT_IN_BATTLE', 'BATTLE_NOT_FOUND', 'BATTLE_ALREADY_ENDED'])

    if (directTerminalCodes.has(code)) {
      this.markBattleEnded(code)
      return
    }

    const wrappedTerminalCodes = new Set([
      'BATTLE_ACTION_ERROR',
      'GET_SELECTION_ERROR',
      'GET_STATE_ERROR',
      'READY_ERROR',
    ])

    if (wrappedTerminalCodes.has(code)) {
      const wrappedTerminal =
        detailUpper.includes('NOT_IN_BATTLE') ||
        detailUpper.includes('BATTLE_NOT_FOUND') ||
        detailUpper.includes('BATTLE_ALREADY_ENDED') ||
        detailUpper.includes('BATTLE IS NOT ACTIVE')
      if (wrappedTerminal) {
        this.markBattleEnded(`${code}:${details}`)
      }
    }
  }

  private isBattleEndMessageType(messageType: string): boolean {
    return messageType === 'BATTLE_END' || messageType === BattleMessageType.BattleEnd
  }
}
