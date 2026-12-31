<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import ClientUpdateButton from './ClientUpdateButton.vue'
import { computed } from 'vue'
import { canSelectBackend } from '@/bootstrap/deployment'
import { isOfficialServer } from '@/services/connectionPresentation'
import { useAuthStore } from '@/stores/auth'
import { useBattleClientStore } from '@/stores/battleClient'
import { useLocalServerStore } from '@/stores/localServer'
import { usePrivateRoomStore } from '@/stores/privateRoom'

const props = defineProps<{ page: 'lobby' | 'servers' }>()
const client = useBattleClientStore()
const auth = useAuthStore()
const local = useLocalServerStore()
const rooms = usePrivateRoomStore()
const name = computed(() => {
  const host = local.snapshot.host
  if (host.status === 'running' && host.url === client.serverUrl) return '本机服务器'
  if (isOfficialServer(client.serverUrl)) return '官方服务器'
  if (props.page === 'servers' && !canSelectBackend()) return '当前网页的服务器'
  return client.isConnected ? '当前服务器' : '目标服务器'
})
const identity = computed(() => {
  if (auth.isAccount) return '已登录'
  if (auth.serverInfo?.accountProviders?.length) return '游客 · 登录此服'
  return '游客'
})
const busy = computed(() => client.isConnecting || client.isServerWaking || client.currentState.status === 'connecting')
const status = computed(() => {
  if (rooms.isSwitchingServer) return '切换中'
  if (client.isConnected) return '已连接'
  if (!client.initComplete) return '初始化中'
  if (client.isServerWaking) return '正在唤醒'
  if (busy.value) return '连接中'
  return client.connectionError ? '连接失败' : '未连接'
})
</script>

<template>
  <div class="server-connection text-left" data-testid="server-connection">
    <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
      <div class="min-w-0 grow">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 class="text-base font-semibold text-slate-900">{{ name }}</h2>
          <span
            class="inline-flex items-center gap-1.5 text-sm"
            :class="client.isConnected && !rooms.isSwitchingServer ? 'text-emerald-700' : 'text-slate-600'"
            aria-live="polite"
          >
            <span class="h-2 w-2 rounded-full bg-current" aria-hidden="true" />{{ status }}
          </span>
          <RouterLink
            v-if="auth.session && !rooms.isSwitchingServer"
            to="/account"
            class="min-w-0 break-all text-sm text-blue-700 hover:underline"
          >
            {{ identity }}<template v-if="auth.isAccount"> · {{ auth.session.profile.name }}</template>
          </RouterLink>
        </div>
        <div class="mt-1 select-text break-all text-sm text-slate-600" data-testid="current-server-address">
          {{ client.serverUrl }}
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
        <slot>
          <SeerButton
            v-if="!client.isConnected"
            type="primary"
            :loading="busy"
            :disabled="!client.initComplete || rooms.isSwitchingServer"
            @click="client.connect().catch(() => undefined)"
          >
            {{ client.connectionError ? '重试连接' : '连接服务器' }}
          </SeerButton>
          <RouterLink
            to="/servers"
            class="inline-flex min-h-10 items-center text-sm font-medium text-blue-700 hover:underline"
          >
            {{ canSelectBackend() ? '切换服务器' : '服务器详情' }}
          </RouterLink>
        </slot>
      </div>
    </div>
    <div
      v-if="client.connectionError && !client.isConnected && !rooms.isSwitchingServer"
      role="alert"
      class="mt-2 flex flex-wrap items-center gap-2 break-words text-sm text-red-700"
    >
      {{ client.connectionError }}
      <ClientUpdateButton v-if="client.clientUpdateRequired" :tool="page === 'servers'" />
    </div>
  </div>
</template>
