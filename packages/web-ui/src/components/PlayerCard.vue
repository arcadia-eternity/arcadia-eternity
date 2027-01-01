<template>
  <div
    class="player-card seer-display"
    :class="{ 'is-host': isHost, 'is-current': isCurrentPlayer, 'is-ready': isReady }"
  >
    <!-- 房主操作按钮 - 右上角 -->
    <div v-if="canTransferHost || canKick" class="host-actions-corner">
      <el-dropdown popper-class="seer-menu" trigger="click" placement="bottom-end">
        <button class="seer-tab" aria-label="成员操作">
          <el-icon><MoreFilled /></el-icon>
        </button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item v-if="canTransferHost" @click="handleTransferHost">
              <el-icon><Star /></el-icon>
              转移房主
            </el-dropdown-item>
            <el-dropdown-item v-if="canKick" @click="handleKickPlayer" class="danger-item">
              <el-icon><Close /></el-icon>
              踢出房间
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>

    <div class="player-header">
      <div class="player-avatar">
        {{ player.playerName.charAt(0) }}
      </div>

      <div class="player-info">
        <div class="player-name">
          {{ player.playerName }}
          <span v-if="isHost" class="seer-trapezoid">房主</span>
          <span v-if="isCurrentPlayer" class="me">我</span>
        </div>

        <div class="player-status">
          <span v-if="!isHost">{{ isReady ? '已准备' : '未准备' }}</span>
        </div>
      </div>
    </div>

    <div class="join-time">加入时间: {{ formatJoinTime(player.joinedAt) }}</div>
  </div>
</template>

<script setup lang="ts">
import { MoreFilled, Star, Close } from '@element-plus/icons-vue'
import type { PrivateRoomPlayer } from '@arcadia-eternity/protocol'

interface Props {
  player: PrivateRoomPlayer
  isHost: boolean
  isReady: boolean
  isCurrentPlayer: boolean
  canTransferHost?: boolean
  canKick?: boolean
  isLoading?: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  transferHost: [playerId: string]
  kickPlayer: [playerId: string]
}>()

const handleTransferHost = () => {
  emit('transferHost', props.player.playerId)
}

const handleKickPlayer = () => {
  emit('kickPlayer', props.player.playerId)
}

const formatJoinTime = (timestamp: number): string => {
  const date = new Date(timestamp)
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}
</script>

<style scoped>
.player-card {
  padding: 15px;
  height: 100%;
  border-color: var(--seer-rule);
}
.is-host {
  border-color: var(--seer-gold);
}
.is-current {
  box-shadow: inset 0 0 12px #33e1ff42;
}
.is-ready {
  border-color: var(--seer-green);
}
.player-header,
.player-name {
  display: flex;
  gap: 10px;
  align-items: center;
}
.player-header {
  padding-right: 38px;
}
.player-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 48px;
  height: 48px;
  border-radius: 50%;
  border: 1px solid var(--seer-cyan);
  box-shadow:
    0 0 0 3px #082337,
    inset 0 0 8px #1987a1;
  background: var(--seer-sheen), var(--seer-deep);
  font: 24px var(--seer-title);
  color: var(--seer-light);
}
.player-name {
  flex-wrap: wrap;
  font: 18px var(--seer-title);
  overflow-wrap: anywhere;
}
.is-host .seer-trapezoid {
  background: #40280a;
  border-color: var(--seer-gold);
  color: var(--seer-gold);
  padding: 2px 13px;
  font-size: 14px;
}
.me {
  color: var(--seer-cyan);
  font-size: 14px;
}
.player-status,
.join-time {
  color: var(--seer-sub);
  font-size: 13px;
}
.is-ready .player-status {
  color: var(--seer-green);
}
.join-time {
  margin-top: 12px;
}
.host-actions-corner {
  position: absolute;
  right: 7px;
  top: 7px;
}
.seer-tab {
  padding-inline: 8px;
}
.danger-item {
  color: var(--seer-red);
}
</style>
