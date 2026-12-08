import { defineStore } from 'pinia'
import { ref } from 'vue'

import type { ServerState } from '@arcadia-eternity/protocol'
import { useBattleClientStore } from '@/stores/battleClient'

export const useServerStateStore = defineStore('serverState', () => {
  const serverState = ref<ServerState>({
    onlinePlayers: 0,
    matchmakingQueue: 0,
    rooms: 0,
    playersInRooms: 0,
  })

  const battleClientStore = useBattleClientStore()

  battleClientStore.on('updateState', (state: ServerState) => {
    serverState.value = state
  })

  const updateServerState = (state: ServerState) => {
    serverState.value = state
  }

  const refreshServerState = async () => {
    if (!battleClientStore.isConnected) return
    const requestedServer = battleClientStore.serverUrl
    try {
      const current = await battleClientStore.getServerState()
      if (requestedServer === battleClientStore.serverUrl) serverState.value = current
    } catch {
      // Keep the last known server state during transient request failures.
    }
  }

  return {
    serverState,
    updateServerState,
    refreshServerState,
  }
})
