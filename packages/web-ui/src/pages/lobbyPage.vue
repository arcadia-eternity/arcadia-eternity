<template>
  <div
    class="lobby-container w-full mx-auto text-center min-h-screen box-border flex flex-col px-4 py-6 md:px-5 md:py-8 max-w-4xl"
  >
    <h1 class="text-2xl md:text-3xl font-bold mb-6 md:mb-8 text-gray-800">对战大厅</h1>

    <router-link :to="{ name: 'Matchmaking' }" class="matchmaking-entry" data-testid="open-matchmaking-button">
      <Search class="h-5 w-5" aria-hidden="true" />
      <span>{{ matchmaking.waiting ? '查看匹配' : '普通匹配' }}</span>
      <span v-if="matchmaking.waiting" class="text-sm font-normal text-blue-100">{{ matchmaking.statusLabel }}</span>
    </router-link>

    <section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 text-left" aria-label="对战服务器">
      <h2 class="text-lg font-medium text-gray-800">对战服务器</h2>
      <div class="flex flex-wrap items-center gap-3 mt-3">
        <el-button
          v-if="localServer.available"
          data-testid="start-local-server-button"
          :disabled="localServer.busy"
          @click="startLocalServer"
          >{{ localServer.running ? '查看本机服务器' : '在本机开服' }}</el-button
        >
        <router-link to="/servers" class="text-blue-600">服务器列表</router-link>
      </div>
    </section>

    <!-- 导航菜单 -->
    <nav class="lobby-links my-6 md:my-8" aria-label="游戏工具">
      <router-link
        to="/team-builder"
        class="flex flex-col items-center gap-2 p-4 md:p-4 bg-white border-2 border-gray-300 rounded-lg no-underline text-gray-700 transition-all duration-300 font-medium hover:border-blue-500 hover:bg-slate-50 hover:text-blue-500 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(59,130,246,0.15)] router-link-active:border-blue-500 router-link-active:bg-blue-50 router-link-active:text-blue-500 min-h-[80px] md:min-h-[auto] touch-manipulation"
      >
        <el-icon :size="20"><User /></el-icon>
        <span class="text-sm md:text-base">队伍编辑</span>
      </router-link>
      <router-link
        :to="{ name: 'Creation' }"
        class="flex flex-col items-center gap-2 p-4 md:p-4 bg-white border-2 border-gray-300 rounded-lg no-underline text-gray-700 transition-all duration-300 font-medium hover:border-blue-500 hover:bg-slate-50 hover:text-blue-500 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(59,130,246,0.15)] router-link-active:border-blue-500 router-link-active:bg-blue-50 router-link-active:text-blue-500 min-h-[80px] md:min-h-[auto] touch-manipulation"
      >
        <el-icon :size="20"><EditPen /></el-icon>
        <span class="text-sm md:text-base">创作</span>
      </router-link>
      <router-link
        :to="{ name: 'Workshop' }"
        class="flex flex-col items-center gap-2 p-4 md:p-4 bg-white border-2 border-gray-300 rounded-lg no-underline text-gray-700 transition-all duration-300 font-medium hover:border-blue-500 hover:bg-slate-50 hover:text-blue-500 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(59,130,246,0.15)] router-link-active:border-blue-500 router-link-active:bg-blue-50 router-link-active:text-blue-500 min-h-[80px] md:min-h-[auto] touch-manipulation"
      >
        <el-icon :size="20"><Shop /></el-icon>
        <span class="text-sm md:text-base">创意工坊</span>
      </router-link>
      <CreatorDocsLink
        class="flex flex-col items-center gap-2 p-4 md:p-4 bg-white border-2 border-gray-300 rounded-lg no-underline text-gray-700 transition-all duration-300 font-medium hover:border-blue-500 hover:bg-slate-50 hover:text-blue-500 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(59,130,246,0.15)] min-h-[80px] md:min-h-[auto] touch-manipulation text-sm md:text-base"
        @error="message => ElMessage.error(message)"
      >
        <el-icon :size="20" aria-hidden="true"><Reading /></el-icon>
      </CreatorDocsLink>
      <router-link
        to="/account"
        class="flex flex-col items-center gap-2 p-4 md:p-4 bg-white border-2 border-gray-300 rounded-lg no-underline text-gray-700 transition-all duration-300 font-medium hover:border-blue-500 hover:bg-slate-50 hover:text-blue-500 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(59,130,246,0.15)] router-link-active:border-blue-500 router-link-active:bg-blue-50 router-link-active:text-blue-500 min-h-[80px] md:min-h-[auto] touch-manipulation"
      >
        <el-icon :size="20"><Setting /></el-icon>
        <span class="text-sm md:text-base">档案与账号</span>
      </router-link>
      <router-link
        to="/dex"
        class="flex flex-col items-center gap-2 p-4 md:p-4 bg-white border-2 border-gray-300 rounded-lg no-underline text-gray-700 transition-all duration-300 font-medium hover:border-blue-500 hover:bg-slate-50 hover:text-blue-500 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(59,130,246,0.15)] router-link-active:border-blue-500 router-link-active:bg-blue-50 router-link-active:text-blue-500 min-h-[80px] md:min-h-[auto] touch-manipulation"
      >
        <el-icon :size="20"><Collection /></el-icon>
        <span class="text-sm md:text-base">图鉴</span>
      </router-link>
      <router-link
        to="/local-battle-reports"
        class="flex flex-col items-center gap-2 p-4 md:p-4 bg-white border-2 border-gray-300 rounded-lg no-underline text-gray-700 transition-all duration-300 font-medium hover:border-blue-500 hover:bg-slate-50 hover:text-blue-500 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(59,130,246,0.15)] router-link-active:border-blue-500 router-link-active:bg-blue-50 router-link-active:text-blue-500 min-h-[80px] md:min-h-[auto] touch-manipulation"
      >
        <el-icon :size="20"><FolderOpened /></el-icon>
        <span class="text-sm md:text-base">本地战报</span>
      </router-link>
      <router-link
        v-if="!isDesktop"
        to="/download"
        class="flex flex-col items-center gap-2 p-4 md:p-4 bg-white border-2 border-gray-300 rounded-lg no-underline text-gray-700 transition-all duration-300 font-medium hover:border-blue-500 hover:bg-slate-50 hover:text-blue-500 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(59,130,246,0.15)] router-link-active:border-blue-500 router-link-active:bg-blue-50 router-link-active:text-blue-500 min-h-[80px] md:min-h-[auto] touch-manipulation"
      >
        <el-icon :size="20"><Download /></el-icon>
        <span class="text-sm md:text-base">下载客户端</span>
      </router-link>
      <router-link
        to="/local-battle"
        class="flex flex-col items-center gap-2 p-4 md:p-4 bg-white border-2 border-gray-300 rounded-lg no-underline text-gray-700 transition-all duration-300 font-medium hover:border-blue-500 hover:bg-slate-50 hover:text-blue-500 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(59,130,246,0.15)] router-link-active:border-blue-500 router-link-active:bg-blue-50 router-link-active:text-blue-500 min-h-[80px] md:min-h-[auto] touch-manipulation"
      >
        <el-icon :size="20"><Monitor /></el-icon>
        <span class="text-sm md:text-base">人机对战</span>
      </router-link>
      <a
        href="https://github.com/arcadia-eternity/arcadia-eternity"
        target="_blank"
        rel="noopener noreferrer"
        class="flex flex-col items-center gap-2 p-4 md:p-4 bg-white border-2 border-gray-300 rounded-lg no-underline text-gray-700 transition-all duration-300 font-medium hover:border-blue-500 hover:bg-slate-50 hover:text-blue-500 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(59,130,246,0.15)] min-h-[80px] md:min-h-[auto] touch-manipulation"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <path
            d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"
          />
        </svg>
        <span class="text-sm md:text-base">GitHub</span>
      </a>
    </nav>

    <!-- 好友房间 -->
    <div class="mb-6 md:mb-8 space-y-6">
      <!-- 私人房间区域 -->
      <div class="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <h2 class="text-lg font-medium text-gray-800 mb-4 flex items-center gap-2">
          <el-icon><User /></el-icon>
          私人房间
        </h2>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <!-- 如果已在房间，显示进入房间按钮 -->
          <div v-if="privateRoomStore.currentRoom" class="md:col-span-3">
            <el-button type="primary" @click="goToCurrentRoom" class="w-full">
              回到房间 ({{ privateRoomStore.currentRoom.config.roomCode }})
            </el-button>
          </div>

          <p v-else-if="matchmaking.waiting" class="md:col-span-3 text-sm text-gray-600">
            取消普通匹配后，可以创建或加入私人房间。
          </p>

          <!-- 否则，显示创建和加入选项 -->
          <template v-else>
            <!-- 创建房间 -->
            <div class="space-y-3">
              <el-button
                type="success"
                :disabled="switchingServer || battleClientStore.currentState.status !== 'connected'"
                @click="openCreateRoomDialog"
                class="w-full"
                data-testid="create-private-room-button"
              >
                创建私人房间
              </el-button>
            </div>

            <!-- 加入房间 -->
            <div class="space-y-3 md:col-span-2">
              <div class="flex gap-2">
                <el-input
                  v-model="joinRoomCode"
                  placeholder="房间码"
                  aria-label="房间码"
                  maxlength="6"
                  class="min-w-0 flex-1"
                  @keyup.enter="joinRoom"
                  data-testid="join-room-code-input"
                />
                <el-button
                  type="primary"
                  :disabled="switchingServer || !joinRoomCode || battleClientStore.currentState.status !== 'connected'"
                  @click="joinRoom"
                  data-testid="join-private-room-button"
                >
                  加入
                </el-button>
                <el-button
                  type="info"
                  :disabled="switchingServer || !joinRoomCode || battleClientStore.currentState.status !== 'connected'"
                  @click="joinAsSpectator"
                >
                  观战
                </el-button>
              </div>
              <el-input
                v-model="joinRoomPassword"
                placeholder="房间密码（选填）"
                aria-label="房间密码（选填）"
                show-password
              />
            </div>
          </template>
        </div>
      </div>
    </div>

    <footer class="mb-6 text-sm text-gray-600">QQ 群 805146068</footer>

    <!-- 创建房间对话框 -->
    <el-dialog v-model="showCreateRoomDialog" title="创建私人房间" destroy-on-close width="min(500px, 92vw)">
      <el-form :model="roomConfig" label-width="100px">
        <el-form-item label="房间密码">
          <el-input v-model="roomConfig.password" placeholder="留空为公开房间" show-password />
        </el-form-item>
        <RoomBattleOptions v-model="battleMode" />
        <el-form-item label="对战环境">
          <div class="w-full">
            <el-select
              v-model="selectedEnvironmentId"
              :disabled="switchingServer || privateRoomStore.isLoading"
              class="w-full"
              aria-label="选择对战环境"
              :placeholder="environmentsLoading ? '正在加载环境' : '暂无可用环境'"
              data-testid="room-environment-select"
            >
              <el-option v-if="useServerDefault" label="服务器默认环境" :value="serverDefault" />
              <el-option
                v-for="option in environmentOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
              <el-option :label="importLabel" value="import" />
            </el-select>
            <p v-if="environmentsError" class="text-xs text-amber-700 mt-2" role="status">
              环境列表暂不可用。
              <el-button link type="primary" @click="loadEnvironments">重试</el-button>
            </p>
            <p v-if="hasPeerEnvironments && battleMode === 'server'" class="text-xs text-gray-500 mt-2" role="status">
              部分环境仅限房主运行。
            </p>
          </div>
        </el-form-item>
        <PersonalEnvironmentPicker
          v-if="showCreateRoomDialog"
          :selection="personalSelection"
          :prepared="acceptedSelection ? privateRoomStore.personalEnvironment : undefined"
          :disabled="switchingServer || privateRoomStore.isLoading"
          @choices="personalChoices = $event"
          @prepared="acceptPersonalEnvironment"
          @busy="onPersonalBusy"
          @error="message => ElMessage.error(message)"
        />
        <el-form-item v-if="battleMode === 'p2p'" label="P2P 传输">
          <el-radio-group v-model="roomConfig.p2pTransport">
            <el-radio value="auto">自动</el-radio>
            <el-radio value="webrtc">WebRTC</el-radio>
            <el-radio value="relay">Relay</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="showCreateRoomDialog = false">取消</el-button>
        <el-button
          type="primary"
          data-testid="confirm-create-private-room-button"
          :disabled="
            switchingServer ||
            privateRoomStore.isLoading ||
            (personalSelection
              ? preparingPersonalEnvironment || !acceptedSelection
              : environmentsLoading || !selectedEnvironmentId)
          "
          @click="createRoom"
          >创建</el-button
        >
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { environmentGroupKey, groupEnvironments, type EnvironmentLocation } from '@/features/content/environmentGroups'
import CreatorDocsLink from '@/features/authoring/CreatorDocsLink.vue'
import PersonalEnvironmentPicker from '@/features/content/PersonalEnvironmentPicker.vue'
import type { PreparedPersonalEnvironment } from '@/services/personalEnvironment'
import { useRouter } from 'vue-router'
import { useBattleClientStore } from '@/stores/battleClient'
import { usePrivateRoomStore } from '@/stores/privateRoom'
import { useLocalServerStore } from '@/stores/localServer'
import { useMatchmakingStore } from '@/stores/matchmaking'
import { useAuthStore } from '@/stores/auth'
import {
  Collection,
  Download,
  EditPen,
  FolderOpened,
  Monitor,
  Reading,
  Search,
  Setting,
  User,
} from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { isDesktop } from '@/utils/env'

import RoomBattleOptions from '@/components/RoomBattleOptions.vue'
import { allowsServerExecution, allowsPeerExecution, roomEnvironmentLabel } from '@/services/serverEnvironmentPolicy'

const router = useRouter()
const battleClientStore = useBattleClientStore()
const privateRoomStore = usePrivateRoomStore()
const matchmaking = useMatchmakingStore()
const authStore = useAuthStore()
const showCreateRoomDialog = ref(false)
const joinRoomCode = ref('')
const joinRoomPassword = ref('')
const battleMode = ref<'server' | 'p2p'>('server')
const personalChoices = shallowRef<EnvironmentLocation[]>([])
const acceptedKey = ref<string>()
const preparingPersonalEnvironment = ref(false)
function onPersonalBusy(busy: boolean) {
  preparingPersonalEnvironment.value = busy
  if (busy) acceptedKey.value = undefined
}
async function acceptPersonalEnvironment(value: PreparedPersonalEnvironment, key?: string) {
  if (!key || key !== personalSelection.value || !showCreateRoomDialog.value) {
    value.release()
    return
  }
  try {
    await privateRoomStore.setPersonalEnvironment(value)
    if (personalSelection.value === key) acceptedKey.value = key
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '环境准备失败')
  }
}
const roomConfig = ref({ password: '', p2pTransport: 'auto' as 'auto' | 'webrtc' | 'relay' })
const localServer = useLocalServerStore()
async function startLocalServer() {
  if (!localServer.running) {
    void localServer.execute({ action: 'start', configuration: { ...localServer.configuration } }).catch(() => {
      // The server page displays the operation error from the shared store.
    })
  }
  await router.push('/servers')
}
const switchingServer = computed(() => privateRoomStore.isSwitchingServer)
const serverDefault = 'server-default'
const requestedKey = ref<string>()
const environmentsLoading = ref(false)
const environmentsError = ref(false)
const availableEnvironments = computed(() =>
  privateRoomStore.environments.filter(battleMode.value === 'p2p' ? allowsPeerExecution : allowsServerExecution),
)
const useServerDefault = computed(
  () =>
    battleMode.value === 'server' &&
    !environmentsLoading.value &&
    !privateRoomStore.environments.some(environment => environment.isDefault),
)
const hasPeerEnvironments = computed(() =>
  privateRoomStore.environments.some(environment => environment.executionPolicy === 'peer'),
)

type RoomEnvironmentEntry = EnvironmentLocation & { isDefault?: boolean; published?: boolean }
const published = computed(() =>
  availableEnvironments.value.map(env => ({
    id: env.id,
    name: roomEnvironmentLabel(env),
    environmentVersion: env.environmentVersion,
    source: '服务器',
    published: true,
    key: 'server/' + env.id,
    isDefault: env.isDefault,
  })),
)
const entries = computed<RoomEnvironmentEntry[]>(() => [...published.value, ...personalChoices.value])
const groups = computed(() => groupEnvironments(entries.value))
const environmentOptions = computed(() => {
  const rows = Array.from(groups.value, ([value, members]) => {
    const preferred =
      members.find(row => row.key.startsWith('browser/') || row.key.startsWith('desktop/')) ?? members[0]
    return {
      value,
      name: preferred.name,
      version: preferred.environmentVersion ?? preferred.id,
      isDefault: members.some(row => row.isDefault),
    }
  })
  const names = new Set<string>()
  const duplicates = new Set<string>()
  for (const row of rows) {
    if (names.has(row.name)) duplicates.add(row.name)
    names.add(row.name)
  }
  return rows.map(row => ({
    value: row.value,
    label:
      row.name +
      (duplicates.has(row.name) ? ' · ' + row.version.slice(0, 12) : '') +
      (row.isDefault ? '（服务器默认）' : ''),
  }))
})
const selectedEntry = computed<RoomEnvironmentEntry | undefined>(() => {
  const requested = entries.value.find(row => row.key === requestedKey.value)
  if (requested && (battleMode.value === 'p2p' || requested.published)) return requested
  if (useServerDefault.value || requestedKey.value === 'import') return undefined
  return published.value.find(row => row.isDefault) ?? published.value[0]
})
const personalSelection = computed(() => {
  if (battleMode.value !== 'p2p') return undefined
  if (requestedKey.value === 'import') return 'import'
  const key = selectedEntry.value?.key
  return selectedEntry.value?.published ? undefined : key
})
const acceptedSelection = computed(
  () =>
    !!personalSelection.value &&
    acceptedKey.value === personalSelection.value &&
    !!privateRoomStore.personalEnvironment,
)
const importLabel = computed(() => {
  const source = privateRoomStore.personalEnvironment?.reference.source
  if (!acceptedSelection.value || personalSelection.value !== 'import' || !source) return '导入环境…'
  return source.kind === 'file' ? source.name : source.url
})
watch(
  personalSelection,
  () => {
    acceptedKey.value = undefined
  },
  { flush: 'sync' },
)
watch(
  battleMode,
  mode => {
    if (mode === 'server' && requestedKey.value && !requestedKey.value.startsWith('server/')) {
      const previous = personalChoices.value.find(row => row.key === requestedKey.value)
      requestedKey.value =
        previous && published.value.find(row => environmentGroupKey(row) === environmentGroupKey(previous))?.key
    }
  },
  { flush: 'sync' },
)

const selectedEnvironmentId = computed({
  get() {
    if (personalSelection.value === 'import') return 'import'
    if (selectedEntry.value) return environmentGroupKey(selectedEntry.value)
    return useServerDefault.value ? serverDefault : undefined
  },
  set(group: string | undefined) {
    const members = group && groups.value.get(group)
    const entry = members ? (members.find(row => row.isDefault) ?? members[0]) : undefined
    if (group === 'import' || (entry && !entry.published)) battleMode.value = 'p2p'
    requestedKey.value = group === 'import' ? group : entry?.key
  },
})

let catalogRequest = 0
async function loadEnvironments() {
  const request = ++catalogRequest
  environmentsLoading.value = true
  environmentsError.value = false
  try {
    await privateRoomStore.refreshEnvironments()
  } catch {
    if (request === catalogRequest) environmentsError.value = true
  } finally {
    if (request === catalogRequest) environmentsLoading.value = false
  }
}

function openCreateRoomDialog() {
  requestedKey.value = undefined
  acceptedKey.value = undefined
  personalChoices.value = []
  preparingPersonalEnvironment.value = false
  showCreateRoomDialog.value = true
  void loadEnvironments()
}

const goToCurrentRoom = () => {
  if (privateRoomStore.currentRoom) {
    router.push(`/room/${privateRoomStore.currentRoom.config.roomCode}`)
  }
}

const createRoom = async () => {
  if (personalSelection.value && !acceptedSelection.value) return
  authStore.invalidationReason = null
  try {
    const roomCode = await privateRoomStore.createRoom(
      {
        battleMode: battleMode.value,
        isPrivate: !!roomConfig.value.password,
        password: roomConfig.value.password || undefined,
        p2pTransport: roomConfig.value.p2pTransport,
      },
      personalSelection.value ? undefined : selectedEntry.value?.id,
      acceptedSelection.value ? privateRoomStore.personalEnvironment?.reference : undefined,
    )
    showCreateRoomDialog.value = false
    roomConfig.value = { password: '', p2pTransport: 'auto' }
    ElMessage.success(`房间创建成功！房间码: ${roomCode}`)
    router.push(`/room/${roomCode}`)
  } catch (error) {
    ElMessage.error('创建房间失败: ' + (error as Error).message)
  }
}

const joinRoom = async () => {
  try {
    const code = joinRoomCode.value.trim()
    if (!code) return
    authStore.invalidationReason = null
    await privateRoomStore.joinRoom(code, joinRoomPassword.value || undefined)
    router.push(`/room/${code}`)
  } catch (error) {
    ElMessage.error('加入房间失败: ' + (error as Error).message)
  }
}

const joinAsSpectator = async () => {
  try {
    const code = joinRoomCode.value.trim()
    if (!code) return
    authStore.invalidationReason = null
    await privateRoomStore.joinAsSpectator(code, undefined, joinRoomPassword.value || undefined)
    router.push(`/room/${code}`)
  } catch (error) {
    const message = (error as Error).message
    ElMessage.error(message === 'P2P_SPECTATE_UNSUPPORTED' ? 'P2P 房间不支持观战' : '加入观战失败: ' + message)
  }
}
</script>

<style scoped>
.matchmaking-entry {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.625rem;
  min-height: 44px;
  margin-bottom: 1rem;
  padding: 0.625rem 1rem;
  border-radius: 0.5rem;
  background: #1d4ed8;
  color: #fff;
  font-weight: 600;
  text-decoration: none;
}

.matchmaking-entry:hover,
.matchmaking-entry:focus-visible {
  background: #1e40af;
}

.lobby-links {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(104px, 1fr));
  gap: 0.75rem;
}

.lobby-container {
  padding-bottom: env(safe-area-inset-bottom, 20px);
}

/* 移动端触摸优化 */
@media (hover: none) and (pointer: coarse) {
  .touch-manipulation {
    touch-action: manipulation;
  }

  /* 确保触摸目标足够大 */
  .router-link,
  a {
    min-height: 44px;
  }

  button {
    min-height: 44px;
  }
}

/* 移动端特殊优化 */
@media (max-width: 767px) {
  /* 确保在小屏幕上有足够的间距 */
  .grid {
    gap: 12px;
  }

  /* 移动端按钮优化 */
  button {
    min-height: 44px;
  }

  /* 移动端卡片优化 */
  .router-link,
  a {
    border-radius: 12px;
    padding: 16px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  }

  .router-link:active,
  a:active {
    transform: scale(0.98);
    transition: transform 0.1s ease;
  }
}

/* 平板端优化 */
@media (min-width: 768px) and (max-width: 1023px) {
  .grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

/* 确保在所有设备上都有良好的可访问性 */
.router-link:focus,
a:focus,
button:focus {
  outline: 2px solid #409eff;
  outline-offset: 2px;
}

/* 加载动画在移动端的优化 */
@media (max-width: 767px) {
  .animate-spin {
    animation-duration: 1s;
  }

  /* 移动端滚动优化 */
  .lobby-container {
    /* 确保在小屏幕上内容不会被挤压 */
    min-height: auto;
    justify-content: flex-start;
    padding-top: 1rem;
    padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 2rem);
  }
}

/* 修复可能的iOS滚动问题 */
@supports (-webkit-touch-callout: none) {
  .lobby-container {
    -webkit-overflow-scrolling: touch;
  }
}

/* 确保内容不会被固定元素遮挡 */
.lobby-container {
  position: relative;
  z-index: 1;
}
</style>
