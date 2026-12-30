import type { LocalBattleSystem } from '@arcadia-eternity/battle/host'
import type { TimestampedBattleMessage } from '@/symbol/battlelog'
import { defineStore } from 'pinia'
import { Subject, Subscription } from 'rxjs'
import {
  selectionWindow,
  BattleHistory,
  type BattleHistoryView,
  BattlePhase,
  type BattleState,
  type BattleMessage,
  BattleMessageType,
  type PlayerBattleMessage,
  notifyBattleMessage,
  publicBattleMessage,
  type playerId,
  type PlayerSelection,
  type TeamSelectionConfig,
  type TeamInfo,
} from '@arcadia-eternity/const'
import type { IBattleSystem } from '@arcadia-eternity/interface'
import { applyBattleStateDelta } from '@/utils/battleStateDelta'
import { markRaw, toRaw, watch } from 'vue'
import { useCloned } from '@vueuse/core'
import { traceError, traceEvent } from '@/services/diagnostics'
import { withDeadline } from '@/composition/useBattlePreparation'
import { BattleViewDelivery } from './battleViewDelivery'
import { ReplayBattleInterface } from './replayBattleInterface'

export type { TimestampedBattleMessage } from '@/symbol/battlelog'

type BattleEventWithView = (
  callback: (message: BattleMessage) => void,
  options?: { viewerId?: playerId; showHidden?: boolean; showAll?: boolean },
) => () => void

function isP2PPeerBattleSystem(battleInterface: IBattleSystem | null): battleInterface is IBattleSystem & {
  battleRuntimeType: 'p2p-peer'
  requestViewSync(lastAppliedSequenceId?: number): Promise<void>
} {
  return !!battleInterface && 'battleRuntimeType' in battleInterface && battleInterface.battleRuntimeType === 'p2p-peer'
}

function isBattleUnavailableError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  const upper = message.toUpperCase()
  return (
    upper.includes('NOT_IN_BATTLE') ||
    upper.includes('BATTLE_NOT_FOUND') ||
    upper.includes('BATTLE_ALREADY_ENDED') ||
    upper.includes('BATTLE IS NOT ACTIVE')
  )
}

export const useBattleStore = defineStore('battle', {
  state: () => ({
    battleSource: null as 'local' | 'online' | 'replay' | null,
    battleInterface: null as IBattleSystem | null,
    battleState: null as BattleState | null,
    _messageHistory: null as BattleHistory | null,
    log: [] as TimestampedBattleMessage[],
    availableActions: [] as PlayerSelection[],
    errorMessage: null as string | null,
    isBattleEnd: false,
    battleEndReceived: false,
    victor: '' as string | null,
    playerId: '',
    // RxJS相关状态
    _messageSubject: new Subject<BattleMessage>(),
    _delivery: null as BattleViewDelivery | null,
    _snapshotApplied: markRaw(new Subject<void>()),
    animateQueue: new Subject<() => Promise<void>>(),
    // 用于跟踪已处理的消息序号
    lastProcessedSequenceId: -1,
    // 战斗事件监听器清理函数，用于防止重复注册
    _battleSubscriptions: markRaw(new Subscription()),
    _initializationGeneration: 0,
    // 回放模式相关状态
    replayMessages: [] as BattleMessage[],
    _replayPrefixLength: 0,
    replaySnapshots: [] as Array<{
      type: 'turnStart' | 'battleEnd'
      turnNumber: number
      messageIndex: number // 快照对应的消息索引
      state: BattleState // 快照状态
      label: string // 显示标签
    }>,
    currentSnapshotIndex: 0,
    totalSnapshots: 0,
    waitingForResponse: false,
    // 团队选择相关状态
    teamSelectionActive: false,
    teamSelectionOpponent: null as TeamInfo | null,
    teamSelectionConfig: null as TeamSelectionConfig | null,
    teamSelectionTimeRemaining: 0,
  }),

  actions: {
    on<Type extends BattleMessageType>(type: Type, listener: (message: PlayerBattleMessage<Type>) => void) {
      const system = this.battleInterface
      if (!system) throw new Error('Battle has not started')
      let lastSequence = -1
      const stop = (system.BattleEvent as BattleEventWithView)(
        message => {
          if (message.type !== type) return
          if (this.battleSource !== 'replay' && message.sequenceId !== undefined) {
            if (message.sequenceId <= lastSequence) return
            lastSequence = message.sequenceId
          }
          const delivery = structuredClone(publicBattleMessage(toRaw(message)))
          notifyBattleMessage(listener, delivery as PlayerBattleMessage<Type>)
        },
        { viewerId: this.playerId as playerId, showHidden: false },
      )
      const subscription = new Subscription(stop)
      this._battleSubscriptions.add(subscription)
      return () => subscription.unsubscribe()
    },

    async initBattle(
      battleInterface: IBattleSystem,
      playerId: string,
      source: 'local' | 'online',
      isActive: () => boolean = () => true,
    ) {
      return this._openBattle(battleInterface, playerId, source, isActive)
    },

    async initBattleWithState(
      system: IBattleSystem,
      playerId: string,
      state: BattleState,
      isActive: () => boolean = () => true,
    ) {
      return this._openBattle(system, playerId, 'online', isActive, state)
    },

    async _openBattle(
      system: IBattleSystem,
      player: string,
      source: 'local' | 'online',
      isActive: () => boolean,
      recovered?: BattleState,
    ) {
      const generation = ++this._initializationGeneration
      const current = () => generation === this._initializationGeneration && isActive()
      if (!current()) return
      this._battleSubscriptions.unsubscribe()
      const subscriptions = markRaw(new Subscription())
      this._battleSubscriptions = subscriptions
      this._delivery?.close()
      this._messageSubject = markRaw(new Subject<BattleMessage>())
      this._messageHistory = null
      this.battleSource = source
      this.battleInterface = markRaw(system)
      this.playerId = player
      this.battleState = null
      this.lastProcessedSequenceId = -1
      this.waitingForResponse = false
      this.availableActions = []
      this.isBattleEnd = false
      this.battleEndReceived = false
      this.victor = null
      this.errorMessage = null
      this.log.splice(0)

      const refreshActions = async () => {
        const view = this.battleState
        const sequence = this.lastProcessedSequenceId
        const stillCurrent = () => current() && this.battleState === view && this.lastProcessedSequenceId === sequence
        const actions = this.isBattleEnd ? [] : await this.fetchAvailableSelection(stillCurrent)
        if (stillCurrent()) this.availableActions = actions
      }
      const refresh = async () => {
        if (!current()) {
          delivery.close()
          return
        }
        if (isP2PPeerBattleSystem(system)) {
          await system.requestViewSync(this.getResumableSequenceId())
          return
        }
        const state = await withDeadline(
          system.getState(player as playerId, false),
          10_000,
          'Battle snapshot request timed out',
        )
        if (!current() || !this.installBattleSnapshot(state)) return
        await refreshActions()
      }
      const delivery = markRaw(new BattleViewDelivery(refresh))
      this._delivery = delivery
      const unsubscribe = (system.BattleEvent as BattleEventWithView)(
        message => {
          if (!current()) return
          this._messageHistory?.accept(toRaw(message))
          // A terminal snapshot has no winner field; preserve the result even if it covers this delta.
          if (message.type === BattleMessageType.BattleEnd) {
            this.battleEndReceived = true
            this.victor = message.data.winner
          }
          delivery.receive(message)
        },
        { viewerId: player as playerId, showHidden: false },
      )
      subscriptions.add(unsubscribe)
      let opened = false
      try {
        // A reconnect payload may have waited for room preparation before we could subscribe.
        // Read the live view with the listener installed so its suffix cannot fall in that window.
        const state = recovered?.status === 'Ended' ? recovered : await system.getState(player as playerId, false)
        if (!current()) return
        this.installBattleSnapshot(
          recovered && (recovered.sequenceId ?? -1) > (state.sequenceId ?? -1) ? recovered : state,
        )
        await refreshActions()
        opened = current()
      } finally {
        if (!opened) {
          subscriptions.unsubscribe()
          delivery.close()
          // A failed first read must not leave an empty interface for reconnect to reuse.
          if (source === 'online' && generation === this._initializationGeneration && !this.battleState)
            await this._cleanupBattleResources()
        }
      }
    },

    getResumableSequenceId(): number | undefined {
      return this.battleState?.sequenceId !== undefined && !this._delivery?.awaitingRepair
        ? this.lastProcessedSequenceId
        : undefined
    },

    installBattleSnapshot(state: BattleState) {
      const sequence = state.sequenceId ?? -1
      if (sequence < this.lastProcessedSequenceId) return false
      this.battleState = state
      this.lastProcessedSequenceId = sequence
      if (sequence >= 0) this._messageHistory?.reconnect(state.currentTurn, sequence)
      this.isBattleEnd = state.status === 'Ended'
      if (this.teamSelectionActive && state.currentPhase !== BattlePhase.TeamSelectionPhase) this.endTeamSelection()
      this._snapshotApplied.next()
      this._delivery?.snapshot(sequence, message => this.log.push(message))
      return true
    },

    attachBattlePage() {
      return this._delivery?.attach(this.lastProcessedSequenceId, message => {
        this.waitingForResponse = false
        this.handleBattleMessage(message)
      })
    },

    replaceP2PPeerState(
      state: BattleState,
      actions: PlayerSelection[],
      selectionsOnly = false,
      winner?: playerId | null,
    ) {
      if (!isP2PPeerBattleSystem(this.battleInterface)) return
      if (!selectionsOnly && !this.installBattleSnapshot(state)) return
      if (!selectionsOnly && state.status === 'Ended' && winner !== undefined) this.victor = winner
      this.availableActions = actions
      this.waitingForResponse = false
      this.errorMessage = null
    },

    async ready() {
      await this.battleInterface?.ready()
    },

    async sendplayerSelection(selection: PlayerSelection) {
      const generation = this._initializationGeneration
      const system = this.battleInterface
      const isCurrent = () => generation === this._initializationGeneration && this.battleInterface === system
      const surrenderWhileWaiting = selection.type === 'surrender' && this.waitingForResponse
      const input = toRaw(selection) as PlayerSelection
      const expectedWindow = selectionWindow(input) ?? selectionWindow(toRaw(this.availableActions[0]))
      const command = {
        action: input.type,
        turnAtSubmit: this.battleState?.currentTurn,
        sequence: this.lastProcessedSequenceId,
      }
      traceEvent('submit', command)
      const availableActionsCache = useCloned(this.availableActions)
      this.availableActions = []
      this.waitingForResponse = true
      try {
        if (expectedWindow === undefined) await system?.submitAction(input)
        else await system?.submitAction(input, expectedWindow)
        if (system && isCurrent()) traceEvent('submitted', command)
        // The first doubles input leaves the same decision window open without a new TurnAction.
        if (
          isCurrent() &&
          !isP2PPeerBattleSystem(system) &&
          'actor' in input &&
          input.actor &&
          this.currentPlayer?.activePets
        ) {
          const stillWaiting = () =>
            isCurrent() &&
            this.waitingForResponse &&
            this.lastProcessedSequenceId === command.sequence &&
            !this.battleEndReceived
          if (!stillWaiting()) return
          const next = await this.fetchAvailableSelection(stillWaiting)
          if (stillWaiting() && next.length && selectionWindow(next[0]) === expectedWindow) {
            this.availableActions = next
            this.waitingForResponse = false
          }
        }
      } catch (error) {
        if (!isCurrent()) return
        traceEvent('rejected', command)
        traceError('battle-submit', error)
        if (isBattleUnavailableError(error)) {
          this.waitingForResponse = false
          this.availableActions = []
          this.isBattleEnd = true
          this.errorMessage = '战斗已结束'
          return
        }
        this.errorMessage = (error as Error).message
        if (surrenderWhileWaiting) return
        try {
          const actions = await this.fetchAvailableSelection(isCurrent)
          if (!isCurrent()) return
          this.availableActions = actions
          this.waitingForResponse = false
        } catch (fetchError) {
          if (!isCurrent()) return
          traceError('battle-actions', fetchError)
          this.errorMessage = (fetchError as Error).message
          this.availableActions = availableActionsCache.cloned.value
          this.waitingForResponse = false
        }
      }
    },

    // 团队选择相关方法
    startTeamSelection(config: TeamSelectionConfig, timeLimit?: number) {
      this.teamSelectionActive = true
      this.teamSelectionConfig = markRaw(config) // 使用 markRaw 避免响应式代理问题
      this.teamSelectionTimeRemaining = timeLimit || 0
    },

    endTeamSelection() {
      this.teamSelectionActive = false
      this.teamSelectionOpponent = null
      this.teamSelectionConfig = null
      this.teamSelectionTimeRemaining = 0
    },

    updateTeamSelectionTimer(timeRemaining: number) {
      this.teamSelectionTimeRemaining = timeRemaining
    },

    async applyStateDelta(msg: BattleMessage & { receivedAt?: number }, isCurrent: () => boolean = () => true) {
      if (!isCurrent()) return
      // 检查消息序号，避免重复处理（除非明确跳过检查）
      if (msg.sequenceId !== undefined && msg.sequenceId <= this.lastProcessedSequenceId) {
        console.debug(`Skipping already processed message with sequenceId: ${msg.sequenceId}`)
        return
      }

      if (this._delivery && msg.sequenceId !== undefined) {
        if (this._delivery.awaitingRepair) return
        if (msg.sequenceId !== this.lastProcessedSequenceId + 1) {
          this._delivery.repair(msg.sequenceId)
          return
        }
      }
      if (!this.battleState) this.battleState = {} as BattleState

      console.debug(`Applying state delta for ${msg.type} (${msg.sequenceId})`)

      try {
        applyBattleStateDelta(this.battleState, msg.stateDelta)

        // 调试：检查 modifier 信息
        if (import.meta.env.DEV && this.battleState.players) {
          this.battleState.players.forEach(player => {
            if (player.modifierState?.hasModifiers) {
              console.debug(`Player ${player.name} has modifiers:`, player.modifierState)
            }

            player.team?.forEach(pet => {
              if (pet.modifierState?.hasModifiers) {
                console.debug(`Pet ${pet.name} has modifiers:`, pet.modifierState)
              }
            })
          })
        }

        // 在回放模式下，同步更新ReplayBattleInterface的状态
        if (
          this.isReplayMode &&
          this.battleInterface &&
          this.battleInterface instanceof ReplayBattleInterface &&
          this.battleState
        ) {
          this.battleInterface.updateState(this.battleState)
        }
      } catch (error) {
        if (this._delivery && msg.sequenceId !== undefined) {
          this._delivery.repair(msg.sequenceId)
          return
        }
        if (isP2PPeerBattleSystem(this.battleInterface)) {
          console.debug(`Skipping incompatible p2p peer state delta for ${msg.type} (${msg.sequenceId})`, error)
        } else {
          console.warn(`Failed to apply state delta for ${msg.type} (${msg.sequenceId}):`, error)
          console.warn('StateDelta:', msg.stateDelta)
          console.warn('Current battleState:', this.battleState)
        }
        // 跳过这个有问题的消息，继续处理
      }
      // 添加时间戳并推入日志（回放模式和正常模式都需要）
      const timestampedMsg: TimestampedBattleMessage = {
        ...msg,
        receivedAt: msg.receivedAt ?? Date.now(),
      }
      this.log.push(timestampedMsg)
      switch (msg.type) {
        case BattleMessageType.BattleStart:
        case BattleMessageType.BattleEnd:
        case BattleMessageType.TurnStart:
        case BattleMessageType.TurnEnd:
        case BattleMessageType.PetSwitch:
        case BattleMessageType.PetDefeated:
          traceEvent(msg.type, { turn: this.battleState?.currentTurn, sequence: msg.sequenceId })
          break
        case BattleMessageType.SkillUse:
        case BattleMessageType.SkillUseFail:
        case BattleMessageType.SkillMiss: {
          const actor = msg.data?.user
          traceEvent(msg.type, {
            turn: this.battleState?.currentTurn,
            sequence: msg.sequenceId,
            side:
              actor && actor === this.currentPlayer?.activePet
                ? 'left'
                : actor && actor === this.opponent?.activePet
                  ? 'right'
                  : undefined,
            reason: msg.type !== BattleMessageType.SkillUse ? msg.data?.reason : undefined,
          })
          break
        }
      }

      // 调试日志
      if (this.isReplayMode) {
        console.debug(`[Replay] Applied message ${msg.type} (${msg.sequenceId}), log length: ${this.log.length}`)

        // 检查状态更新后的数据
        if (msg.type === BattleMessageType.SkillUse && this.battleState?.players) {
          const playersWithPets = this.battleState.players.filter(p => p.team && p.team.length > 0)
          console.debug('[Replay] After SkillUse, players with pets:', playersWithPets.length)
          if (playersWithPets.length > 0) {
            const firstPetWithSkills = playersWithPets[0].team?.find(pet => pet.skills && pet.skills.length > 0)
            if (firstPetWithSkills) {
              console.debug('[Replay] Sample pet with skills:', {
                petId: firstPetWithSkills.id,
                petName: firstPetWithSkills.name,
                skillCount: firstPetWithSkills.skills?.length || 0,
                firstSkill: firstPetWithSkills.skills?.[0]
                  ? {
                      id: firstPetWithSkills.skills[0].id,
                      baseId: firstPetWithSkills.skills[0].baseId,
                    }
                  : null,
              })
            }
          }
        }
      }

      // 更新已处理的序号
      if (msg.sequenceId !== undefined) {
        this._delivery?.applied(msg.sequenceId)
        this.lastProcessedSequenceId = Math.max(this.lastProcessedSequenceId, msg.sequenceId)
      }

      // 在回放模式下跳过交互逻辑
      if (!this.isReplayMode) {
        const view = this.battleState
        const stillCurrent = () =>
          isCurrent() &&
          this.battleState === view &&
          (msg.sequenceId === undefined || this.lastProcessedSequenceId === msg.sequenceId)
        switch (msg.type) {
          case BattleMessageType.TurnAction:
            if (msg.data.player.includes(this.playerId as playerId)) {
              const actions = await this.fetchAvailableSelection(stillCurrent)
              if (!stillCurrent()) return
              this.availableActions = actions
            }
            break

          case BattleMessageType.ForcedSwitch:
            if (msg.data.player.includes(this.playerId as playerId)) {
              const actions = await this.fetchAvailableSelection(stillCurrent)
              if (!stillCurrent()) return
              this.availableActions = actions
            }
            break
          case BattleMessageType.FaintSwitch:
            if (msg.data.player === (this.playerId as playerId)) {
              const actions = await this.fetchAvailableSelection(stillCurrent)
              if (!stillCurrent()) return
              this.availableActions = actions
            }
            break
          case BattleMessageType.PetSwitch:
          case BattleMessageType.TurnStart:
            this.availableActions = []
            break
          default:
            break
        }
      }

      // 战斗结束处理（回放和正常模式都需要）
      if (msg.type === BattleMessageType.BattleEnd) {
        if (this.teamSelectionActive) this.endTeamSelection()
        this.isBattleEnd = true
        this.victor = msg.data.winner
      }
    },

    isApplied(msg: BattleMessage): boolean {
      return msg.sequenceId !== undefined && this.lastProcessedSequenceId >= msg.sequenceId
    },

    async handleBattleMessage(msg: BattleMessage) {
      // 处理团队选择相关消息
      if (msg.type === BattleMessageType.TeamSelectionStart) {
        this.teamSelectionOpponent =
          this.battleState?.players[0]?.id === this.playerId ? msg.data.playerBTeam : msg.data.playerATeam
        this.startTeamSelection(msg.data.config, msg.data.config.timeLimit)
      } else if (msg.type === BattleMessageType.TeamSelectionComplete) {
        this.endTeamSelection()
      }

      this._messageSubject.next(msg)
    },

    async resetBattle() {
      if (!this.isBattleEnd && !this.battleEndReceived && !this.isReplayMode) {
        this.sendplayerSelection({
          player: this.playerId as playerId,
          type: 'surrender',
        })
      }

      await this._cleanupBattleResources()
    },

    // 观战者专用的重置方法，不发送surrender
    async resetBattleWithoutSurrender() {
      await this._cleanupBattleResources()
    },

    // 私有方法：清理战斗资源
    async _cleanupBattleResources() {
      const generation = ++this._initializationGeneration
      this._delivery?.close()
      this._delivery = null
      // 清理战斗事件监听器
      this._battleSubscriptions.unsubscribe()

      // Clean up battle interface resources
      if (this.battleInterface) {
        try {
          await this.battleInterface.cleanup()
        } catch (error) {
          console.warn('Error during battle interface cleanup:', error)
        }
      }

      if (generation !== this._initializationGeneration) return

      // 清理普通战斗状态
      this._messageHistory?.reset()
      this._messageHistory = null
      this.battleSource = null
      this.battleInterface = null
      this.playerId = ''
      this.isBattleEnd = false
      this.battleEndReceived = false
      this.victor = null
      this.errorMessage = null
      this.battleState = null
      // 使用响应式方式清空log数组
      this.log.splice(0, this.log.length)
      this.availableActions = []
      this.waitingForResponse = false
      this.lastProcessedSequenceId = -1

      // 清理团队选择状态
      this.teamSelectionActive = false
      this.teamSelectionOpponent = null
      this.teamSelectionConfig = null
      this.teamSelectionTimeRemaining = 0

      // 清理回放模式相关状态
      this.replayMessages = []
      this.replaySnapshots = []
      this.currentSnapshotIndex = 0
      this.totalSnapshots = 0

      // 清理RxJS资源
      this._messageSubject.complete()
      this.animateQueue.complete()

      // 重新初始化RxJS Subject，以防后续使用
      this._messageSubject = new Subject<BattleMessage>()
      this.animateQueue = new Subject<() => Promise<void>>()
    },

    getPetById(petId: string) {
      for (const player of this.battleState?.players ?? []) {
        const pet = player.team?.find(member => member?.id === petId)
        if (pet) return pet
      }
    },

    getPlayerById(playerId: playerId) {
      return this.battleState?.players?.find(p => p.id === playerId)
    },

    getSkillInfo(skillId: string) {
      for (const player of this.battleState?.players ?? []) {
        for (const pet of player.team ?? []) {
          const skill = pet?.skills?.find(member => member?.id === skillId)
          if (skill) return skill
        }
      }
    },

    getMarkInfo(markId: string) {
      const state = this.battleState
      if (!state) return
      const field = state.marks?.find(mark => mark.id === markId)
      if (field) return field
      for (const player of state.players) {
        const side = player.marks?.find(mark => mark.id === markId)
        if (side) return side
        for (const pet of player.team ?? []) {
          const found = pet.marks.find(mark => mark.id === markId)
          if (found) return found
        }
      }
    },

    async fetchAvailableSelection(isCurrent: () => boolean = () => true, options?: { throwOnError?: boolean }) {
      if (!this.battleInterface) {
        console.warn('[battle] fetchAvailableSelection: battleInterface is null')
        return [] as PlayerSelection[]
      }

      const players = this.battleState?.players
      if (players?.length && !players.some(player => player.id === this.playerId)) return []

      try {
        const res = await this.battleInterface.getAvailableSelection(this.playerId as playerId)
        return (Array.isArray(res) ? res : []) as PlayerSelection[]
      } catch (error) {
        if (!isCurrent()) return [] as PlayerSelection[]
        if (options?.throwOnError) throw error
        if (isBattleUnavailableError(error)) {
          this.waitingForResponse = false
          this.availableActions = []
          this.isBattleEnd = true
          this.errorMessage = '战斗已结束'
          return []
        }
        console.warn('[battle] fetchAvailableSelection failed:', error)
        return [] as PlayerSelection[]
      }
    },

    // 回放模式相关方法
    initReplayMode(messages: BattleMessage[], _finalState: BattleState, viewerId?: string) {
      this._initializationGeneration++
      this._battleSubscriptions.unsubscribe()
      this._battleSubscriptions = markRaw(new Subscription())
      this._messageHistory = null
      this._replayPrefixLength = 0
      this._delivery?.close()
      this._delivery = null
      this.battleSource = 'replay'
      this.replayMessages = messages.map(message => toRaw(message))
      this.isBattleEnd = false
      this.victor = null
      this.errorMessage = null
      // 使用响应式方式清空log数组
      this.log.splice(0, this.log.length)
      this.availableActions = []
      this.lastProcessedSequenceId = -1
      this.playerId = viewerId || ''

      // 初始化消息订阅系统（重要！）
      this._messageSubject = new Subject<BattleMessage>()
      this.animateQueue = new Subject<() => Promise<void>>()
      console.log('Initialized message subject for replay mode')

      // 创建回放专用的battleInterface，复用观战模式逻辑
      const initialState = {} as BattleState
      const replayInterface = new ReplayBattleInterface(initialState, viewerId as playerId)
      this.battleInterface = markRaw(replayInterface)

      // 注册回放模式的事件监听器
      const unsubscribe = (this.battleInterface.BattleEvent as BattleEventWithView)(
        msg => {
          this._replayPrefixLength++
          this._messageHistory?.accept(toRaw(msg))
          this.handleBattleMessage(msg)
        },
        viewerId ? { viewerId: viewerId as playerId, showHidden: false } : undefined,
      )
      this._battleSubscriptions.add(unsubscribe)
      console.log('🔄 Registered replay battle event listener')

      // 设置玩家ID，优先使用提供的viewerId，否则使用第一个玩家的ID
      const battleStartMsg = messages.find(msg => msg.type === BattleMessageType.BattleStart)
      if (battleStartMsg && battleStartMsg.data) {
        // BattleStart 消息的 data 是空对象，从 battleState 中获取玩家信息
        this.playerId = viewerId || ''
      } else {
        this.playerId = viewerId || ''
      }

      // 设置初始空状态，模拟联机战斗的逻辑
      // 联机战斗中，battleState 一开始为空，然后通过消息的 stateDelta 逐步构建
      this.battleState = {} as BattleState

      // 生成快照数据（即使消息为空也要生成）
      this.generateReplaySnapshots()

      // 设置初始快照
      this.currentSnapshotIndex = 0
      if (this.replaySnapshots.length > 0) {
        console.log('Setting initial snapshot for replay mode:', this.replaySnapshots[0].label)
        this.setReplaySnapshot(0)
      } else {
        console.warn('No replay snapshots generated, replay mode will have limited functionality')
        // 即使没有快照，也要设置基本状态
        this.totalSnapshots = 0
      }
    },

    generateReplaySnapshots() {
      const snapshots: Array<{
        type: 'turnStart' | 'battleEnd'
        turnNumber: number
        messageIndex: number
        state: BattleState
        label: string
      }> = []

      // 如果没有消息，生成一个空的初始快照
      if (this.replayMessages.length === 0) {
        snapshots.push({
          type: 'turnStart',
          turnNumber: 1,
          messageIndex: -1,
          state: {} as BattleState,
          label: '空回放',
        })
        this.replaySnapshots = snapshots
        this.totalSnapshots = 0
        console.log('Generated empty replay snapshot for empty message list')
        return
      }

      // 模拟完整的战斗过程来生成快照
      const simulationState: BattleState = {} as BattleState

      console.debug('[Replay] Generating snapshots from', this.replayMessages.length, 'messages')

      // 模拟所有消息，在关键节点生成快照
      for (let i = 0; i < this.replayMessages.length; i++) {
        const msg = this.replayMessages[i]

        // 应用消息的状态变化（使用和applyStateDelta相同的逻辑）
        if (msg.stateDelta) {
          try {
            applyBattleStateDelta(simulationState, msg.stateDelta)

            // 调试：检查状态更新
            if (i < 5 || msg.type === BattleMessageType.TurnStart) {
              console.debug(
                `[Replay] Applied message ${i}: ${msg.type}, players:`,
                simulationState.players?.length || 0,
              )
              if (simulationState.players && simulationState.players.length > 0) {
                const firstPlayer = simulationState.players[0]
                console.debug('[Replay] First player after message:', {
                  id: firstPlayer.id,
                  name: firstPlayer.name,
                  teamLength: firstPlayer.team?.length || 0,
                })
              }
            }
          } catch (error) {
            console.warn(
              `Failed to apply state delta during snapshot generation for ${msg.type} (${msg.sequenceId}):`,
              error,
            )
          }
        }

        // 在TurnStart消息时生成快照
        // 注意：此时simulationState已经应用了TurnStart消息的状态变化
        if (msg.type === BattleMessageType.TurnStart) {
          // 直接使用消息中的回合数，确保与战斗系统一致
          const turnNumber = msg.data.turn || 1
          snapshots.push({
            type: 'turnStart',
            turnNumber: turnNumber,
            messageIndex: i, // TurnStart消息的索引，因为状态已经包含了这个消息的变化
            state: JSON.parse(JSON.stringify(simulationState)), // 深拷贝
            label: `回合 ${turnNumber}`,
          })
        }

        // 在BattleEnd消息后生成最终快照
        if (msg.type === BattleMessageType.BattleEnd) {
          // 使用当前战斗状态中的回合数，如果没有则使用最后一个快照的回合数
          const currentTurn =
            simulationState.currentTurn || (snapshots.length > 0 ? snapshots[snapshots.length - 1].turnNumber : 1)
          snapshots.push({
            type: 'battleEnd',
            turnNumber: currentTurn,
            messageIndex: i, // BattleEnd后的状态
            state: JSON.parse(JSON.stringify(simulationState)), // 深拷贝
            label: '战斗结束',
          })
        }
      }

      this.replaySnapshots = snapshots
      this.totalSnapshots = Math.max(0, snapshots.length - 1)
      console.log(
        `Generated ${snapshots.length} replay snapshots:`,
        snapshots.map(s => s.label),
      )
    },

    _restoreReplayHistory(messageIndex: number) {
      this._replayPrefixLength = messageIndex + 1
      this._messageHistory?.rebuild(toRaw(this.replayMessages).slice(0, this._replayPrefixLength))
    },

    setReplaySnapshot(snapshotIndex: number) {
      if (snapshotIndex < 0 || snapshotIndex >= this.replaySnapshots.length) return

      this._snapshotApplied.next()
      this.currentSnapshotIndex = snapshotIndex
      const snapshot = this.replaySnapshots[snapshotIndex]
      this._restoreReplayHistory(snapshot.messageIndex)

      // 直接使用快照的状态
      this.battleState = JSON.parse(JSON.stringify(snapshot.state)) // 深拷贝避免修改原快照

      // 更新ReplayBattleInterface的状态
      if (this.battleInterface && this.battleInterface instanceof ReplayBattleInterface && this.battleState) {
        this.battleInterface.updateState(this.battleState)
      }

      console.debug(`Replay snapshot ${snapshotIndex} set:`, {
        snapshotLabel: snapshot.label,
        battleStateExists: !!this.battleState,
        playersCount: this.battleState?.players?.length || 0,
      })

      // 设置累积日志到当前快照位置（用于静态显示）
      // 注意：这里只是为了在不播放动画时显示正确的日志状态
      // 实际的日志更新会在播放动画时通过applyStateDelta正常处理
      const currentMessageIndex = snapshot.messageIndex
      if (currentMessageIndex >= 0) {
        const cumulativeMessages = this.replayMessages.slice(0, currentMessageIndex + 1)
        const timestampedMessages: TimestampedBattleMessage[] = cumulativeMessages.map(msg => ({
          ...msg,
          receivedAt: Date.now(),
        }))
        this.log.splice(0, this.log.length, ...timestampedMessages)
      } else {
        // 如果是初始快照，清空日志
        this.log.splice(0, this.log.length)
      }

      // 检查是否是战斗结束状态
      if (snapshot.type === 'battleEnd') {
        this.isBattleEnd = true
        // 从最后的BattleEnd消息中获取胜利者信息
        const battleEndMsg = this.replayMessages.find(msg => msg.type === BattleMessageType.BattleEnd)
        this.victor = battleEndMsg?.data?.winner || null
      } else {
        this.isBattleEnd = false
        this.victor = null
      }

      // 更新 lastProcessedSequenceId
      // 快照的 messageIndex 表示快照对应的消息索引
      // 我们需要将 lastProcessedSequenceId 设置为快照之前最后一个消息的 sequenceId
      // 这样在播放快照动画时，从快照开始的消息都能被正确处理
      if (snapshot.messageIndex >= 0) {
        // 如果快照有对应的消息，将 lastProcessedSequenceId 设置为该消息的 sequenceId
        const msg = this.replayMessages[snapshot.messageIndex]
        if (msg && msg.sequenceId !== undefined) {
          this.lastProcessedSequenceId = msg.sequenceId
        } else {
          this.lastProcessedSequenceId = -1
        }
      } else {
        // 如果是初始快照（messageIndex = -1），设置为 -1
        this.lastProcessedSequenceId = -1
      }

      console.debug(
        `Set replay snapshot ${snapshotIndex}: ${snapshot.label}, messageIndex: ${snapshot.messageIndex}, lastProcessedSequenceId: ${this.lastProcessedSequenceId}`,
      )
    },

    nextReplaySnapshot() {
      if (this.currentSnapshotIndex < this.totalSnapshots) {
        this.setReplaySnapshot(this.currentSnapshotIndex + 1)
      }
    },

    previousReplaySnapshot() {
      if (this.currentSnapshotIndex > 0) {
        this.setReplaySnapshot(this.currentSnapshotIndex - 1)
      }
    },

    exitReplayMode() {
      // resetBattle现在已经包含了所有replay状态的清理
      this.resetBattle()
    },

    // 播放快照动画（通过消息订阅系统模拟battleInterface回调）
    async playSnapshotAnimations(snapshotIndex: number, signal?: AbortSignal): Promise<boolean> {
      if (signal?.aborted || !this.isReplayMode || !this.replaySnapshots[snapshotIndex]) return false
      const generation = this._initializationGeneration
      const current = () =>
        !signal?.aborted &&
        this.isReplayMode &&
        generation === this._initializationGeneration &&
        this.currentSnapshotIndex === snapshotIndex

      const snapshot = this.replaySnapshots[snapshotIndex]
      const nextSnapshot = this.replaySnapshots[snapshotIndex + 1]

      // 确定要播放的消息范围
      const startIndex = Math.max(0, snapshot.messageIndex + 1)
      const endIndex = nextSnapshot ? nextSnapshot.messageIndex : this.replayMessages.length - 1
      const messagesToPlay = this.replayMessages.slice(startIndex, endIndex + 1)

      if (messagesToPlay.length === 0) return current()
      const targetSequenceId = messagesToPlay.at(-1)?.sequenceId
      if (targetSequenceId !== undefined && !Number.isSafeInteger(targetSequenceId)) return false
      // Unnumbered replay messages still append one log entry per applied event.
      const progress = () => (targetSequenceId === undefined ? this.log.length : this.lastProcessedSequenceId)
      const target = targetSequenceId ?? endIndex + 1

      this.setReplaySnapshot(snapshotIndex)

      // 检查消息订阅是否存在
      if (!this._messageSubject || this._messageSubject.closed) {
        console.error('Message subject is not available or closed')
        return false
      }

      console.debug(`Playing ${messagesToPlay.length} messages for snapshot ${snapshotIndex}: ${snapshot.label}`)

      // 通过ReplayBattleInterface触发事件，复用观战模式的消息处理逻辑
      if (this.battleInterface && this.battleInterface instanceof ReplayBattleInterface) {
        for (const message of messagesToPlay) {
          this.battleInterface.emitEvent(message)
        }
      } else {
        // 回退到直接推送消息的方式
        for (const message of messagesToPlay) {
          this._messageSubject.next(message)
        }
      }

      if (!current()) return false
      if (progress() >= target) return true

      // Reset the deadline on progress so long turns can finish. A truncated skill
      // group or a detached consumer must not hold the playback controls forever.
      return new Promise<boolean>(resolve => {
        let timeout: ReturnType<typeof setTimeout>
        const finish = (completed: boolean) => {
          stop()
          clearTimeout(timeout)
          signal?.removeEventListener('abort', cancel)
          resolve(completed)
        }
        const cancel = () => finish(false)
        const armDeadline = () => {
          clearTimeout(timeout)
          timeout = setTimeout(cancel, 90_000)
        }
        const stop = watch(
          [progress, current],
          ([position, active]) => {
            if (!active) cancel()
            else if (position >= target) finish(true)
            else armDeadline()
          },
          { flush: 'sync' },
        )
        signal?.addEventListener('abort', cancel, { once: true })
        armDeadline()
      })
    },

    // 兼容性方法，将旧的回合接口映射到新的快照系统
    nextReplayTurn() {
      this.nextReplaySnapshot()
    },

    previousReplayTurn() {
      this.previousReplaySnapshot()
    },

    setReplayTurn(turnIndex: number) {
      this.setReplaySnapshot(turnIndex)
    },

    async playReplayTurnAnimations(turnIndex: number, signal?: AbortSignal) {
      return this.playSnapshotAnimations(turnIndex, signal)
    },

    async refreshCurrentPlayerActions() {
      const system = this.battleInterface
      const isCurrent = () => this.battleInterface === system && !this.isReplayMode && !this.isBattleEnd
      if (!system || !isCurrent()) return
      const actions = await this.fetchAvailableSelection(isCurrent)
      if (isCurrent()) this.availableActions = actions
    },
  },

  getters: {
    history(state): BattleHistoryView {
      const current = state.battleInterface?.history ?? state._messageHistory
      if (current) return current
      const history = markRaw(new BattleHistory())
      if (state.battleSource === 'replay')
        history.rebuild(toRaw(state.replayMessages).slice(0, state._replayPrefixLength))
      state._messageHistory = history
      return history
    },
    hasPendingBattleMessages: state => state._delivery?.hasPendingMessages ?? false,
    isReplayMode: state => state.battleSource === 'replay',
    isOfflineBattle: state => state.battleSource === 'local' || state.battleSource === 'replay',
    trainingSystem(state): Pick<LocalBattleSystem, 'runTrainingCommand'> | undefined {
      const system = state.battleInterface
      if (
        !this.isReplayMode &&
        system &&
        'runTrainingCommand' in system &&
        typeof system.runTrainingCommand === 'function'
      )
        return system as IBattleSystem & Pick<LocalBattleSystem, 'runTrainingCommand'>
    },
    currentPlayer: state => {
      if (!state.battleState?.players) return undefined
      const player = state.battleState.players.find(p => p.id === state.playerId)
      if (player) return player
      // Spectator mode or player not found, assign player 1
      return state.battleState.players[0]
    },
    opponent: state => {
      if (!state.battleState?.players) return undefined
      const player = state.battleState.players.find(p => p.id === state.playerId)
      if (player) {
        return state.battleState.players.find(p => p.id !== state.playerId)
      }
      // Spectator mode or player not found, assign player 2
      return state.battleState.players[1]
    },
    // 兼容性getters，将快照系统映射到旧的回合系统接口
    currentReplayTurn: state => state.currentSnapshotIndex,
    totalReplayTurns: state => state.totalSnapshots,
    // 获取当前快照的实际回合数（用于显示）
    currentReplayTurnNumber: state => {
      if (state.replaySnapshots.length === 0 || state.currentSnapshotIndex < 0) return 1
      const snapshot = state.replaySnapshots[state.currentSnapshotIndex]
      return snapshot?.turnNumber || 1
    },
    // 获取最后一个快照的回合数（用于显示总回合数）
    totalReplayTurnNumber: state => {
      if (state.replaySnapshots.length === 0) return 1
      // 找到最后一个 turnStart 类型的快照
      const lastTurnSnapshot = state.replaySnapshots
        .slice()
        .reverse()
        .find(s => s.type === 'turnStart')
      return lastTurnSnapshot?.turnNumber || 1
    },
    // 注意：teamSelectionActive, teamSelectionConfig, teamSelectionTimeRemaining
    // 已经在 state 中定义，会自动暴露，不需要在 getters 中重复定义
  },
})
