import { ref, watch, onUnmounted, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import type { BattleState } from '@arcadia-eternity/const'
import { useBattleStore } from '@/stores/battle'
import { attachBattleRecovery } from '@/stores/recoverBattleSnapshot'
import { useBattleClientStore } from '@/stores/battleClient'
import { usePrivateRoomStore } from '@/stores/privateRoom'
import type { AnimationController } from '@/composition/animationController'
import { withDeadline } from '@/composition/useBattlePreparation'

const retryDelays = [500, 1500]

export function useBattleConnection(options: {
  spectator: Readonly<Ref<boolean>>
  replay: Readonly<Ref<boolean>>
  controller: () => AnimationController | null
  disconnect: () => void
  restore: () => void
}) {
  const store = useBattleStore()
  const router = useRouter()
  const battleClientStore = useBattleClientStore()
  let disposed = false
  const refreshTimers = async () => {
    const client = battleClientStore._instance
    if (client?.refreshTimerSnapshotsFromServer)
      await withDeadline(client.refreshTimerSnapshotsFromServer(), 3000).catch(() => {})
  }
  const refreshVisibleTimers = () => {
    if (
      document.visibilityState === 'visible' &&
      store.battleSource === 'online' &&
      !store.isBattleEnd &&
      !options.replay.value &&
      battleClientStore.currentState.status === 'connected'
    )
      void refreshTimers()
  }
  document.addEventListener('visibilitychange', refreshVisibleTimers)
  // 掉线重连状态
  const opponentDisconnected = ref(false)
  const disconnectGraceTime = ref(0)
  let disconnectTimer: ReturnType<typeof setTimeout> | undefined
  let detachRecovery: (() => void) | undefined
  let stopRoomWatch: (() => void) | undefined

  // 自己掉线状态
  const selfDisconnected = ref(false)
  const reconnecting = ref(false)
  const synchronizationFailed = ref(false)
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let recoveryGeneration = 0
  const exitingBecauseServerClosed = ref(false)
  const skipSurrenderOnUnmount = ref(false)

  // 断线事件处理器引用，用于防止重复注册和清理
  let opponentDisconnectedHandler:
    ((data: { disconnectedPlayerId: string; graceTimeRemaining: number }) => void) | null = null
  let opponentReconnectedHandler: ((data: { reconnectedPlayerId: string }) => void) | null = null

  // 设置掉线重连事件处理
  const setupDisconnectHandlers = () => {
    if (store.battleSource !== 'online') return

    // 防止重复注册
    if (opponentDisconnectedHandler || opponentReconnectedHandler) {
      return
    }

    if (!options.spectator.value) {
      detachRecovery = attachBattleRecovery(store, synchronize)
      if (selfDisconnected.value && !reconnecting.value && battleClientStore.isConnected) void synchronize()
    }
    const rooms = usePrivateRoomStore()
    const battleRoomId = rooms.currentRoom?.battleRoomId
    const deadlines = new Map<string, number>()
    const update = () => {
      clearTimeout(disconnectTimer)
      opponentDisconnected.value = deadlines.size > 0
      const remaining = Math.max(0, Math.max(...deadlines.values()) - Date.now())
      disconnectGraceTime.value = Math.ceil(remaining / 1000)
      if (remaining > 0) disconnectTimer = setTimeout(update, remaining % 1000 || 1000)
    }
    opponentDisconnectedHandler = ({ disconnectedPlayerId, graceTimeRemaining }) => {
      deadlines.set(disconnectedPlayerId, Date.now() + graceTimeRemaining * 1000)
      update()
    }
    opponentReconnectedHandler = ({ reconnectedPlayerId }) => {
      if (deadlines.delete(reconnectedPlayerId)) update()
    }
    // Older P2P servers send only the online room snapshot when a seat returns.
    stopRoomWatch = watch(
      () => rooms.currentRoom,
      room => {
        if (!deadlines.size || !battleRoomId || room?.battleRoomId !== battleRoomId || room.status !== 'started') return
        for (const player of room.players) if (player.connectionStatus === 'online') deadlines.delete(player.playerId)
        update()
      },
    )

    battleClientStore.on('opponentDisconnected', opponentDisconnectedHandler)
    battleClientStore.on('opponentReconnected', opponentReconnectedHandler)
  }

  // 清理断线事件处理器
  const cleanupDisconnectHandlers = () => {
    stopRoomWatch?.()
    if (opponentDisconnectedHandler) {
      battleClientStore.off('opponentDisconnected', opponentDisconnectedHandler)
      opponentDisconnectedHandler = null
    }
    if (opponentReconnectedHandler) {
      battleClientStore.off('opponentReconnected', opponentReconnectedHandler)
      opponentReconnectedHandler = null
    }
  }

  const exitBattleBecauseServerClosed = async (reason: string) => {
    if (options.replay.value || exitingBecauseServerClosed.value) return
    if (router.currentRoute.value.name !== 'Battle') return

    cancelRecovery()
    exitingBecauseServerClosed.value = true
    skipSurrenderOnUnmount.value = true
    store.isBattleEnd = true
    store.availableActions = []
    store.waitingForResponse = false

    console.warn('Battle ended on server, leaving battle page', { reason })
    await router.replace({ path: '/' })
  }

  function cancelRecovery() {
    recoveryGeneration++
    clearTimeout(retryTimer)
    reconnecting.value = false
    synchronizationFailed.value = false
  }

  async function synchronize(snapshot?: BattleState, active: () => boolean = () => true) {
    const controller = options.controller()
    const system = store.battleInterface
    if (!controller || !system || disposed || store.isBattleEnd || !active() || !battleClientStore.isConnected) return
    if (snapshot) {
      const sequence = snapshot.sequenceId ?? -1
      if (sequence < Math.max(store.lastProcessedSequenceId, controller.pendingSnapshotSequence)) return
      // A late room response must not reopen a prompt the player just submitted.
      if (!selfDisconnected.value && sequence === store.lastProcessedSequenceId && snapshot.status !== 'Ended') return
    }
    cancelRecovery()
    const generation = recoveryGeneration
    const session = store._initializationGeneration
    const current = () =>
      !disposed &&
      generation === recoveryGeneration &&
      session === store._initializationGeneration &&
      system === store.battleInterface &&
      store.battleSource === 'online' &&
      battleClientStore.isConnected &&
      !exitingBecauseServerClosed.value &&
      active()
    selfDisconnected.value = true
    reconnecting.value = true
    const attempt = async (index: number) => {
      if (!current()) return
      const restored = await controller.onReconnect(store, index === 0 ? snapshot : undefined, current)
      if (!current()) return
      if (!restored && !store.isBattleEnd) {
        if (index < retryDelays.length) {
          retryTimer = setTimeout(() => void attempt(index + 1), retryDelays[index])
        } else {
          reconnecting.value = false
          synchronizationFailed.value = true
        }
        return
      }
      // Queued work can start as soon as onReconnect returns the controller to IDLE.
      selfDisconnected.value = false
      reconnecting.value = false
      if (store.isBattleEnd) return
      store.errorMessage = null
      options.restore()
      await refreshTimers()
    }
    await attempt(0)
  }

  function retrySynchronization() {
    if (synchronizationFailed.value) void synchronize()
  }

  watch(
    () => battleClientStore.currentState.status,
    status => {
      if (store.battleSource !== 'online' || options.spectator.value || store.isBattleEnd) return
      if (status !== 'connected') {
        cancelRecovery()
        selfDisconnected.value = true
        reconnecting.value = status === 'connecting'
        options.disconnect()
      } else if (selfDisconnected.value) {
        reconnecting.value = false
        void synchronize()
      }
    },
    { immediate: true, flush: 'sync' },
  )

  watch(
    () => battleClientStore.currentState.battle,
    async newBattleState => {
      if (store.battleSource !== 'online' || options.spectator.value) return

      if (newBattleState === 'ended') {
        await exitBattleBecauseServerClosed('state-ended')
      }
    },
  )

  onUnmounted(async () => {
    disposed = true
    document.removeEventListener('visibilitychange', refreshVisibleTimers)
    const departingBattle = store.battleInterface
    const wasOnlineBattle = store.battleSource === 'online'
    cancelRecovery()
    detachRecovery?.()
    clearTimeout(disconnectTimer)

    // 清理断线事件处理器
    cleanupDisconnectHandlers()

    // 如果是观战模式，主动通知后端离开观战
    if (wasOnlineBattle && options.spectator.value) {
      try {
        await battleClientStore.leaveSpectateBattle()
      } catch (err) {
        console.warn('⚠️ Failed to leave spectate battle:', err)
      }
    }

    // 清理战斗状态 - 观战者不发送surrender
    if (store.battleInterface === departingBattle) {
      if (options.spectator.value || skipSurrenderOnUnmount.value) {
        await store.resetBattleWithoutSurrender()
      } else {
        await store.resetBattle()
      }
      if (wasOnlineBattle && !store.battleInterface) battleClientStore.resetState()
    }
  })
  return {
    opponentDisconnected,
    selfDisconnected,
    reconnecting,
    disconnectGraceTime,
    setupDisconnectHandlers,
    synchronizationFailed,
    retrySynchronization,
  }
}
