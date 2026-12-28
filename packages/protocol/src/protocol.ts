// src/protocol.ts
import type { BattleMessage, BattleState, TimerConfig, PlayerTimerState } from '@arcadia-eternity/const'
import type {
  PlayerSchemaType,
  PlayerSelectionSchemaType,
  PetSchemaType,
  PackLock,
  AssetLock,
} from '@arcadia-eternity/schema'
import type { NativeRuntimeIdentity } from './session'
import type {
  PersonalEnvironmentReference,
  ServerEnvironmentAcceptance,
  ServerEnvironmentDescriptor,
} from './environment'

// 重新导出常用类型
export type { PetSchemaType, PlayerSchemaType, PlayerSelectionSchemaType }

// 统一响应类型
export type SuccessResponse<T = undefined> = {
  status: 'SUCCESS'
  data: T
}

export type ErrorResponse = {
  status: 'ERROR'
  code: string
  details?: string
}

export type AckResponse<T = unknown> = (response: SuccessResponse<T> | ErrorResponse) => void

/** Servers require both fields; optional here for legacy transport compatibility. */
export type SubmitPlayerSelectionRequest = PlayerSelectionSchemaType & {
  requestId?: string
  expectedTurn?: number
  expectedWindow?: string
}

export type ServerState = {
  onlinePlayers: number
  matchmakingQueue: number
  matchmakingQueueByEnvironment?: Record<string, number>
  rooms: number
  playersInRooms: number
}

/** Ordinary server-authoritative matching; all players use the same server timer preset. */
export type MatchmakingRequest =
  | PlayerSchemaType
  | {
      playerSchema: PlayerSchemaType
      /** Legacy standard is accepted without enabling the removed rules service. */
      ruleSetId?: string
      environmentId?: string
      environment?: ServerEnvironmentAcceptance
    }

export interface ServerToClientEvents {
  ping: () => void

  // 获取服务器状态
  updateState: (state: ServerState) => void
  // 战斗事件（保持原始格式）
  battleEvent: (message: BattleMessage) => void
  // 批量战斗事件（新增）
  battleEventBatch: (messages: BattleMessage[]) => void
  // 计时器事件
  timerEvent: (event: { type: string; data: unknown }) => void
  // 新架构：Timer快照事件
  timerSnapshot: (data: { snapshots: unknown[] }) => void
  // 新架构：Timer事件批处理
  timerEventBatch: (events: unknown[]) => void
  // 房间关闭通知
  roomClosed: (message: { roomId: string }) => void
  // 匹配成功事件
  matchSuccess: (
    response: SuccessResponse<{
      roomId: string
      opponent: { id: string; name: string }
    }>,
  ) => void
  // 错误通知事件
  matchmakingError: (error: ErrorResponse) => void
  /** Remaining grace period in seconds. */
  opponentDisconnected: (data: { disconnectedPlayerId: string; graceTimeRemaining: number }) => void
  // 对手重连通知
  opponentReconnected: (data: { reconnectedPlayerId: string }) => void
  // 战斗重连通知（用于页面刷新后自动跳转）
  battleReconnect: (data: {
    roomId: string
    shouldRedirect: boolean
    battleState: string
    fullBattleState?: BattleState // 可选的完整战斗状态，避免客户端额外调用 getState
  }) => void
  // 重连测试事件（用于验证消息发送是否正常）
  reconnectTest: (data: { message: string; timestamp: number }) => void

  // 私人房间事件
  privateRoomEvent: (event: PrivateRoomEvent) => void
  privateRoomEnvironmentRelay: (event: RoomEnvironmentRelayEvent) => void
  privateRoomEnvironmentSignal: (event: RoomEnvironmentSignalEvent) => void
  privateRoomPeerSignal: (event: PrivateRoomPeerSignalEvent) => void
}

export interface ClientToServerEvents {
  // 心跳
  pong: () => void

  // 获取服务器状态
  getServerState: (ack: AckResponse<ServerState>) => void

  // 加入匹配队列
  joinMatchmaking: (data: MatchmakingRequest, callback: AckResponse<{ status: 'QUEUED' }>) => void
  //取消匹配
  cancelMatchmaking: (ack: AckResponse<{ status: 'CANCELED' }>) => void
  // 准备开始对战
  ready: (ack: AckResponse<{ status: 'READY' }>) => void

  // 玩家动作
  submitPlayerSelection: (
    selection: SubmitPlayerSelectionRequest,
    callback: AckResponse<{ status: 'ACTION_ACCEPTED' }>,
  ) => void
  // 获取状态
  getState: (ack: AckResponse<BattleState>) => void
  // 获取可用选项
  getAvailableSelection: (
    ack: (response: (SuccessResponse<PlayerSelectionSchemaType[]> & { window?: string }) | ErrorResponse) => void,
  ) => void

  // 计时器相关事件
  reportAnimationEnd: (data: { animationId: string; actualDuration: number }) => void
  getTimerConfig: (ack: AckResponse<TimerConfig>) => void
  getPlayerTimerState: (data: { playerId: string }, ack: AckResponse<PlayerTimerState | null>) => void
  getAllPlayerTimerStates: (ack: AckResponse<PlayerTimerState[]>) => void
  isTimerEnabled: (ack: AckResponse<boolean>) => void
  startAnimation: (
    data: { source: string; expectedDuration: number; ownerId: string },
    ack: AckResponse<string>,
  ) => void
  endAnimation: (data: { animationId: string; actualDuration?: number }) => void

  // 私人房间相关事件
  createPrivateRoom: (data: CreatePrivateRoomRequest, ack: AckResponse<{ roomCode: string }>) => void
  joinPrivateRoom: (data: JoinPrivateRoomRequest, ack: AckResponse<{ status: 'JOINED' }>) => void
  joinPrivateRoomAsSpectator: (data: JoinPrivateRoomSpectatorRequest, ack: AckResponse<{ status: 'JOINED' }>) => void
  leavePrivateRoom: (ack: AckResponse<{ status: 'LEFT' }>) => void
  submitPrivateRoomTeam: (data: SubmitPrivateRoomTeamRequest, ack: AckResponse<{ status: 'UPDATED' }>) => void
  togglePrivateRoomReady: (data: TogglePrivateRoomReadyRequest, ack: AckResponse<{ status: 'READY_TOGGLED' }>) => void
  startPrivateRoomBattle: (data: StartPrivateRoomBattleRequest, ack: AckResponse<PrivateRoomBattleStartInfo>) => void
  finishPrivateRoomBattle: (
    data: { winner: string | null; reason: string; battleRoomId?: string },
    ack: AckResponse<{ status: 'FINISHED' }>,
  ) => void
  sendPrivateRoomPeerSignal: (data: SendPrivateRoomPeerSignalRequest, ack: AckResponse<{ status: 'FORWARDED' }>) => void
  switchToSpectator: (data: Record<string, never>, ack: AckResponse<{ status: 'SWITCHED' }>) => void
  switchToPlayer: (data: { team: PetSchemaType[] }, ack: AckResponse<{ status: 'SWITCHED' }>) => void
  getPrivateRoomInfo: (data: GetPrivateRoomInfoRequest, ack: AckResponse<PrivateRoomInfo>) => void
  updatePrivateRoomRuleSet: (data: UpdatePrivateRoomRuleSetRequest, ack: AckResponse<{ status: 'UPDATED' }>) => void
  updatePrivateRoomConfig: (data: UpdatePrivateRoomConfigRequest, ack: AckResponse<{ status: 'UPDATED' }>) => void
  transferPrivateRoomHost: (data: TransferPrivateRoomHostRequest, ack: AckResponse<{ status: 'TRANSFERRED' }>) => void
  kickPlayerFromPrivateRoom: (data: KickPlayerFromPrivateRoomRequest, ack: AckResponse<{ status: 'KICKED' }>) => void
  getCurrentPrivateRoom: (ack: AckResponse<PrivateRoomInfo | null>) => void
  joinSpectateBattle: (data: { battleRoomId: string }, ack: AckResponse<{ status: 'SPECTATING' }>) => void
  leaveSpectateBattle: (data: Record<string, never>, ack: AckResponse<{ status: 'LEFT_SPECTATE' }>) => void
}

// 私人房间相关类型定义
export interface CreatePrivateRoomRequest {
  environmentId?: string
  environmentShare?: RoomEnvironmentShare
  personalEnvironment?: PersonalEnvironmentReference
  expectedRuntime?: NativeRuntimeIdentity
  config: {
    ruleSetId?: string
    isPrivate?: boolean
    password?: string
    battleMode?: 'p2p' | 'server'
    p2pTransport?: 'auto' | 'webrtc' | 'relay'
    timerConfig?: Partial<TimerConfig>
    allowFaintSwitch?: boolean
    showHidden?: boolean
    requiredPackLock?: PackLock
    requiredAssetLock?: AssetLock
  }
}

export interface JoinPrivateRoomRequest {
  environmentTransports?: { direct: boolean; relay: boolean }
  roomCode: string
  expectedRuntime?: NativeRuntimeIdentity
  password?: string
  clientPackLock?: PackLock
  clientAssetLock?: AssetLock
}

export interface JoinPrivateRoomSpectatorRequest {
  roomCode: string
  expectedRuntime?: NativeRuntimeIdentity
  password?: string
  clientPackLock?: PackLock
  clientAssetLock?: AssetLock
}

export interface SubmitPrivateRoomTeamRequest {
  roomId: string
  seatId: string
  environment: ServerEnvironmentAcceptance
  team: PetSchemaType[]
}

export interface TogglePrivateRoomReadyRequest {
  environment?: ServerEnvironmentAcceptance
  team?: PetSchemaType[]
}

export interface UpdatePrivateRoomRuleSetRequest {
  ruleSetId: string
}

export interface UpdatePrivateRoomConfigRequest {
  ruleSetId?: string
  isPrivate?: boolean
  password?: string
  battleMode?: 'p2p' | 'server'
  p2pTransport?: 'auto' | 'webrtc' | 'relay'
  timerConfig?: Partial<TimerConfig>
  allowFaintSwitch?: boolean
  showHidden?: boolean
  requiredPackLock?: PackLock
  requiredAssetLock?: AssetLock
}

export interface StartPrivateRoomBattleRequest {
  environment?: ServerEnvironmentAcceptance
  hostTeam?: PetSchemaType[]
}

export interface PrivateRoomBattleHostInfo {
  playerId: string
  sessionId: string
}

export interface PrivateRoomBattleStartInfo {
  battleMode: 'p2p' | 'server'
  battleRoomId?: string
  battleHost: PrivateRoomBattleHostInfo
}

export interface PrivateRoomPeerSignalPayload {
  transport: 'webrtc' | 'webtransport' | 'relay'
  kind: 'offer' | 'answer' | 'ice-candidate' | 'ready' | 'custom'
  payload: unknown
}

/** Optional waiting-room capability. Release hints are checked against the recipient's workshop. */
export interface RoomEnvironmentShare {
  relay?: boolean
  direct?: boolean
  installationVersion?: string
  workshopLock?: string
  workshop?: { name: string; version: string; resolved: string }[]
}

export interface RoomEnvironmentTransfer {
  roomId: string
  generation: number
  transferId: string
}

export interface RoomEnvironmentSignalEvent extends RoomEnvironmentTransfer {
  from: PrivateRoomBattleHostInfo
  description: { type: 'offer' | 'answer'; sdp: string }
}

export const ROOM_ENVIRONMENT_RELAY_MAX_BYTES = 8 * 1024 * 1024
export const ROOM_ENVIRONMENT_RELAY_CHUNK_BYTES = 24 * 1024
export type RoomEnvironmentRelayFrame =
  | { kind: 'request' | 'cancel' | 'too-large' | 'unavailable' }
  | { kind: 'size'; bytes: number }
  | { kind: 'chunk'; offset: number; bytes: Uint8Array | ArrayBuffer }

export interface RoomEnvironmentRelayEvent extends RoomEnvironmentTransfer {
  from: PrivateRoomBattleHostInfo
  frame: RoomEnvironmentRelayFrame
}

export interface SendPrivateRoomPeerSignalRequest {
  environmentTransfer?: RoomEnvironmentTransfer
  /** Captured battle instance; late signals must not enter a subsequent round in the same room. */
  battleRoomId?: string
  targetPlayerId: string
  targetSessionId?: string
  signal: PrivateRoomPeerSignalPayload
}

export interface PrivateRoomPeerSignalEvent {
  battleRoomId?: string
  roomCode: string
  from: PrivateRoomBattleHostInfo
  to: PrivateRoomBattleHostInfo
  signal: PrivateRoomPeerSignalPayload
  timestamp: number
}

export interface TransferPrivateRoomHostRequest {
  targetPlayerId: string
}

export interface KickPlayerFromPrivateRoomRequest {
  targetPlayerId: string
}

export interface PrivateRoomPlayer {
  playerId: string
  playerName: string
  sessionId: string
  connectionStatus?: 'online' | 'offline'
  team?: PetSchemaType[]
  isReady: boolean
  joinedAt: number
}

export interface PrivateRoomSpectator {
  playerId: string
  playerName: string
  sessionId: string
  joinedAt: number
}

export interface GetPrivateRoomInfoRequest {
  roomCode: string
  /** A poll may omit the immutable environment only when this room and revision match. */
  knownEnvironment?: { roomId: string; environmentId: string; resourceRevision: string }
}

export interface PrivateRoomInfo {
  /** Automatically paired room, closed after the result instead of returning to a friend lobby. */
  matchmaking?: boolean
  environment?: ServerEnvironmentDescriptor
  environmentShare?: RoomEnvironmentShare
  personalEnvironment?: PersonalEnvironmentReference
  challengeGeneration?: number
  id: string
  config: {
    roomCode: string
    hostPlayerId: string
    ruleSetId: string
    maxPlayers: number
    isPrivate: boolean
    password?: string
    battleMode: 'p2p' | 'server'
    p2pTransport?: 'auto' | 'webrtc' | 'relay'
    timerConfig?: Partial<TimerConfig>
    allowFaintSwitch?: boolean
    showHidden?: boolean
    requiredPackLock?: PackLock
    requiredAssetLock?: AssetLock
  }
  players: PrivateRoomPlayer[]
  spectators: PrivateRoomSpectator[]
  status: 'waiting' | 'ready' | 'started' | 'finished' | 'ended'
  createdAt: number
  lastActivity: number
  battleRoomId?: string
  battleHost?: PrivateRoomBattleHostInfo
  lastBattleResult?: {
    winner: string | null
    reason: string
    endedAt: number
    battleRoomId: string
  }
}

export type PrivateRoomEvent =
  | { type: 'playerJoined'; data: PrivateRoomPlayer }
  | { type: 'playerLeft'; data: { playerId: string } }
  | { type: 'playerKicked'; data: { playerId: string; kickedBy: string } }
  | { type: 'playerReady'; data: { playerId: string; isReady: boolean } }
  | { type: 'spectatorJoined'; data: PrivateRoomSpectator }
  | { type: 'spectatorLeft'; data: { playerId: string } }
  | { type: 'playerSwitchedToSpectator'; data: { playerId: string } }
  | { type: 'spectatorSwitchedToPlayer'; data: { playerId: string } }
  | { type: 'roomUpdate'; data: PrivateRoomInfo }
  | { type: 'battleStarted'; data: PrivateRoomBattleStartInfo }
  | { type: 'peerSignal'; data: PrivateRoomPeerSignalEvent }
  | {
      type: 'battleFinished'
      data: { battleResult: { winner: string | null; reason: string; endedAt: number; battleRoomId: string } }
    }
  | { type: 'ruleSetChanged'; data: { ruleSetId: string; changedBy: string } }
  | { type: 'hostTransferred'; data: { oldHostId: string; newHostId: string; transferredBy: string } }
  | { type: 'roomClosed'; data: { reason: string } }
  | {
      type: 'roomConfigChanged'
      data: {
        oldConfig: PrivateRoomInfo['config']
        newConfig: PrivateRoomInfo['config']
        changedBy: string
      }
    }
