import { ref, watch, onUnmounted, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import { useBattleStore } from '@/stores/battle'
import { useBattleClientStore } from '@/stores/battleClient'
import type { AnimationController } from '@/composition/animationController'
import { withDeadline } from '@/composition/useBattlePreparation'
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
  // 掉线重连状态
  const opponentDisconnected = ref(false)
  const disconnectGraceTime = ref(0)
  const disconnectTimer = ref<number | null>(null)

  // 自己掉线状态
  const selfDisconnected = ref(false)
  const reconnecting = ref(false)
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

    // 监听对手掉线事件
    opponentDisconnectedHandler = (data: { disconnectedPlayerId: string; graceTimeRemaining: number }) => {
      opponentDisconnected.value = true
      disconnectGraceTime.value = Math.ceil(data.graceTimeRemaining / 1000) // 转换为秒

      // 启动倒计时
      if (disconnectTimer.value) {
        clearInterval(disconnectTimer.value)
      }

      disconnectTimer.value = window.setInterval(() => {
        disconnectGraceTime.value--
        if (disconnectGraceTime.value <= 0) {
          clearInterval(disconnectTimer.value!)
          disconnectTimer.value = null
          // 倒计时结束，等待服务器通知战斗结果
        }
      }, 1000)
    }

    // 监听对手重连事件
    opponentReconnectedHandler = () => {
      opponentDisconnected.value = false

      if (disconnectTimer.value) {
        clearInterval(disconnectTimer.value)
        disconnectTimer.value = null
      }
    }

    battleClientStore.on('opponentDisconnected', opponentDisconnectedHandler)
    battleClientStore.on('opponentReconnected', opponentReconnectedHandler)
  }

  // 清理断线事件处理器
  const cleanupDisconnectHandlers = () => {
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

    exitingBecauseServerClosed.value = true
    skipSurrenderOnUnmount.value = true
    store.isBattleEnd = true
    store.availableActions = []
    store.waitingForResponse = false

    console.warn('Battle ended on server, leaving battle page', { reason })
    await router.replace({ path: '/' })
  }

  // 监听自己的连接状态变化
  watch(
    () => battleClientStore.currentState.status,
    async (newStatus, oldStatus) => {
      if (store.battleSource !== 'online' || options.spectator.value) return

      if (newStatus === 'disconnected' && oldStatus === 'connected') {
        // 从连接状态变为断线状态
        selfDisconnected.value = true
        reconnecting.value = false
        options.disconnect()
      } else if (newStatus === 'connecting' && oldStatus === 'disconnected') {
        // 开始重连
        reconnecting.value = true
      } else if (newStatus === 'connected' && (oldStatus === 'disconnected' || oldStatus === 'connecting')) {
        // 重连成功
        selfDisconnected.value = false
        reconnecting.value = false
        // Notify animation controller of reconnect
        const animationController = options.controller()
        if (animationController) {
          const restored = await animationController.onReconnect(store)
          if (
            !restored ||
            disposed ||
            battleClientStore.currentState.status !== 'connected' ||
            !animationController?.stateMachine.canAcceptNewTask
          )
            return
          store.errorMessage = null
          options.restore()
          const client = battleClientStore._instance
          if (client?.refreshTimerSnapshotsFromServer) {
            await withDeadline(client.refreshTimerSnapshotsFromServer(), 3000).catch(() => {})
          }
        }
      }
    },
    { immediate: true },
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
    const departingBattle = store.battleInterface
    const wasOnlineBattle = store.battleSource === 'online'
    // 清理掉线计时器
    if (disconnectTimer.value) {
      clearInterval(disconnectTimer.value)
      disconnectTimer.value = null
    }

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
  return { opponentDisconnected, selfDisconnected, reconnecting, disconnectGraceTime, setupDisconnectHandlers }
}
