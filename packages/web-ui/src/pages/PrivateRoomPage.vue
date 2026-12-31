<template>
  <div class="private-room-container seer-ui seer-controls">
    <!-- 加载状态 -->
    <div v-if="privateRoomStore.isLoading" class="loading-container">
      <el-icon class="is-loading"><Loading /></el-icon>
      <p>加载中...</p>
    </div>

    <!-- 错误状态 -->
    <el-alert
      v-if="privateRoomStore.error"
      :title="privateRoomStore.error"
      type="error"
      show-icon
      :closable="false"
      class="error-alert"
    />

    <!-- 房间内容 -->
    <div
      v-if="privateRoomStore.currentRoom && !privateRoomStore.isLoading"
      class="room-content seer-window seer-window--metal"
    >
      <!-- 房间头部信息 -->
      <div class="room-header">
        <div class="room-title">
          <h1>房间 {{ privateRoomStore.currentRoom.config.roomCode }}</h1>
          <div class="room-status">
            <el-tag :type="getStatusTagType(privateRoomStore.currentRoom.status)">
              {{ getStatusText(privateRoomStore.currentRoom.status) }}
            </el-tag>
          </div>
        </div>

        <!-- 战斗结果显示 -->
        <div v-if="privateRoomStore.currentRoom.lastBattleResult" class="battle-result">
          <strong v-if="privateRoomStore.currentRoom.lastBattleResult.winner" class="winner">
            🏆 胜利者: {{ getPlayerName(privateRoomStore.currentRoom.lastBattleResult.winner) }}
          </strong>
          <strong v-else-if="privateRoomStore.currentRoom.lastBattleResult.reason === 'environment_runtime_failed'"
            >本场对战中止</strong
          >
          <strong v-else class="draw">🤝 平局</strong>
          <span
            v-if="privateRoomStore.currentRoom.lastBattleResult.reason !== 'environment_runtime_failed'"
            class="result-reason"
            >{{ privateRoomStore.currentRoom.lastBattleResult.reason }}</span
          >
          <span class="result-time">{{ formatTime(privateRoomStore.currentRoom.lastBattleResult.endedAt) }}</span>
        </div>

        <div class="room-info">
          <el-tag>{{
            privateRoomStore.currentRoom.config.battleMode === 'p2p' ? '房主运行对战' : '服务器对战'
          }}</el-tag>
          <el-tag
            v-if="
              (
                privateRoomStore.currentRoom.personalEnvironment?.rules ??
                privateRoomStore.currentRoom.environment?.rules
              )?.mechanics?.format === 'doubles'
            "
            >双打</el-tag
          >
          <span v-if="privateRoomStore.currentRoom.environment" class="text-sm">
            环境版本
            <code>{{
              (
                privateRoomStore.currentRoom.environment.gameplayRevision ?? privateRoomStore.currentRoom.environment.id
              ).slice(0, 12)
            }}</code>
            · 击破奖励换宠{{ privateRoomStore.currentRoom.config.allowFaintSwitch === false ? '关闭' : '开启' }}
          </span>
          <el-tag type="info">房主: {{ getHostPlayerName() }}</el-tag>
          <el-tag v-if="privateRoomStore.currentRoom.environment" type="info" data-testid="room-environment">
            环境：{{ roomEnvironmentLabel(privateRoomStore.currentRoom.environment) }}
          </el-tag>
        </div>
        <div class="room-actions">
          <button class="seer-tab" @click="copyRoomCode">复制房间码</button>
          <button class="seer-tab" @click="copyRoomLink">复制链接</button>
          <!-- 房主配置按钮 -->
          <SeerButton
            v-if="privateRoomStore.isHost && roomWaiting"
            variant="reflect"
            @click="openRoomConfigDialog"
          >
            房间设置
          </SeerButton>
        </div>
      </div>

      <PersonalEnvironmentPicker
        v-if="privateRoomStore.currentRoom.personalEnvironment"
        :expected="privateRoomStore.currentRoom.personalEnvironment"
        :share="privateRoomStore.currentRoom.environmentShare"
        :from-relay="
          privateRoomStore.currentRoom.environmentShare?.relay && !privateRoomStore.isHost && privateRoomStore.isPlayer
            ? privateRoomStore.fetchRelayedEnvironment
            : undefined
        "
        :from-host="
          supportsRoomDirectTransfer &&
          privateRoomStore.currentRoom.environmentShare?.direct &&
          !privateRoomStore.isHost &&
          privateRoomStore.isPlayer
            ? privateRoomStore.fetchRoomEnvironment
            : undefined
        "
        :prepared="privateRoomStore.personalEnvironment"
        :disabled="privateRoomStore.currentRoom.status === 'started' || privateRoomStore.isLoading"
        @prepared="acceptPersonalEnvironment"
        @error="message => ElMessage.error(message)"
      />

      <!-- Combined Players and Spectators Section -->
      <div class="participants-section">
        <!-- Players Section -->
        <div class="players-column">
          <div class="players-section seer-scan">
            <h3 class="seer-section-label">
              玩家 ({{ privateRoomStore.players.length }}/{{ privateRoomStore.currentRoom.config.maxPlayers }})
            </h3>

            <div class="player-slots">
              <div v-for="player in privateRoomStore.players" :key="player.playerId" class="player-slot filled">
                <PlayerCard
                  :player="player"
                  :isHost="player.playerId === privateRoomStore.currentRoom.config.hostPlayerId"
                  :isReady="player.isReady"
                  :isCurrentPlayer="player.playerId === battleClientStore.playerId"
                  :canTransferHost="
                    privateRoomStore.isHost &&
                    roomWaiting &&
                    player.playerId !== privateRoomStore.currentRoom.config.hostPlayerId
                  "
                  :canKick="
                    privateRoomStore.isHost &&
                    roomWaiting &&
                    player.playerId !== privateRoomStore.currentRoom.config.hostPlayerId &&
                    player.playerId !== battleClientStore.playerId
                  "
                  :isLoading="privateRoomStore.isLoading"
                  @transferHost="transferHost"
                  @kickPlayer="kickPlayer"
                />
              </div>

              <div
                v-for="i in privateRoomStore.currentRoom.config.maxPlayers - privateRoomStore.players.length"
                :key="`empty-${i}`"
                class="player-slot empty"
              >
                <div class="waiting-indicator">
                  <el-icon><User /></el-icon>
                  <span>等待玩家加入...</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Spectators Section -->
        <div v-if="!privateRoomStore.isP2PBattle" class="spectators-column">
          <div class="spectators-section seer-inset">
            <h3 class="seer-section-label">观战者 ({{ privateRoomStore.spectators.length }})</h3>

            <div v-if="privateRoomStore.spectators.length > 0" class="spectator-list">
              <div v-for="spectator in privateRoomStore.spectators" :key="spectator.playerId" class="spectator-item">
                <!-- 房主操作按钮 - 右上角 -->
                <div
                  v-if="
                    privateRoomStore.isHost &&
                    roomWaiting &&
                    spectator.playerId !== privateRoomStore.currentRoom?.config.hostPlayerId &&
                    spectator.playerId !== battleClientStore.playerId
                  "
                  class="spectator-actions-corner"
                >
                  <el-dropdown popper-class="seer-menu" trigger="click" placement="bottom-end">
                    <button class="seer-tab" aria-label="成员操作">
                      <el-icon><MoreFilled /></el-icon>
                    </button>
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item @click="transferHost(spectator.playerId)">
                          <el-icon><Star /></el-icon>
                          转移房主
                        </el-dropdown-item>
                        <el-dropdown-item @click="kickPlayer(spectator.playerId)" class="danger-item">
                          <el-icon><Close /></el-icon>
                          踢出房间
                        </el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>

                <div class="spectator-info">
                  <el-avatar :size="32">{{ spectator.playerName.charAt(0) }}</el-avatar>
                  <div class="spectator-details">
                    <div class="spectator-name-row">
                      <span class="spectator-name">{{ spectator.playerName }}</span>
                      <el-tag
                        v-if="spectator.playerId === privateRoomStore.currentRoom?.config.hostPlayerId"
                        type="warning"
                        size="small"
                        >房主</el-tag
                      >
                      <el-tag v-if="spectator.playerId === battleClientStore.playerId" type="primary" size="small"
                        >我</el-tag
                      >
                    </div>
                    <div class="spectator-meta">
                      <span class="join-time">{{ formatTime(spectator.joinedAt) }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div v-else class="no-spectators">
              <p>暂无观战者</p>
            </div>
          </div>
        </div>
      </div>

      <!-- 队伍选择区域 -->
      <div v-if="privateRoomStore.isPlayer && roomWaiting" class="team-selection-section">
        <p v-if="privateRoomStore.poolIssue" role="status">{{ privateRoomStore.poolIssue }}</p>
        <TeamSelector
          v-if="!privateRoomStore.randomTeams"
          v-model="selectedTeam"
          :room-code="roomCode"
          data-testid="room-team-selector"
          @update:is-valid="selectedTeamValid = $event"
          @update:validation-errors="teamValidationErrors = $event"
        />
      </div>

      <!-- 房间控制 -->
      <div class="seer-command-deck">
        <!-- 房主控制按钮 -->
        <template v-if="privateRoomStore.isHost">
          <!-- 等待状态：可以开始战斗 -->
          <button
            v-if="roomWaiting && privateRoomStore.canStartBattle"
            class="seer-btn seer-btn--hero"
            data-testid="start-battle-button"
            :disabled="privateRoomStore.isLoading || (privateRoomStore.isPlayer && !isTeamValid)"
            @click="startBattle"
          >
            开始对战
          </button>

          <!-- 等待状态：等待玩家准备或选择队伍 -->
          <button v-else-if="roomWaiting" class="seer-btn seer-btn--hero" disabled>
            {{ getStartBattleDisabledReason() }}
          </button>
        </template>

        <!-- 观战/战斗中 状态 -->
        <SeerButton
          v-if="privateRoomStore.isBattleInProgress && privateRoomStore.isSpectator && !privateRoomStore.isP2PBattle"
          variant="reflect"
          @click="joinSpectate"
        >
          进入观战
        </SeerButton>
        <button v-else-if="privateRoomStore.isBattleInProgress" class="seer-btn seer-btn--clear" disabled>
          战斗进行中
        </button>

        <!-- 玩家准备按钮 -->
        <button
          v-if="!privateRoomStore.isHost && privateRoomStore.isPlayer && roomWaiting"
          class="seer-btn"
          :class="privateRoomStore.myReadyStatus ? 'seer-btn--reflect' : 'seer-btn--hero'"
          data-testid="toggle-ready-button"
          :disabled="privateRoomStore.isLoading || (!privateRoomStore.myReadyStatus && !isTeamValid)"
          @click="toggleReady"
        >
          {{ privateRoomStore.myReadyStatus ? '取消准备' : '准备' }}
        </button>

        <!-- 角色转换按钮 -->
        <template v-if="roomWaiting && !privateRoomStore.isP2PBattle">
          <!-- 玩家转观战者 -->
          <button
            v-if="privateRoomStore.isPlayer"
            class="seer-btn seer-btn--clear"
            :disabled="privateRoomStore.isLoading"
            @click="switchToSpectator()"
          >
            转为观战者
          </button>

          <!-- 观战者转玩家 -->
          <SeerButton
            v-if="privateRoomStore.isSpectator && privateRoomStore.players.length < 2"
            variant="reflect"
            :disabled="privateRoomStore.isLoading"
            @click="confirmSwitchToPlayer"
          >
            转为玩家
          </SeerButton>
        </template>

        <!-- 离开房间按钮 -->
        <button class="seer-btn seer-btn--clear" :disabled="privateRoomStore.isLoading" @click="leaveRoom">
          离开房间
        </button>
      </div>
    </div>

    <!-- 房间配置对话框 -->
    <SeerDialog v-if="showRoomConfigDialog" title="房间设置" @close="showRoomConfigDialog = false">
      <el-form :model="privateRoomStore.roomConfigForm" label-position="top">
        <RoomBattleOptions
          v-model="battleMode"
          v-model:transport="privateRoomStore.roomConfigForm.p2pTransport"
          :peer-only="privateRoomStore.currentRoom?.environment?.executionPolicy === 'peer'"
          :server-only="
            privateRoomStore.spectators.length > 0 || !privateRoomStore.currentRoom?.environment?.peerRevision
          "
        />

        <!-- 房间隐私设置 -->
        <el-form-item label="房间类型">
          <div class="seer-choices" role="radiogroup" aria-label="房间类型">
            <label class="seer-tab seer-tab--gold">
              <input v-model="privateRoomStore.roomConfigForm.isPrivate" type="radio" name="privacy" :value="false" />
              公开房间
            </label>
            <label class="seer-tab seer-tab--gold">
              <input v-model="privateRoomStore.roomConfigForm.isPrivate" type="radio" name="privacy" :value="true" />
              私密房间
            </label>
          </div>
        </el-form-item>

        <el-form-item v-if="privateRoomStore.roomConfigForm.isPrivate" label="房间密码">
          <el-input class="seer-textbox"
            v-model="privateRoomStore.roomConfigForm.password"
            type="password"
            placeholder="设置房间密码"
            show-password
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <SeerButton variant="reflect" @click="showRoomConfigDialog = false">取消</SeerButton>
        <SeerButton
          variant="reflect" tone="gold"
          :disabled="privateRoomStore.isLoading"
          :aria-busy="privateRoomStore.isLoading"
          @click="saveRoomConfig"
        >
          <el-icon v-if="privateRoomStore.isLoading" class="is-loading"><Loading /></el-icon>
          保存设置
        </SeerButton>
      </template>
    </SeerDialog>
  </div>
</template>

<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import SeerDialog from '@/components/SeerDialog.vue'
import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue'
import PersonalEnvironmentPicker from '@/features/content/PersonalEnvironmentPicker.vue'
import type { PreparedPersonalEnvironment } from '@/services/personalEnvironment'
import { useRoute, useRouter } from 'vue-router'
import { usePrivateRoomStore } from '@/stores/privateRoom'
import { usePlayerStore } from '@/stores/player'
import { useBattleClientStore } from '@/stores/battleClient'
import { useAuthStore } from '@/stores/auth'
import { User, Loading, MoreFilled, Star, Close } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { PetSchemaType } from '@arcadia-eternity/schema'
import PlayerCard from '@/components/PlayerCard.vue'
import TeamSelector from '@/components/TeamSelector.vue'
import RoomBattleOptions from '@/components/RoomBattleOptions.vue'
import { roomEnvironmentLabel } from '@/services/serverEnvironmentPolicy'
import type { UpdatePrivateRoomConfigRequest } from '@arcadia-eternity/protocol'

const route = useRoute()
const router = useRouter()
const supportsRoomDirectTransfer = typeof RTCPeerConnection !== 'undefined'
const privateRoomStore = usePrivateRoomStore()
async function acceptPersonalEnvironment(value: PreparedPersonalEnvironment) {
  try {
    await privateRoomStore.setPersonalEnvironment(value)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '环境准备失败')
  }
}
const playerStore = usePlayerStore()
const battleClientStore = useBattleClientStore()
const authStore = useAuthStore()
let pageDisposed = false
const canJoinRoom = () => !pageDisposed && !authStore.invalidationReason

const roomCode = route.params.roomCode as string

type TeamWithPets = { id?: string; name: string; pets: unknown[]; ruleSetId?: string }
const selectedTeam = computed<TeamWithPets | null>({
  get: () =>
    privateRoomStore.selectedTeamName
      ? {
          id: privateRoomStore.selectedTeamId,
          name: privateRoomStore.selectedTeamName,
          pets: privateRoomStore.selectedTeam,
        }
      : null,
  set: team => privateRoomStore.updateSelectedTeam((team?.pets ?? []) as PetSchemaType[], team?.name, team?.id),
})
const selectedTeamValid = ref(false)
const isTeamValid = computed(() =>
  privateRoomStore.randomTeams ? !privateRoomStore.poolIssue : selectedTeamValid.value,
)
const teamValidationErrors = ref<string[]>([])

const showRoomConfigDialog = ref(false)
const battleMode = ref<'server' | 'p2p'>('server')
const roomWaiting = computed(
  () => privateRoomStore.currentRoom?.status === 'waiting' || privateRoomStore.currentRoom?.status === 'ready',
)

const getHostPlayerName = (): string => {
  if (!privateRoomStore.currentRoom) return ''
  const hostPlayerId = privateRoomStore.currentRoom.config.hostPlayerId

  // 先在玩家中查找
  const hostPlayer = privateRoomStore.players.find(p => p.playerId === hostPlayerId)
  if (hostPlayer) {
    return hostPlayer.playerName
  }

  // 再在观战者中查找
  const hostSpectator = privateRoomStore.spectators.find(s => s.playerId === hostPlayerId)
  if (hostSpectator) {
    return `${hostSpectator.playerName} (观战)`
  }

  return '未知'
}

const getStatusText = (status: string): string => {
  switch (status) {
    case 'waiting':
      return '等待中'
    case 'ready':
      return '准备就绪'
    case 'started':
      return '战斗中'
    case 'ended':
      return '已结束'
    default:
      return status
  }
}

const getStatusTagType = (status: string): 'primary' | 'success' | 'warning' | 'info' | 'danger' => {
  switch (status) {
    case 'waiting':
      return 'info'
    case 'ready':
      return 'success'
    case 'started':
      return 'warning'
    case 'ended':
      return 'danger'
    default:
      return 'info'
  }
}

const getPlayerName = (playerId: string): string => {
  const player = privateRoomStore.players.find(p => p.playerId === playerId)
  return player?.playerName || playerId
}

const formatTime = (timestamp: number): string => {
  const date = new Date(timestamp)
  return date.toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const getStartBattleDisabledReason = (): string => {
  if (!privateRoomStore.currentRoom) return '房间信息加载中'

  if (privateRoomStore.players.length < 2) {
    return '等待玩家加入'
  }

  if (privateRoomStore.poolIssue) return privateRoomStore.poolIssue

  // 如果房主是玩家且没有选择队伍
  if (!privateRoomStore.randomTeams && privateRoomStore.isPlayer && !selectedTeam.value) {
    return '请先选择队伍'
  }

  if (privateRoomStore.isPlayer && !isTeamValid.value) {
    return teamValidationErrors.value[0] || '队伍不符合规则'
  }

  // 检查非房主玩家是否都已准备
  const nonHostPlayers = privateRoomStore.players.filter(
    p => p.playerId !== privateRoomStore.currentRoom?.config.hostPlayerId,
  )
  const unreadyPlayers = nonHostPlayers.filter(p => !p.isReady)

  if (unreadyPlayers.length > 0) {
    return '等待玩家准备'
  }

  return '可以开始战斗'
}

// 方法
const copyRoomCode = async () => {
  try {
    await navigator.clipboard.writeText(roomCode)
    ElMessage.success('房间码已复制到剪贴板')
  } catch {
    ElMessage.error('复制失败，请手动复制房间码')
  }
}

const copyRoomLink = async () => {
  try {
    const roomUrl = `${window.location.origin}/room/${roomCode}`
    await navigator.clipboard.writeText(roomUrl)
    ElMessage.success('房间链接已复制到剪贴板')
  } catch {
    ElMessage.error('复制失败，请手动复制房间链接')
  }
}

const toggleReady = async () => {
  if (!privateRoomStore.myReadyStatus && !isTeamValid.value) return
  try {
    await privateRoomStore.toggleReady()
    ElMessage.success(privateRoomStore.myReadyStatus ? '已准备' : '已取消准备')
  } catch (error: unknown) {
    ElMessage.error('操作失败: ' + (error as Error).message)
  }
}

const startBattle = async () => {
  if (privateRoomStore.isPlayer && !isTeamValid.value) return
  try {
    await privateRoomStore.startBattle()
    ElMessage.success('战斗已开始')
  } catch (error: unknown) {
    ElMessage.error('开始战斗失败: ' + (error as Error).message)
  }
}

const joinSpectate = async () => {
  try {
    await privateRoomStore.joinSpectateBattle()
    ElMessage.success('正在进入观战...')
  } catch (error: unknown) {
    ElMessage.error('进入观战失败: ' + (error as Error).message)
  }
}

// 队伍选择相关方法

const leaveRoom = async () => {
  try {
    await privateRoomStore.leaveRoom()
    ElMessage.success('已离开房间')
    router.push('/')
  } catch (error: unknown) {
    ElMessage.error('离开房间失败: ' + (error as Error).message)
  }
}

// 转移房主
const transferHost = async (targetPlayerId: string) => {
  try {
    const targetPlayer = privateRoomStore.players.find(p => p.playerId === targetPlayerId)
    await privateRoomStore.transferHost(targetPlayerId)
    ElMessage.success(`房主权限已转移给 ${targetPlayer?.playerName || '该玩家'}`)
  } catch (error: unknown) {
    ElMessage.error('转移房主失败: ' + (error as Error).message)
  }
}

// 踢出玩家
const kickPlayer = async (targetPlayerId: string) => {
  try {
    const targetPlayer = privateRoomStore.players.find(p => p.playerId === targetPlayerId)
    const targetSpectator = privateRoomStore.spectators.find(s => s.playerId === targetPlayerId)
    const targetName = targetPlayer?.playerName || targetSpectator?.playerName || '该玩家'

    await ElMessageBox.confirm(`确定要踢出 ${targetName} 吗？`, '踢出玩家', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning',
    })

    await privateRoomStore.kickPlayer(targetPlayerId)
    ElMessage.success(`已踢出 ${targetName}`)
  } catch (error: unknown) {
    if (error !== 'cancel') {
      ElMessage.error('踢出玩家失败: ' + (error as Error).message)
    }
  }
}

// 角色转换方法
const switchToSpectator = async () => {
  try {
    await privateRoomStore.switchToSpectator()
    ElMessage.success('已转为观战者')
  } catch (error: unknown) {
    ElMessage.error('转换为观战者失败: ' + (error as Error).message)
  }
}

const confirmSwitchToPlayer = async () => {
  try {
    // 这里应该使用用户选择的队伍，目前使用默认队伍
    const teamToSwitch = selectedTeam.value?.pets || playerStore.player?.team || []

    if (!privateRoomStore.randomTeams && teamToSwitch.length === 0) {
      ElMessage.error('请先选择或设置你的队伍')
      return
    }

    await privateRoomStore.switchToPlayer(privateRoomStore.randomTeams ? [] : (teamToSwitch as PetSchemaType[]))
    ElMessage.success('已转为玩家')
  } catch (error: unknown) {
    ElMessage.error('转换为玩家失败: ' + (error as Error).message)
  }
}

// 房间配置相关方法
const openRoomConfigDialog = () => {
  privateRoomStore.initializeRoomConfigForm()
  battleMode.value = privateRoomStore.currentRoom?.config.battleMode ?? 'server'
  showRoomConfigDialog.value = true
}

const saveRoomConfig = async () => {
  try {
    const configUpdates: UpdatePrivateRoomConfigRequest = {
      isPrivate: privateRoomStore.roomConfigForm.isPrivate,
      password: privateRoomStore.roomConfigForm.password,
      p2pTransport: privateRoomStore.roomConfigForm.p2pTransport,
      battleMode: battleMode.value,
    }

    // 如果密码为空字符串，设置为undefined
    if (configUpdates.password === '') {
      delete configUpdates.password
    }

    await privateRoomStore.updateRoomConfig(configUpdates)
    showRoomConfigDialog.value = false
    ElMessage.success('房间配置已更新')
  } catch (error: unknown) {
    ElMessage.error('更新房间配置失败: ' + (error as Error).message)
  }
}

onMounted(async () => {
  if (authStore.invalidationReason) {
    router.replace('/')
    return
  }
  if (!roomCode) {
    ElMessage.error('房间码无效')
    router.push('/')
    return
  }

  const joinRoomAction = async () => {
    if (!canJoinRoom()) return
    try {
      const existingRoom =
        privateRoomStore.currentRoom?.config.roomCode === roomCode
          ? privateRoomStore.currentRoom
          : await privateRoomStore.checkCurrentRoom()

      if (!canJoinRoom()) return
      if (existingRoom?.config.roomCode === roomCode) {
        console.log('🏠 Already in room after restore, skipping join logic.', {
          roomCode,
          status: existingRoom.status,
        })
        return
      }

      console.log(`🚪 Attempting to join room: ${roomCode}`)
      await privateRoomStore.joinRoom(roomCode)
      if (!canJoinRoom()) return
      console.log(`✅ Successfully joined room: ${roomCode}`)
    } catch (error: unknown) {
      if (!canJoinRoom()) return
      const errorMessage = error instanceof Error ? error.message : String(error)
      if (errorMessage.includes('INVALID_PASSWORD') || errorMessage.includes('密码')) {
        try {
          const { value } = await ElMessageBox.prompt('输入房间密码', '加入私人房间', {
            inputType: 'password',
            confirmButtonText: '加入',
            cancelButtonText: '取消',
          })
          if (!canJoinRoom()) return
          await privateRoomStore.joinRoom(roomCode, value)
          return
        } catch (passwordError) {
          if (!canJoinRoom()) return
          if (passwordError !== 'cancel' && passwordError !== 'close') {
            ElMessage.error('加入房间失败: ' + (passwordError as Error).message)
          }
          router.push('/')
          return
        }
      }
      if (errorMessage.includes('ALREADY_IN_ROOM') || errorMessage.includes('已在房间')) {
        try {
          await privateRoomStore.getRoomInfo(roomCode)
          console.log('🏠 Recovered room after ALREADY_IN_ROOM response.', { roomCode })
          return
        } catch (recoverError) {
          console.error(`💥 Failed to recover room after ALREADY_IN_ROOM: ${roomCode}`, recoverError)
        }
      }
      console.error(`💥 Failed to join room: ${roomCode}`, error)
      ElMessage.error(`加入房间失败: ${errorMessage}`)
      router.push('/')
    }
  }

  if (battleClientStore.currentState.status === 'connected') {
    await joinRoomAction()
  } else {
    const unwatch = watch(
      () => battleClientStore.currentState.status,
      newStatus => {
        if (newStatus === 'connected' && canJoinRoom()) {
          joinRoomAction()
          unwatch() // Stop watching after the action is triggered
        }
      },
    )
  }
})

onBeforeUnmount(async () => {
  pageDisposed = true
  // 页面离开时只取消准备状态，不离开房间
  if (router.currentRoute.value.path !== '/team-builder' || router.currentRoute.value.query.roomCode !== roomCode)
    await privateRoomStore.handlePageLeave()
})
</script>

<style scoped>
.private-room-container {
  width: min(96%, 1120px);
  margin: 16px auto;
}
.loading-container,
.waiting-indicator,
.no-spectators {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 8px;
  min-height: 110px;
  color: var(--seer-sub);
}
.room-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}
.room-content > :not(.seer-command-deck) {
  margin-inline: clamp(8px, 2vw, 22px);
}
.room-header {
  padding-block: 16px 12px;
  border-bottom: 1px solid var(--seer-rule);
}
.room-actions {
  margin-top: 12px;
}
.room-title,
.room-info,
.room-actions,
.battle-result,
.spectator-info,
.spectator-name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.room-title {
  margin-bottom: 10px;
}
.room-title h1 {
  color: var(--seer-light);
  font: 24px var(--seer-title);
  margin: 0;
}
.room-info {
  color: var(--seer-sub);
}
.no-spectators {
  min-height: 48px;
}
.room-content :deep(.el-tag) {
  background: var(--seer-ink);
  color: var(--seer-cyan);
  border-color: var(--seer-rule);
}
.room-content :deep(.el-tag--info) {
  color: var(--seer-sub);
}
.room-content :deep(.el-tag--success) {
  color: var(--seer-green);
}
.room-content :deep(.el-tag--warning) {
  color: var(--seer-gold);
}
.room-content :deep(.el-tag--danger) {
  color: var(--seer-red);
}
.room-info :deep(.el-tag) {
  height: auto;
  padding: 5px;
  white-space: normal;
  overflow-wrap: anywhere;
}
.battle-result {
  margin-bottom: 12px;
  color: var(--seer-sub);
}
.winner {
  color: var(--seer-green);
}
.draw {
  color: var(--seer-gold);
}
.participants-section {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
}
.players-column {
  flex: 2 1 510px;
  min-width: 0;
}
.spectators-column {
  flex: 1 1 240px;
  min-width: 0;
}
.players-column,
.spectators-column {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}
.spectators-section,
.players-section {
  padding: 12px;
}
.seer-section-label {
  margin: 0 0 12px;
}
.player-slots {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr));
  gap: 12px;
}
.player-slot.empty {
  border: 1px dashed #387689;
  border-radius: 12px;
}
.spectator-item {
  position: relative;
  padding: 8px 42px 8px 0;
  overflow-wrap: anywhere;
}
.spectator-actions-corner {
  position: absolute;
  right: 0;
  top: 8px;
}
.spectator-actions-corner .seer-tab {
  padding-inline: 8px;
}
.spectator-details {
  flex: 1;
  min-width: 0;
}
.join-time {
  font-size: 12px;
  color: var(--seer-sub);
}
.danger-item {
  color: var(--seer-red);
}
.team-selection-section:empty {
  display: none;
}
</style>
