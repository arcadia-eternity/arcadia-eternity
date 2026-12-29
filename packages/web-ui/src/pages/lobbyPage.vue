<template>
  <div class="seer-lobby seer-scan seer-controls w-full min-h-full">
    <div class="lobby-container mx-auto w-full max-w-5xl px-3 py-5 sm:px-6 sm:py-8">
      <div class="seer-lobby-head mb-4 flex items-center justify-between gap-3">
        <h1 class="seer-title grow">对战大厅</h1>
        <el-button
          v-if="localServer.available"
          data-testid="start-local-server-button"
          :disabled="localServer.busy"
          @click="startLocalServer"
          >{{ localServer.running ? '查看本机服务器' : '在本机开服' }}</el-button
        >
      </div>

      <section class="seer-window seer-window--metal seer-lobby-main p-3 md:p-5" aria-label="联机对战">
        <ServerConnection page="lobby" />
        <MatchmakingPanel v-if="!matchmaking.unavailable && !showCreateRoomDialog" />
      </section>

      <section class="seer-inset seer-lobby-room mt-4 p-3 md:p-5" aria-label="私人房间">
        <h2 class="seer-section-label mb-4 flex items-center gap-2">
          <el-icon><User /></el-icon>私人房间
        </h2>
        <button
          v-if="privateRoomStore.currentRoom"
          type="button"
          class="seer-btn seer-btn--gold w-full"
          @click="goToCurrentRoom"
        >
          回到房间 ({{ privateRoomStore.currentRoom.config.roomCode }})
        </button>
        <p v-else-if="matchmaking.waiting" class="text-sm text-(--seer-sub) text-left">
          取消普通匹配后，可以创建或加入私人房间。
        </p>
        <div v-else class="grid gap-3 sm:grid-cols-[auto_1fr] sm:gap-4">
          <button
            type="button"
            class="seer-btn seer-btn--reflect"
            :disabled="!canJoin"
            @click="openCreateRoomDialog"
            data-testid="create-private-room-button"
          >
            创建私人房间
          </button>
          <form class="flex flex-wrap items-center gap-2" @submit.prevent="joinRoom">
            <el-input
              v-model="joinRoomCode"
              placeholder="房间码"
              aria-label="房间码"
              maxlength="6"
              size="large"
              class="min-w-24 flex-1"
              data-testid="join-room-code-input"
            />
            <el-input
              v-model="joinRoomPassword"
              placeholder="房间密码（选填）"
              aria-label="房间密码（选填）"
              size="large"
              class="min-w-40 flex-1"
              show-password
            />
            <button
              type="submit"
              class="seer-btn seer-btn--gold"
              :disabled="!canJoin || !joinRoomCode"
              data-testid="join-private-room-button"
            >
              加入
            </button>
            <button
              type="button"
              class="seer-btn seer-btn--clear"
              :disabled="!canJoin || !joinRoomCode"
              @click="joinAsSpectator"
            >
              观战
            </button>
          </form>
        </div>
      </section>

      <nav class="lobby-links my-5" aria-label="游戏工具">
        <router-link v-for="tool in tools" :key="tool.path" :to="tool.path">
          <el-icon :size="20"><component :is="tool.icon" /></el-icon>
          {{ tool.label }}
        </router-link>
        <CreatorDocsLink @error="message => ElMessage.error(message)">
          <el-icon :size="20" aria-hidden="true"><Reading /></el-icon>
        </CreatorDocsLink>
        <a href="https://github.com/arcadia-eternity/arcadia-eternity" target="_blank" rel="noopener noreferrer">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path
              d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"
            />
          </svg>
          GitHub
        </a>
      </nav>

      <footer class="text-center text-sm text-(--seer-sub)">QQ 群 805146068 <SupportButton /></footer>
    </div>

    <!-- 创建房间对话框 -->
    <SeerDialog
      v-if="showCreateRoomDialog"
      title="创建私人房间"
      style="--seer-dialog-width: 500px"
      @close="showCreateRoomDialog = false"
    >
      <el-form :model="roomConfig" label-width="100px">
        <el-form-item label="房间密码">
          <el-input v-model="roomConfig.password" placeholder="留空为公开房间" show-password />
        </el-form-item>
        <RoomBattleOptions v-model="battleMode" />
        <el-form-item label="对战环境">
          <div class="w-full">
            <SeerSelect
              v-model="selectedEnvironmentId"
              :disabled="switchingServer || privateRoomStore.isLoading"
              class="w-full"
              aria-label="选择对战环境"
              data-testid="room-environment-select"
            >
              <option value="" disabled hidden>
                {{ environmentsLoading ? '正在加载环境' : environmentOptions.length ? '选择对战环境' : '暂无可用环境' }}
              </option>
              <option v-if="useServerDefault" :value="serverDefault">服务器默认环境</option>
              <option v-for="option in environmentOptions" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
              <option value="import">{{ importLabel }}</option>
            </SeerSelect>
            <p v-if="environmentsError" class="text-xs text-(--seer-gold) mt-2" role="status">
              环境列表暂不可用。
              <el-button link type="primary" @click="loadEnvironments">重试</el-button>
            </p>
            <p
              v-if="hasPeerEnvironments && battleMode === 'server'"
              class="text-xs text-(--seer-sub) mt-2"
              role="status"
            >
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
        <button type="button" class="seer-btn seer-btn--reflect" @click="showCreateRoomDialog = false">取消</button>
        <button
          type="button"
          class="seer-btn seer-btn--gold"
          data-testid="confirm-create-private-room-button"
          :disabled="
            switchingServer ||
            privateRoomStore.isLoading ||
            (personalSelection
              ? preparingPersonalEnvironment || !acceptedSelection
              : environmentsLoading || !selectedEnvironmentId)
          "
          @click="createRoom"
        >
          创建
        </button>
      </template>
    </SeerDialog>
  </div>
</template>

<script setup lang="ts">
import SeerSelect from '@/components/SeerSelect.vue'
import SeerDialog from '@/components/SeerDialog.vue'
import { computed, ref, shallowRef, watch } from 'vue'
import { environmentGroupKey, groupEnvironments, type EnvironmentLocation } from '@/features/content/environmentGroups'
import CreatorDocsLink from '@/features/authoring/CreatorDocsLink.vue'
import SupportButton from '@/features/support/SupportButton.vue'
import ServerConnection from '@/features/servers/ServerConnection.vue'
import MatchmakingPanel from '@/components/MatchmakingPanel.vue'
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
  Compass,
  Reading,
  Setting,
  Shop,
  User,
} from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { isDesktop } from '@/utils/env'

import RoomBattleOptions from '@/components/RoomBattleOptions.vue'
import { allowsServerExecution, allowsPeerExecution, roomEnvironmentLabel } from '@/services/serverEnvironmentPolicy'

const router = useRouter()
const tools = [
  { path: '/team-builder', label: '队伍编辑', icon: User },
  { path: '/local-battle', label: '人机对战', icon: Monitor },
  { path: '/expedition', label: '阿卡迪亚远征', icon: Compass },
  { path: '/dex', label: '图鉴', icon: Collection },
  { path: '/local-battle-reports', label: '本地战报', icon: FolderOpened },
  { path: '/account', label: '档案与账号', icon: Setting },
  { path: '/workshop', label: '创意工坊', icon: Shop },
  { path: '/creation', label: '创作', icon: EditPen },
  ...(!isDesktop ? [{ path: '/download', label: '下载客户端', icon: Download }] : []),
]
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
const canJoin = computed(() => !switchingServer.value && battleClientStore.isConnected)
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
    name:
      env.rules?.mechanics?.format === 'doubles' ? `${roomEnvironmentLabel(env)} · 双打` : roomEnvironmentLabel(env),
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
  if (!canJoin.value) return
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
.lobby-links {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.5rem;
}

.lobby-links a {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 0.5rem;
  min-height: 65px;
  border-radius: 5px;
  border: 1px solid var(--seer-rule);
  background: var(--seer-sheen), #061727;
  color: var(--seer-cyan);
  text-align: center;
  font: 14px/1.3 var(--seer-title);
  text-decoration: none;
}

.lobby-links a:hover,
.lobby-links a:focus-visible {
  border-color: var(--seer-rim);
  color: var(--seer-light);
}

form .el-button + .el-button {
  margin-left: 0;
}

@media (max-width: 639px) {
  .lobby-links {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  form {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  }
  form .el-input {
    min-width: 0;
  }
  button {
    min-height: 44px;
  }
}

a:focus-visible,
button:focus-visible {
  outline: 2px solid var(--seer-rim);
  outline-offset: 2px;
}
.lobby-container {
  padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 2rem);
}
</style>
