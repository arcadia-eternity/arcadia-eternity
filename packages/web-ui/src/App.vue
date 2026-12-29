<template>
  <div class="h-screen flex flex-col" :style="{ '--site-navigation-height': compactNavigation ? '56px' : '60px' }">
    <!-- 移动端优先的导航栏 - 固定置顶 -->
    <header class="site-navigation seer-navigation seer-controls" :class="compactNavigation ? 'h-14' : 'h-15'">
      <div class="seer-nav-brand">
        <button
          class="seer-btn seer-btn--clear seer-nav-icon"
          aria-label="打开导航"
          :aria-expanded="showMobileMenu"
          @click="showMobileMenu = !showMobileMenu"
        >
          <Menu aria-hidden="true" />
        </button>
        <div class="relative">
          <img src="@/assets/eternity.webp" alt="阿卡迪亚永恒" class="seer-nav-logo" />
          <MediaPreloadIndicator />
        </div>
      </div>
      <nav v-if="!compactNavigation" class="seer-nav-main" aria-label="主要导航">
        <button
          v-for="item in navigationItems.filter(item => item.primary)"
          :key="item.to"
          type="button"
          class="seer-nav-link"
          :aria-current="navigationCurrent(item.to) ? 'page' : undefined"
          @click="router.push(item.to)"
        >
          <component :is="item.icon" aria-hidden="true" />
          {{ item.label }}
        </button>
      </nav>
      <div class="compact-navigation-actions seer-nav-actions">
        <button
          v-if="!compactNavigation && !isStaticMode && privateRoomStore?.currentRoom"
          class="seer-btn seer-btn--reflect"
          @click="handleRoomButtonClick"
        >
          房间 {{ privateRoomStore.currentRoom.config.roomCode }}
        </button>
        <ConnectionStatus v-if="!isStaticMode" />
        <span
          v-if="!isStaticMode && battleClientStore.isConnected"
          class="seer-online-count"
          :title="'在线人数：' + serverState.serverState.onlinePlayers"
        >
          <User aria-hidden="true" />
          {{ serverState.serverState.onlinePlayers }}
        </span>
        <button v-if="installPrompt && spaciousNavigation" class="seer-btn seer-btn--reflect" @click="installApp">
          安装应用
        </button>
        <button
          class="seer-btn seer-btn--clear seer-nav-icon"
          :aria-label="compactNavigation ? '游戏设置' : '设置'"
          title="游戏设置"
          @click="showEditDialog = true"
        >
          <Setting aria-hidden="true" />
        </button>
      </div>
    </header>
    <aside v-if="automaticProgress" class="automatic-install">
      <InstallProgress :value="automaticProgress" />
    </aside>

    <LocalServerStatus v-if="$route.name !== 'Management'" />
    <aside
      v-if="matchmaking?.waiting && $route.name !== 'Lobby'"
      class="seer-match-banner flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-2 text-sm"
      aria-label="普通匹配"
      data-testid="background-matchmaking"
    >
      <span role="status">{{ matchmaking.statusLabel }}</span>
      <router-link :to="{ name: 'Lobby' }" class="text-(--seer-light) underline">查看匹配</router-link>
      <el-button size="small" :disabled="matchmaking.canceling" @click="matchmaking.cancel">取消匹配</el-button>
    </aside>

    <!-- 移动端侧边菜单 -->
    <el-drawer
      v-model="showMobileMenu"
      class="seer-navigation-sheet seer-controls"
      direction="ltr"
      :size="280"
      :with-header="false"
    >
      <div class="seer-nav-drawer seer-scan">
        <header>
          <img src="@/assets/eternity.webp" alt="阿卡迪亚永恒" />
          <button class="seer-btn seer-btn--close" aria-label="关闭导航" @click="showMobileMenu = false"></button>
        </header>
        <nav aria-label="全部导航">
          <RouterLink
            v-for="item in navigationItems"
            :key="item.to"
            :to="item.to"
            class="seer-nav-link"
            :class="{ 'seer-nav-utility': !item.primary }"
            @click="showMobileMenu = false"
          >
            <component :is="item.icon" aria-hidden="true" />
            {{ item.label }}
          </RouterLink>
        </nav>
        <footer>
          <button
            v-if="!isStaticMode && privateRoomStore?.currentRoom"
            class="seer-btn seer-btn--reflect"
            @click="
              showMobileMenu = false
              handleRoomButtonClick()
            "
          >
            房间 {{ privateRoomStore.currentRoom.config.roomCode }}
          </button>
          <button
            class="seer-btn seer-btn--reflect"
            @click="
              showMobileMenu = false
              showEditDialog = true
            "
          >
            <Setting aria-hidden="true" /> 游戏设置
          </button>
          <button v-if="installPrompt" class="seer-btn seer-btn--reflect" @click="installApp">安装应用</button>
          <VersionInfo />
        </footer>
      </div>
    </el-drawer>

    <!-- 移动端优化的设置对话框 -->
    <SeerDialog
      v-if="showEditDialog"
      title="游戏设置"
      style="--seer-dialog-width: 600px"
      @close="showEditDialog = false"
    >
      <!-- 使用标签页组织设置内容 -->
      <div class="settings-content">
        <el-tabs v-model="activeSettingTab" :stretch="true">
          <!-- 账户管理标签页 -->
          <el-tab-pane v-if="!isStaticMode" label="账户" name="account">
            <el-form :label-width="isMobile ? '70px' : '80px'" :class="isMobile ? 'mobile-form' : ''">
              <el-form-item label="账户管理">
                <el-button
                  type="primary"
                  :size="isMobile ? 'large' : 'default'"
                  @click="navigateToAccount"
                  class="w-full"
                >
                  <el-icon class="mr-2"><User /></el-icon>
                  管理账户信息
                </el-button>
              </el-form-item>
            </el-form>
          </el-tab-pane>

          <!-- 游戏设置标签页 -->
          <el-tab-pane label="游戏" name="game">
            <el-form :label-width="isMobile ? '70px' : '80px'" :class="isMobile ? 'mobile-form' : ''">
              <el-form-item label="背景图片">
                <SeerSelect v-model="gameSettingStore.background" class="w-full">
                  <option value="random">随机</option>
                  <option v-for="item in backgroundOptions" :key="item" :value="item">{{ item }}</option>
                </SeerSelect>
              </el-form-item>

              <el-form-item label="战斗音乐">
                <SeerSelect v-model="gameSettingStore.battleMusic" class="w-full">
                  <option value="random">随机</option>
                  <option v-for="item in musicOptions" :key="item" :value="item">{{ item }}</option>
                </SeerSelect>
              </el-form-item>

              <el-form-item label="音乐音量">
                <div
                  class="flex items-center gap-4 w-full md:flex-row"
                  :class="isMobile ? 'flex-col items-stretch gap-3' : ''"
                >
                  <el-slider
                    :show-tooltip="false"
                    v-model="gameSettingStore.musicVolume"
                    :min="0"
                    :max="100"
                    show-input
                    class="seer-slider flex-1"
                    :class="isMobile ? 'order-2' : ''"
                    :size="isMobile ? 'large' : 'default'"
                  />
                  <el-switch
                    v-model="gameSettingStore.musicMute"
                    active-text="静音"
                    :size="isMobile ? 'large' : 'default'"
                  />
                </div>
              </el-form-item>

              <el-form-item label="音效音量">
                <div
                  class="flex items-center gap-4 w-full md:flex-row"
                  :class="isMobile ? 'flex-col items-stretch gap-3' : ''"
                >
                  <el-slider
                    :show-tooltip="false"
                    v-model="gameSettingStore.soundVolume"
                    :min="0"
                    :max="100"
                    show-input
                    class="seer-slider flex-1"
                    :class="isMobile ? 'order-2' : ''"
                    :size="isMobile ? 'large' : 'default'"
                  />
                  <el-switch
                    v-model="gameSettingStore.soundMute"
                    active-text="静音"
                    :size="isMobile ? 'large' : 'default'"
                  />
                </div>
              </el-form-item>

              <el-form-item label="全局静音">
                <el-switch v-model="gameSettingStore.mute" :size="isMobile ? 'large' : 'default'" />
              </el-form-item>
              <el-form-item><DebugExport /></el-form-item>
            </el-form>
          </el-tab-pane>

          <el-tab-pane label="下载源" name="sources">
            <el-form :label-width="isMobile ? '100px' : '150px'" :class="isMobile ? 'mobile-form' : ''">
              <el-form-item label="使用镜像源">
                <el-switch v-model="packageSourcesDraft.useMirrors" aria-label="使用镜像源" />
              </el-form-item>
              <el-form-item v-if="packageSourcesDraft.useMirrors" label="npm 源" :error="packageSourcesError">
                <el-input v-model.trim="packageSourcesDraft.npmRegistry" autocomplete="url" />
              </el-form-item>
              <el-form-item v-if="isDesktop && packageSourcesDraft.useMirrors" label="npm Git 镜像">
                <el-input v-model.trim="packageSourcesDraft.githubGitMirror" autocomplete="url" />
              </el-form-item>
            </el-form>
          </el-tab-pane>

          <!-- 战斗日志设置标签页 -->
          <el-tab-pane label="日志" name="battlelog">
            <el-form :label-width="isMobile ? '70px' : '80px'" :class="isMobile ? 'mobile-form' : ''">
              <el-form-item label="日志过滤">
                <div class="w-full">
                  <!-- 快捷操作按钮 -->
                  <div class="flex gap-2 mb-3">
                    <el-button @click="gameSettingStore.resetLogTypesToDefault()" size="small" type="primary" plain>
                      默认设置
                    </el-button>
                    <el-button @click="gameSettingStore.showAllLogTypes()" size="small" type="success" plain>
                      显示全部
                    </el-button>
                    <el-button @click="gameSettingStore.hideAllLogTypes()" size="small" type="danger" plain>
                      隐藏全部
                    </el-button>
                  </div>

                  <!-- 日志类型选择 - 使用折叠面板 -->
                  <el-collapse v-model="activeLogCategories" class="log-categories-collapse">
                    <el-collapse-item
                      v-for="category in logTypeCategories"
                      :key="category.name"
                      :title="category.name"
                      :name="category.name"
                    >
                      <div class="grid grid-cols-1 gap-2 p-2" :class="isMobile ? 'grid-cols-1' : 'grid-cols-2'">
                        <el-checkbox
                          v-for="logType in category.types"
                          :key="logType"
                          :model-value="gameSettingStore.visibleLogTypes.has(logType)"
                          @change="gameSettingStore.toggleLogType(logType)"
                          :size="isMobile ? 'large' : 'default'"
                        >
                          <span class="flex items-center">
                            <span class="mr-1">{{ MESSAGE_ICONS[logType] }}</span>
                            <span class="text-sm">{{ LOG_TYPE_NAMES[logType] }}</span>
                          </span>
                        </el-checkbox>
                      </div>
                    </el-collapse-item>
                  </el-collapse>
                </div>
              </el-form-item>
            </el-form>
          </el-tab-pane>
        </el-tabs>
      </div>

      <template #footer>
        <button class="seer-btn seer-btn--reflect" @click="showEditDialog = false">取消</button>
        <button class="seer-btn seer-btn--gold" @click="handleSave">保存更改</button>
      </template>
    </SeerDialog>

    <div v-if="localStorageUnavailable" role="alert" class="bg-amber-50 text-amber-900 px-4 py-3 text-sm">
      资料尚未保存。关闭前请<router-link to="/profile">导出备份</router-link>。
    </div>
    <div v-if="profileStatus === 'blocked' && $route.name !== 'Profile'" role="alert" class="p-4 bg-amber-50">
      {{ profileFailure }} <router-link to="/profile">查看个人资料</router-link>
    </div>
    <div v-if="updateReady && $route.name !== 'Battle'" class="fixed bottom-4 right-4 z-50">
      <el-button type="primary" @click="applyUpdate">新版本可用，刷新更新</el-button>
    </div>
    <OfflineResources v-if="isStaticMode && $route.name !== 'Management'" />

    <main class="flex-1 min-h-0 overflow-auto relative">
      <router-view v-slot="{ Component }">
        <component :is="Component" class="w-full" :key="String($route.meta.viewKey ?? $route.path)" />
      </router-view>

      <div
        v-if="
          !isMobile &&
          !['Battle', 'Expedition', 'LocalBattleReportPlay', 'AuthorWorkspace', 'Management'].includes(
            String($route.name),
          )
        "
        class="fixed bottom-4 left-4 z-30 pointer-events-none"
      >
        <div class="pointer-events-auto">
          <VersionInfo />
        </div>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import DebugExport from '@/components/DebugExport.vue'
import SeerDialog from '@/components/SeerDialog.vue'
import SeerSelect from '@/components/SeerSelect.vue'
import { traceEvent, traceError, useDiagnosticSection } from '@/services/diagnostics'

import { useWebApp } from './app/webApp'
const { installPrompt, installApp } = useWebApp()

import { ref, onErrorCaptured, onMounted, computed, nextTick, watch, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { applyAppUpdate, subscribeToAppUpdate } from '@/app/registerWorker'
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'
import { useBattleClientStore } from './stores/battleClient'
import { useGameDataStore } from './stores/gameData'
import { usePlayerStore } from './stores/player'
import { usePetStorageStore } from './stores/petStorage'
import { useResourceStore } from './stores/resource'
import { useServerStateStore } from './stores/serverState'
import { useGameSettingStore } from './stores/gameSetting'
import { usePrivateRoomStore } from './stores/privateRoom'
import { useMatchmakingStore } from './stores/matchmaking'
import { BattleMessageType, type BattleState } from '@arcadia-eternity/const'
import {
  Menu,
  House,
  Edit,
  MagicStick,
  Compass,
  Box,
  User,
  Setting,
  FolderOpened,
  Reading,
  Connection,
  Grid,
  Collection,
  Brush,
  Tools,
} from '@element-plus/icons-vue'
import VersionInfo from '@/components/VersionInfo.vue'
import ConnectionStatus from '@/components/ConnectionStatus.vue'
import MediaPreloadIndicator from '@/components/MediaPreloadIndicator.vue'
import InstallProgress from '@/features/content/InstallProgress.vue'
import { automaticProgress } from '@/features/content/installProgress'
import { useConnectionSettingsStore } from '@/stores/connectionSettings'
import { autoCheckForUpdates } from '@/utils/version'
import { createAppBootstrap } from '@/app/bootstrap'
import { connectAndResumeOnlineRoom } from '@/app/onlineSession'
import { useBattleStore } from './stores/battle'
import { BattleClient, RemoteBattleSystem } from '@arcadia-eternity/client'
import { isDesktop, isStaticMode } from '@/utils/env'
import LocalServerStatus from '@/features/servers/LocalServerStatus.vue'
import { localStorageUnavailable } from '@/services/localStorage'
import { profileStatus, profileFailure, profileSwitching } from '@/services/profile'
import OfflineResources from '@/components/OfflineResources.vue'
import { readPackageSourceSettings, savePackageSources, type PackageSources } from '@/services/packageSources'

import { useAuthStore } from '@/stores/auth'
import { useManagementAccessStore } from '@/stores/managementAccess'
const managementAuth = useAuthStore()
const managementAccess = useManagementAccessStore()
function checkManagementAccess() {
  void managementAccess.check(managementAuth.serverUrl, managementAuth)
}
watch(
  [() => managementAuth.session?.token, () => managementAuth.session?.bootId, () => managementAuth.serverUrl],
  checkManagementAccess,
  { immediate: true },
)
onMounted(() => window.addEventListener('management-session-changed', checkManagementAccess))
onUnmounted(() => window.removeEventListener('management-session-changed', checkManagementAccess))
const router = useRouter()
const updateReady = ref(false)
let stopUpdateSubscription: (() => void) | undefined
const applyUpdate = () => applyAppUpdate()
onMounted(() => {
  stopUpdateSubscription = subscribeToAppUpdate(ready => {
    updateReady.value = ready
  })
})
onUnmounted(() => stopUpdateSubscription?.())
const dataStore = useGameDataStore()
const resourceStore = useResourceStore()
const playerStore = usePlayerStore()
const petStorage = usePetStorageStore()
const serverState = useServerStateStore()
const gameSettingStore = useGameSettingStore()
const battleClientStore = useBattleClientStore()
const battleStore = useBattleStore()

// Route names are static. Paths and query strings may contain credentials or local project IDs.
const pageName = () => String(router.currentRoute.value.name ?? '')
const connection = () => battleClientStore.currentState.status
useDiagnosticSection('client', () => ({
  page: pageName(),
  profile: profileStatus.value,
  connection: connection(),
  matchmaking: battleClientStore.currentState.matchmaking,
  battle: battleClientStore.currentState.battle,
}))
watch([pageName, connection], ([page, status]) => traceEvent('client', { page, status }), { immediate: true })
onErrorCaptured(error => traceError('vue', error))

const privateRoomStore = import.meta.env.VITE_STATIC_MODE === '1' ? null : usePrivateRoomStore()

watch(
  () =>
    !!privateRoomStore?.currentRoom ||
    battleClientStore.currentState.matchmaking !== 'idle' ||
    battleClientStore.currentState.battle !== 'idle',
  busy => {
    void window.arcadiaDesktop?.profile?.({ action: 'activity', busy })
  },
  { immediate: true, flush: 'sync' },
)

const matchmaking = import.meta.env.VITE_STATIC_MODE === '1' ? null : useMatchmakingStore()
watch(
  () => matchmaking?.error,
  error => {
    if (error && router.currentRoute.value.name !== 'Lobby') ElMessage.warning(error)
  },
)

// 使用 VueUse 的响应式断点检测
const breakpoints = useBreakpoints(breakpointsTailwind)
const isMobile = breakpoints.smaller('md')
const compactNavigation = breakpoints.smaller('xl') // 顶栏同时容纳导航和服务器地址
const spaciousNavigation = breakpoints.greaterOrEqual('2xl')

// 移动端菜单状态
const showMobileMenu = ref(false)
function navigationCurrent(to: string) {
  const target = to.split('?')[0]
  const path = router.currentRoute.value.path
  return path === target || (target !== '/' && path.startsWith(target + '/'))
}
const navigationItems = computed(() =>
  [
    { to: '/', label: '对战大厅', icon: House, primary: true, visible: !isStaticMode },
    { to: '/team-builder', label: '队伍编辑', icon: Edit, primary: true, visible: true },
    { to: '/local-battle', label: '人机对战', icon: MagicStick, primary: true, visible: true },
    { to: '/expedition', label: '远征', icon: Compass, primary: true, visible: true },
    { to: '/dex', label: '图鉴', icon: Reading, primary: true, visible: true },
    { to: '/storage', label: '精灵仓库', icon: Box, primary: false, visible: true },
    { to: '/local-battle-reports', label: '本地战报', icon: FolderOpened, primary: true, visible: true },
    { to: '/servers', label: '服务器', icon: Connection, primary: true, visible: true },
    { to: '/environments', label: '环境', icon: Grid, primary: true, visible: true },
    { to: '/workshop', label: '创意工坊', icon: Collection, primary: true, visible: true },
    { to: '/creation', label: '创作', icon: Brush, primary: true, visible: true },
    {
      to: '/management?target=server',
      label: '管理后台',
      icon: Tools,
      primary: true,
      visible: managementAccess.allowed,
    },
  ].filter(item => item.visible),
)

// 战斗重连事件数据类型
interface BattleReconnectData {
  roomId: string
  shouldRedirect: boolean
  battleState: string
  fullBattleState?: Record<string, unknown>
}

// 战斗重连处理器引用，用于清理
let battleReconnectHandler: ((event: CustomEvent<BattleReconnectData>) => void) | null = null

// 设置战斗重连处理器
const setupBattleReconnectHandler = () => {
  if (battleReconnectHandler) {
    return
  }

  // 使用对象来存储重定向状态
  const redirectState = { isRedirecting: false }
  const refreshRecoveredBattleRuntime = async (fullBattleState: Record<string, unknown>) => {
    if (!battleStore.installBattleSnapshot(fullBattleState as unknown as BattleState)) return

    if (fullBattleState?.status === 'Ended' || !battleStore.playerId) {
      battleStore.availableActions = []
      battleStore.waitingForResponse = false
      return
    }

    try {
      battleStore.availableActions = await battleStore.fetchAvailableSelection()
      battleStore.waitingForResponse = false
      battleStore.errorMessage = null
    } catch (error) {
      console.warn('Failed to refresh available actions after reconnect:', error)
    }

    const battleClient = battleClientStore._instance as unknown as BattleClient | null
    if (battleClient && typeof battleClient.refreshTimerSnapshotsFromServer === 'function') {
      try {
        await battleClient.refreshTimerSnapshotsFromServer()
      } catch (error) {
        console.warn('Failed to refresh timer snapshots after reconnect:', error)
      }
    }
  }

  battleReconnectHandler = async (event: CustomEvent<BattleReconnectData>) => {
    const canRestore = () => needsOnlineConnection.value && !battleStore.isOfflineBattle
    if (!canRestore()) return
    const data = event.detail
    // 使用防抖避免重复处理
    if (redirectState.isRedirecting) return
    redirectState.isRedirecting = true

    try {
      if (data.fullBattleState) {
        const restored = await privateRoomStore?.restoreServerBattle(
          data.roomId,
          data.fullBattleState as unknown as BattleState,
          canRestore,
        )
        if (restored || !canRestore()) return
        if (router.currentRoute.value.query.privateRoom === 'true')
          throw new Error('无法恢复房间对战内容，请返回房间重试')
        if (router.currentRoute.value.path === '/battle') {
          // 如果已经在战斗页面，复用现有的battleInterface或创建新的
          if (battleStore.battleInterface) {
            // 复用现有接口，只更新状态
            await refreshRecoveredBattleRuntime(data.fullBattleState)
          } else {
            // 没有现有接口，创建新的
            const battleInterface = new RemoteBattleSystem(battleClientStore._instance as unknown as BattleClient)
            await battleStore.initBattleWithState(
              battleInterface,
              battleClientStore.playerId,
              data.fullBattleState as unknown as BattleState,
            )
          }
        } else {
          // 不在战斗页面，检查是否有现有的battle接口
          if (battleStore.battleInterface) {
            // 复用现有接口，只更新状态
            await refreshRecoveredBattleRuntime(data.fullBattleState)
          } else {
            // 没有现有接口，创建新的
            const battleInterface = new RemoteBattleSystem(battleClientStore._instance as unknown as BattleClient)
            await battleStore.initBattleWithState(
              battleInterface,
              battleClientStore.playerId,
              data.fullBattleState as unknown as BattleState,
            )
          }
          await router.push('/battle')
        }
      } else {
        console.warn('🔄 Server did not provide battle state')
        ElMessage.info('战斗状态异常，无法跳转到战斗页面')
      }
    } catch (error) {
      console.error('🔄 Router push failed:', error)
      ElMessage.error('跳转到战斗页面失败')
    } finally {
      setTimeout(() => {
        redirectState.isRedirecting = false
      }, 1000)
    }
  }

  window.addEventListener('battleReconnect', battleReconnectHandler as EventListener)
}

// 监听移动端状态变化，当切换到桌面端时自动关闭移动端菜单
watch(isMobile, newIsMobile => {
  if (!newIsMobile) {
    showMobileMenu.value = false
  }
})

// 房间按钮点击处理
const handleRoomButtonClick = () => {
  if (privateRoomStore?.currentRoom) {
    const roomCode = privateRoomStore.currentRoom.config.roomCode
    router.push(`/room/${roomCode}`)
  }
}

const handleServerSessionInvalidated = (event: Event) => {
  const reason = (event as CustomEvent<{ reason: string }>).detail.reason
  const wasOnlineBattle = !!privateRoomStore?.currentRoom || router.currentRoute.value.query.privateRoom === 'true'
  privateRoomStore?.cleanup()
  battleClientStore.resetState()
  if (battleStore.isOfflineBattle) return
  if (wasOnlineBattle) void battleStore.resetBattleWithoutSurrender()
  ElMessage.warning(reason)
  if (router.currentRoute.value.path.startsWith('/room/') || wasOnlineBattle) void router.replace('/')
}

const connectionSettings = useConnectionSettingsStore()
const localInitializationComplete = ref(false)
const needsOnlineConnection = computed(() => {
  const route = router.currentRoute.value
  return (
    !isStaticMode &&
    (route.meta.requiresServer === true || (route.name === 'Battle' && route.query.privateRoom === 'true'))
  )
})
let onlineConnection: Promise<void> | null = null

async function connectOnlineRoute() {
  if (
    !privateRoomStore ||
    profileSwitching.value ||
    profileStatus.value === 'blocked' ||
    !localInitializationComplete.value ||
    !needsOnlineConnection.value ||
    onlineConnection
  )
    return
  onlineConnection = connectAndResumeOnlineRoom({
    allowConnect: () => connectionSettings.shouldAutoConnect,
    isConnected: () => battleClientStore.isConnected,
    isOnlineRoute: () => needsOnlineConnection.value,
    connect: () => battleClientStore.connect(),
    checkCurrentRoom: () => privateRoomStore.checkCurrentRoom(() => needsOnlineConnection.value),
    resumeActiveBattle: () => privateRoomStore.resumeActiveBattle(undefined, () => needsOnlineConnection.value),
  })
  try {
    await onlineConnection
  } catch (error) {
    if (needsOnlineConnection.value) console.warn('Online connection unavailable:', error)
  } finally {
    onlineConnection = null
  }
}

watch(
  [localInitializationComplete, needsOnlineConnection, () => connectionSettings.shouldAutoConnect],
  () => void connectOnlineRoute(),
)
// Manual connections also restore the room, even when automatic connection is disabled.
watch(
  () => battleClientStore.isConnected,
  connected => {
    if (connected) void connectOnlineRoute()
  },
)

// Local data and identity are ready independently of the optional room server.
onMounted(async () => {
  window.addEventListener('server-session-invalidated', handleServerSessionInvalidated)
  try {
    const bootstrap = createAppBootstrap()

    bootstrap.register({
      name: 'pet-storage',
      phase: 'pre-init',
      run: () => {
        petStorage.loadFromLocal()
      },
    })
    bootstrap.register({
      name: 'game-data',
      phase: 'network-ready',
      order: 2,
      run: async () => {
        await Promise.all([resourceStore.whenReady(), dataStore.whenReady()])
      },
    })
    bootstrap.register({
      name: 'player-identity',
      phase: 'identity-ready',
      run: async () => {
        await playerStore.initializePlayer()
        if (!playerStore.id) {
          throw new Error('PLAYER_ID_INITIALIZATION_FAILED')
        }
      },
    })
    bootstrap.register({
      name: 'battle-client-init',
      phase: 'network-ready',
      order: 1,
      run: async () => {
        if (isStaticMode) return
        await nextTick()
        battleClientStore.initialize()
        setupBattleReconnectHandler()
        void router
          .isReady()
          .then(() => {
            if (
              !localInitializationComplete.value &&
              needsOnlineConnection.value &&
              connectionSettings.shouldAutoConnect &&
              !profileSwitching.value &&
              profileStatus.value !== 'blocked'
            )
              return battleClientStore.connect()
          })
          .catch(error => console.warn('Online connection unavailable:', error))
      },
    })
    bootstrap.register({
      name: 'update-check',
      phase: 'post-init',
      critical: false,
      run: () => {
        setTimeout(() => {
          autoCheckForUpdates()
        }, 3000)
      },
    })

    await bootstrap.runAll()
    battleClientStore.markInitComplete()
    localInitializationComplete.value = true
  } catch (err) {
    console.error('Initialization error:', err)
    battleClientStore.markInitComplete()
    ElMessage.error('初始化失败，请刷新页面重试')
  }
})

// 清理事件监听器
onUnmounted(() => {
  window.removeEventListener('server-session-invalidated', handleServerSessionInvalidated)
  if (battleReconnectHandler) {
    window.removeEventListener('battleReconnect', battleReconnectHandler as EventListener)
    battleReconnectHandler = null
  }
})

const backgroundOptions = computed(() => {
  return resourceStore.loaded ? resourceStore.background.allIds.filter(id => id !== 'random') : []
})

const musicOptions = computed(() => {
  return resourceStore.loaded ? resourceStore.music.allIds.filter(id => id !== 'random') : []
})

const showEditDialog = ref(false)
const packageSourcesDraft = ref<PackageSources>(readPackageSourceSettings())
const packageSourcesError = ref('')
watch(showEditDialog, visible => {
  if (visible) {
    packageSourcesDraft.value = readPackageSourceSettings()
    packageSourcesError.value = ''
  }
})

const activeSettingTab = ref('game') // 默认显示游戏设置标签页
const activeLogCategories = ref(['战斗流程', '技能相关']) // 默认展开前两个分类

// 处理保存
const handleSave = () => {
  try {
    savePackageSources(packageSourcesDraft.value)
    packageSourcesError.value = ''
  } catch (error) {
    packageSourcesError.value = error instanceof Error ? error.message : '下载源无效'
    activeSettingTab.value = 'sources'
    return
  }
  showEditDialog.value = false
  ElMessage.success('设置已保存')
}

// 导航到账户页面
const navigateToAccount = () => {
  showEditDialog.value = false
  router.push('/account')
}

// 日志类型图标映射
const MESSAGE_ICONS: Record<BattleMessageType, string> = {
  [BattleMessageType.Damage]: '💥',
  [BattleMessageType.Heal]: '💚',
  [BattleMessageType.SkillUse]: '🎯',
  [BattleMessageType.PetDefeated]: '💀',
  [BattleMessageType.MarkApply]: '🔖',
  [BattleMessageType.MarkDestroy]: '❌',
  [BattleMessageType.MarkExpire]: '⌛',
  [BattleMessageType.MarkUpdate]: '🔄',
  [BattleMessageType.PetSwitch]: '🔄',
  [BattleMessageType.RageChange]: '🔥',
  [BattleMessageType.StatChange]: '📈',
  [BattleMessageType.BattleEnd]: '🏆',
  [BattleMessageType.BattleStart]: '⚔️',
  [BattleMessageType.Info]: 'ℹ️',
  [BattleMessageType.TurnAction]: '📢',
  [BattleMessageType.TurnStart]: '🔄',
  [BattleMessageType.PetRevive]: '💚',
  [BattleMessageType.SkillMiss]: '❌',
  [BattleMessageType.ForcedSwitch]: '🔄',
  [BattleMessageType.FaintSwitch]: '🎁',
  [BattleMessageType.HpChange]: '❤️',
  [BattleMessageType.SkillUseFail]: '❌',
  [BattleMessageType.DamageFail]: '❌',
  [BattleMessageType.HealFail]: '❌',
  [BattleMessageType.EffectApply]: '✨',
  [BattleMessageType.EffectApplyFail]: '❌',
  [BattleMessageType.InvalidAction]: '🚫',
  [BattleMessageType.Error]: '❌',
  [BattleMessageType.TurnEnd]: '⏹️',
  [BattleMessageType.SkillUseEnd]: '⏹️',
  [BattleMessageType.Transform]: '',
  [BattleMessageType.TransformEnd]: '',
  [BattleMessageType.TeamSelectionStart]: '',
  [BattleMessageType.TeamSelectionComplete]: '',
}

// 日志类型中文名称映射
const LOG_TYPE_NAMES: Record<BattleMessageType, string> = {
  [BattleMessageType.BattleStart]: '战斗开始',
  [BattleMessageType.BattleEnd]: '战斗结束',
  [BattleMessageType.TurnStart]: '回合开始',
  [BattleMessageType.TurnEnd]: '回合结束',
  [BattleMessageType.SkillUse]: '技能使用',
  [BattleMessageType.SkillMiss]: '技能未命中',
  [BattleMessageType.SkillUseFail]: '技能使用失败',
  [BattleMessageType.SkillUseEnd]: '技能使用结束',
  [BattleMessageType.Damage]: '伤害',
  [BattleMessageType.DamageFail]: '伤害失败',
  [BattleMessageType.Heal]: '治疗',
  [BattleMessageType.HealFail]: '治疗失败',
  [BattleMessageType.PetSwitch]: '精灵切换',
  [BattleMessageType.PetDefeated]: '精灵倒下',
  [BattleMessageType.PetRevive]: '精灵复活',
  [BattleMessageType.ForcedSwitch]: '强制切换',
  [BattleMessageType.FaintSwitch]: '击倒奖励切换',
  [BattleMessageType.MarkApply]: '印记施加',
  [BattleMessageType.MarkDestroy]: '印记销毁',
  [BattleMessageType.MarkExpire]: '印记过期',
  [BattleMessageType.MarkUpdate]: '印记更新',
  [BattleMessageType.RageChange]: '怒气变化',
  [BattleMessageType.StatChange]: '属性变化',
  [BattleMessageType.HpChange]: 'HP变化',
  [BattleMessageType.EffectApply]: '效果触发',
  [BattleMessageType.EffectApplyFail]: '效果触发失败',
  [BattleMessageType.TurnAction]: '回合行动',
  [BattleMessageType.InvalidAction]: '无效操作',
  [BattleMessageType.Info]: '信息',
  [BattleMessageType.Error]: '错误',
  [BattleMessageType.Transform]: '变身',
  [BattleMessageType.TransformEnd]: '变身结束',
  [BattleMessageType.TeamSelectionStart]: '选择队伍',
  [BattleMessageType.TeamSelectionComplete]: '选择队伍完成',
}

// 日志类型分类
const logTypeCategories = computed(() => [
  {
    name: '战斗流程',
    types: [
      BattleMessageType.BattleStart,
      BattleMessageType.BattleEnd,
      BattleMessageType.TurnStart,
      BattleMessageType.TurnEnd,
    ],
  },
  {
    name: '技能相关',
    types: [
      BattleMessageType.SkillUse,
      BattleMessageType.SkillMiss,
      BattleMessageType.SkillUseFail,
      BattleMessageType.SkillUseEnd,
    ],
  },
  {
    name: '战斗事件',
    types: [BattleMessageType.Damage, BattleMessageType.DamageFail, BattleMessageType.Heal, BattleMessageType.HealFail],
  },
  {
    name: '精灵相关',
    types: [
      BattleMessageType.PetSwitch,
      BattleMessageType.PetDefeated,
      BattleMessageType.PetRevive,
      BattleMessageType.ForcedSwitch,
      BattleMessageType.FaintSwitch,
    ],
  },
  {
    name: '印记相关',
    types: [
      BattleMessageType.MarkApply,
      BattleMessageType.MarkDestroy,
      BattleMessageType.MarkExpire,
      BattleMessageType.MarkUpdate,
    ],
  },
  {
    name: '其他',
    types: [
      BattleMessageType.RageChange,
      BattleMessageType.StatChange,
      BattleMessageType.HpChange,
      BattleMessageType.EffectApply,
      BattleMessageType.EffectApplyFail,
      BattleMessageType.TurnAction,
      BattleMessageType.InvalidAction,
      BattleMessageType.Info,
      BattleMessageType.Error,
    ],
  },
])
</script>

<style>
@import 'tailwindcss';
html,
body,
#app {
  margin: 0px;
  padding: 0px;
  width: 100%;
  box-sizing: border-box;
  /* 完全禁用双指缩放和双击缩放，只允许垂直滚动 */
  touch-action: pan-y;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  -khtml-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  user-select: none;
  /* 禁用iOS Safari的双击缩放和自动缩放 */
  -webkit-text-size-adjust: 100%;
  -ms-text-size-adjust: 100%;
  /* 额外的缩放控制 */
  zoom: 1;
}

* {
  box-sizing: border-box;
  /* 确保所有元素都禁用缩放 */
  touch-action: inherit;
}

/* 全局禁用双指缩放和双击缩放 */
*,
*::before,
*::after {
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}

/* 对于交互元素，禁用双击缩放但保留点击功能 */
button,
input,
select,
textarea,
a,
.el-button,
.el-input,
.el-select,
.touch-manipulation {
  touch-action: manipulation;
}

/* 对于可滚动区域，只允许垂直滚动 */
.overflow-auto,
.el-scrollbar,
.el-dialog__body,
.el-drawer__body {
  touch-action: pan-y;
}

/* 确保页面内容可以正常滚动 */
html {
  height: 100%;
  overflow: auto;
}

body {
  height: 100%;
  overflow: auto;
}

#app {
  height: 100%;
  overflow: visible;
}

/* 修复可能的滚动问题 */
.overflow-auto {
  -webkit-overflow-scrolling: touch;
}

/* 确保主容器不会阻止滚动 */
main {
  overflow: auto !important;
  position: relative !important;
}

/* Only the application navigation owns the sticky header layer. */
.site-navigation {
  position: sticky !important;
  top: 0 !important;
  z-index: 40 !important;
}

/* 确保页面布局正确 */
.h-screen {
  height: 100vh !important;
  height: 100dvh !important; /* 动态视口高度，更适合移动端 */
}

/* Element Plus 深度选择器样式 - 移动端优化 */
@media (max-width: 767px) {
  /* 确保移动端菜单在小屏幕上正常显示 */
  .el-drawer {
    max-width: 85vw !important;
  }

  /* 移动端表单优化 */
  .mobile-form .el-form-item {
    margin-bottom: 20px !important;
  }

  .mobile-form .el-form-item__label {
    line-height: 1.4 !important;
    padding-bottom: 8px !important;
  }
}

/* 触摸设备优化 */
@media (hover: none) and (pointer: coarse) {
  .mobile-menu-btn,
  .mobile-menu-close,
  .mobile-menu-item {
    min-height: 44px; /* iOS 推荐的最小触摸目标 */
  }

  .mobile-user-btn {
    min-height: 36px;
    min-width: 36px;
  }
}

/* 日志分类折叠面板样式 */
.log-categories-collapse {
  border: none !important;
}

.log-categories-collapse .el-collapse-item {
  margin-bottom: 8px !important;
  border: 1px solid var(--el-border-color-light) !important;
  border-radius: 8px !important;
  overflow: hidden !important;
}

.log-categories-collapse .el-collapse-item__header {
  background-color: var(--el-fill-color-extra-light) !important;
  border: none !important;
  padding: 12px 16px !important;
  font-weight: 500 !important;
  font-size: 14px !important;
}

.log-categories-collapse .el-collapse-item__content {
  padding: 8px 16px 16px 16px !important;
  border: none !important;
  background-color: var(--el-bg-color) !important;
}

.log-categories-collapse .el-collapse-item__arrow {
  margin-right: 8px !important;
}
</style>

<style scoped>
.automatic-install {
  position: fixed;
  z-index: 41;
  inset-block-start: calc(var(--site-navigation-height) + 8px);
  inset-inline-end: 12px;
  inline-size: min(300px, calc(100vw - 24px));
  padding-inline: 14px;
  background: var(--el-bg-color, white);
  border: 1px solid var(--el-border-color-light, #ddd);
  border-radius: 8px;
  box-shadow: var(--el-box-shadow-light);
  pointer-events: none;
  animation: show-install 0.15s 0.45s backwards;
}
@keyframes show-install {
  from {
    opacity: 0;
  }
}

@media (max-width: 399px) {
  .compact-navigation-actions :deep(.connection-label) {
    max-width: 4rem;
  }
}
</style>
