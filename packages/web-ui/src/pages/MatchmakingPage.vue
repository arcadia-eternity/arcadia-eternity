<template>
  <div class="max-w-4xl mx-auto px-4 py-6 md:px-6 md:py-8">
    <router-link
      :to="{ name: 'Lobby' }"
      class="inline-flex items-center gap-1 text-sm text-blue-600"
      aria-label="返回对战大厅"
    >
      <ArrowLeft class="h-4 w-4" aria-hidden="true" />
      对战大厅
    </router-link>
    <h1 class="text-2xl md:text-3xl font-bold text-gray-800 mt-3 mb-2">普通匹配</h1>
    <ul class="mb-6 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
      <li>每回合 30 秒</li>
      <li>总计 25 分钟</li>
      <li>不计排名</li>
    </ul>

    <ServerConnection page="matchmaking" class="rounded-xl border border-slate-200 bg-slate-50 p-4 md:p-5" />
    <div v-if="rooms.currentRoom" class="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p role="status">退出当前房间后才能匹配。</p>
      <router-link class="text-blue-700" :to="`/room/${rooms.currentRoom.config.roomCode}`">回到房间</router-link>
    </div>
    <section v-else-if="!matchmaking.unavailable" class="mt-6 space-y-5">
      <div v-if="matchmaking.waiting || selectedEnvironment" class="flex flex-wrap items-center gap-x-5 gap-y-2">
        <template v-if="!matchmaking.waiting && queueEnvironments.length > 1">
          <label for="matchmaking-environment" class="font-semibold text-slate-800">对战环境</label>
          <el-select
            id="matchmaking-environment"
            v-model="environmentId"
            size="large"
            :disabled="loading"
            data-testid="matchmaking-environment-select"
            class="min-w-0 sm:flex-1"
            @change="prepareEnvironment"
          >
            <el-option
              v-for="environment in queueEnvironments"
              :key="environment.id"
              :value="environment.id"
              :label="environmentLabel(environment)"
            />
          </el-select>
        </template>
        <template v-else>
          <span class="font-semibold text-slate-800">对战环境</span>
          <span class="min-w-0 break-words text-slate-700" data-testid="matchmaking-target-environment">{{
            displayedEnvironmentLabel
          }}</span>
        </template>
      </div>
      <template v-if="!matchmaking.waiting">
        <p v-if="loading" role="status">正在加载对战内容…</p>
        <p v-else-if="!configurationError && !queueEnvironments.length" role="status">当前服务器没有开放匹配的环境。</p>
        <p v-else-if="environmentReady && poolIssue" role="status">{{ poolIssue }}</p>
        <TeamSelector
          v-else-if="environmentReady && selectedEnvironment && !randomTeams"
          v-model="team"
          data-testid="matchmaking-team-selector"
          @update:is-valid="valid = $event"
        />
      </template>
      <div v-else class="py-5 text-center">
        <h2 class="text-xl font-semibold text-blue-800" role="status" data-testid="matchmaking-waiting">
          {{ matchmaking.statusLabel }}
        </h2>
        <p class="text-sm text-slate-600 mt-2">离开此页后仍会继续匹配，找到对手后自动进入对战。</p>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5">
        <dl v-if="trackedEnvironmentId" class="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
          <div class="flex items-baseline gap-2">
            <dt>当前环境排队</dt>
            <dd class="text-base font-semibold tabular-nums text-slate-900" data-testid="matchmaking-queue-count">
              {{ environmentQueueCount }}
            </dd>
          </div>
          <div class="flex items-baseline gap-2">
            <dt>已等待</dt>
            <dd class="text-base font-semibold tabular-nums text-slate-900" data-testid="matchmaking-elapsed">
              {{ elapsedLabel }}
            </dd>
          </div>
        </dl>
        <el-button
          v-if="matchmaking.waiting"
          size="large"
          class="w-full sm:w-auto"
          data-testid="cancel-matchmaking-button"
          :disabled="matchmaking.canceling"
          @click="matchmaking.cancel"
          >取消匹配</el-button
        >
        <div v-else class="ml-auto flex w-full sm:w-auto">
          <el-button
            v-if="configurationError || (!loading && !queueEnvironments.length)"
            size="large"
            @click="loadEnvironments"
            >重新加载</el-button
          >
          <el-button
            v-else
            class="start-matching w-full sm:w-auto"
            type="primary"
            size="large"
            :icon="Search"
            data-testid="start-matchmaking-button"
            :disabled="loading || !selectedEnvironment || !environmentReady || !teamReady"
            @click="start"
          >
            开始匹配
          </el-button>
        </div>
      </div>
    </section>
    <p v-if="configurationError || matchmaking.error" role="alert" class="text-sm text-red-700 mt-3">
      {{ configurationError || matchmaking.error }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { randomBattlePoolIssue } from '@arcadia-eternity/const'
import { createMediaPreloader } from '@/services/environmentMedia'
import { useGameSettingStore } from '@/stores/gameSetting'
import type { ServerEnvironmentContent } from '@arcadia-eternity/protocol'
import { computed, onBeforeUnmount, ref, shallowRef, watch, watchEffect } from 'vue'
import { ArrowLeft, Search } from '@element-plus/icons-vue'
import ServerConnection from '@/features/servers/ServerConnection.vue'
import type { PetSchemaType } from '@arcadia-eternity/schema'
import TeamSelector from '@/components/TeamSelector.vue'
import { usePrivateRoomStore } from '@/stores/privateRoom'
import { useBattleClientStore } from '@/stores/battleClient'
import { usePetStorageStore } from '@/stores/petStorage'
import { matchmakingErrorMessage, useMatchmakingStore } from '@/stores/matchmaking'
import { useGameDataStore } from '@/stores/gameData'
import { useServerStateStore } from '@/stores/serverState'

const rooms = usePrivateRoomStore()
const client = useBattleClientStore()
const storage = usePetStorageStore()
const matchmaking = useMatchmakingStore()
const serverState = useServerStateStore()
const gameData = useGameDataStore()
const loading = ref(false)
const configurationError = ref('')
const environmentId = ref('')
const queueEnvironments = computed(() => rooms.environments.filter(item => item.matchmakingEnabled !== false))
const selectedEnvironment = computed(() => queueEnvironments.value.find(item => item.id === environmentId.value))
const selectedEnvironmentLabel = computed(() =>
  selectedEnvironment.value ? environmentLabel(selectedEnvironment.value) : '—',
)
const displayedEnvironmentLabel = computed(() =>
  matchmaking.waiting ? matchmaking.environmentLabel || selectedEnvironmentLabel.value : selectedEnvironmentLabel.value,
)
const trackedEnvironmentId = computed(() => (matchmaking.waiting ? matchmaking.environmentId : environmentId.value))
const environmentQueueCount = computed(() => {
  const environmentCounts = serverState.serverState.matchmakingQueueByEnvironment
  if (!environmentCounts || !trackedEnvironmentId.value) return '暂无数据'
  return `${environmentCounts[trackedEnvironmentId.value] ?? 0} 人`
})
const selectedTeamId = ref<string>()
const team = computed<{ id?: string; name: string; pets: unknown[] } | null>({
  get: () => storage.teams.find(candidate => candidate.id === selectedTeamId.value) ?? null,
  set: candidate => {
    selectedTeamId.value = candidate?.id
  },
})
const valid = ref(false)
const randomTeams = computed(() => selectedEnvironment.value?.rules?.team?.randomPool !== undefined)
const poolIssue = computed(() => randomBattlePoolIssue(selectedEnvironment.value?.rules?.team))
const teamReady = computed(() => (randomTeams.value ? !poolIssue.value : !!team.value && valid.value))
const environmentReady = ref(false)
const preview = shallowRef<ServerEnvironmentContent>()
const previewMedia = createMediaPreloader('匹配预览')
const settings = useGameSettingStore()
watchEffect(() => previewMedia.update(preview.value ?? null, (team.value?.pets ?? []) as PetSchemaType[], settings))
const now = ref(Date.now())
const elapsedLabel = computed(() => {
  const startedAt = matchmaking.startedAt
  if (startedAt === null) return '00:00'
  const seconds = Math.floor(Math.max(0, now.value - startedAt) / 1000)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
})
const clock = window.setInterval(() => {
  now.value = Date.now()
}, 1000)
watch(
  () => [matchmaking.waiting, trackedEnvironmentId.value, client.isConnected] as const,
  ([, targetEnvironmentId, isConnected], _previous, onCleanup) => {
    if (!targetEnvironmentId || !isConnected) return
    let interval: number | undefined
    let active = true
    const refreshQueue = async () => {
      await serverState.refreshServerState()
      if (active) interval = window.setTimeout(() => void refreshQueue(), 5000)
    }
    void refreshQueue()
    onCleanup(() => {
      active = false
      if (interval !== undefined) window.clearTimeout(interval)
    })
  },
  { immediate: true },
)
let generation = 0

function environmentLabel(environment: (typeof queueEnvironments.value)[number]) {
  const name =
    environment.environmentName ||
    (environment.packages.length
      ? environment.packages.map(pack => `${pack.name} ${pack.version}`).join('、')
      : '官方内容')
  return environment.executionPolicy === 'peer' ? `${name} · 玩家主机` : name
}

async function prepareEnvironment() {
  preview.value = undefined
  const attempt = ++generation
  loading.value = true
  valid.value = false
  environmentReady.value = false
  configurationError.value = ''
  try {
    const { content, descriptor } = await rooms.prepareMatchmakingEnvironment(environmentId.value)
    if (attempt === generation) {
      gameData.applyServerEnvironment(content, {
        environmentId: descriptor.environmentId ?? descriptor.id,
        environmentVersion: descriptor.environmentVersion,
        rules: descriptor.rules,
        owner: 'matchmaking',
      })
      preview.value = content
      environmentReady.value = true
    }
  } catch (cause) {
    if (attempt === generation)
      configurationError.value = matchmakingErrorMessage(cause, '对战环境加载失败，请重新加载')
  } finally {
    if (attempt === generation) loading.value = false
  }
}

async function loadEnvironments() {
  environmentReady.value = false
  valid.value = false
  preview.value = undefined
  const attempt = ++generation
  loading.value = true
  configurationError.value = ''
  try {
    await rooms.refreshEnvironments()
    if (attempt !== generation) return
    const last = storage.getLastMatchingConfig()
    const rememberedEnvironment =
      last?.serverUrl === client.serverUrl
        ? queueEnvironments.value.find(item => item.id === last.environmentId)
        : undefined
    environmentId.value =
      rememberedEnvironment?.id ??
      selectedEnvironment.value?.id ??
      queueEnvironments.value.find(item => item.isDefault)?.id ??
      queueEnvironments.value[0]?.id ??
      ''
    if (!environmentId.value) {
      loading.value = false
      return
    }
    team.value =
      storage.teams.find(candidate => candidate.id === last?.teamId) ?? storage.teams[storage.currentTeamIndex] ?? null
    await prepareEnvironment()
  } catch (cause) {
    if (attempt === generation) {
      configurationError.value = matchmakingErrorMessage(cause, '对战环境加载失败，请重新加载')
      loading.value = false
    }
  }
}

function start() {
  if (!selectedEnvironment.value || !teamReady.value || !environmentReady.value || loading.value) return
  if (!randomTeams.value && team.value?.id)
    storage.saveLastMatchingConfig(team.value.id, 'standard', environmentId.value, client.serverUrl)
  void matchmaking.start(
    randomTeams.value ? [] : (team.value!.pets as PetSchemaType[]),
    environmentId.value,
    environmentLabel(selectedEnvironment.value),
  )
}

watch(
  () => [matchmaking.unavailable, matchmaking.waiting, client.serverUrl] as const,
  ([unavailable, waiting]) => {
    if (unavailable && !waiting) {
      preview.value = undefined
      void gameData.clearServerEnvironment('matchmaking')
    }
    if (!unavailable && !waiting) void loadEnvironments()
    else {
      ++generation
      configurationError.value = ''
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  window.clearInterval(clock)
  previewMedia.stop()
  ++generation
  if (loading.value && !matchmaking.waiting) rooms.cancelMatchmakingPreparation()
  void gameData.clearServerEnvironment('matchmaking')
})
</script>

<style scoped>
.start-matching {
  --el-button-bg-color: #1d4ed8;
  --el-button-border-color: #1d4ed8;
  --el-button-hover-bg-color: #1e40af;
  --el-button-hover-border-color: #1e40af;
  min-height: 44px;
  min-width: 10rem;
  font-weight: 600;
}
</style>
