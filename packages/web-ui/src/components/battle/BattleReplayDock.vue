<script setup lang="ts">
import SeerSelect from '@/components/SeerSelect.vue'
import { computed, nextTick, ref, onBeforeUnmount } from 'vue'
import { DArrowLeft, DArrowRight, Film, VideoPause, VideoPlay } from '@element-plus/icons-vue'
import { useBattleStore } from '@/stores/battle'
import { useGameSettingStore } from '@/stores/gameSetting'
import BattleSkinToggle from './BattleSkinToggle.vue'
import BattleLogPanel from './BattleLogPanel.vue'
const props = defineProps<{ portrait?: boolean; ready: boolean }>()
const emit = defineEmits<{ exit: []; seek: [] }>()
const store = useBattleStore()
const gameSettingStore = useGameSettingStore()
const currentReplayTurn = computed(() => store.currentReplayTurn)
const totalReplayTurns = computed(() => store.totalReplayTurns)
// 用于显示的回合数（从1开始）
const currentReplayTurnNumber = computed(() => store.currentReplayTurnNumber)
const totalReplayTurnNumber = computed(() => store.totalReplayTurnNumber)

// 自动播放相关
let disposed = false
const isPlaying = ref(false)
let playbackTimer: ReturnType<typeof setTimeout> | null = null
const isPlayingAnimations = ref(false) // 是否正在播放动画
const pendingPause = ref(false) // 是否有待执行的暂停

const nextTurn = () => {
  emit('seek')
  store.nextReplayTurn()
}

const previousTurn = () => {
  emit('seek')
  store.previousReplayTurn()
}

function seekReplay(event: Event) {
  emit('seek')
  store.setReplayTurn((event.currentTarget as HTMLInputElement).valueAsNumber)
}

// 播放控制
const togglePlayback = async () => {
  // 如果还未完全加载，不允许播放
  if (!props.ready) {
    return
  }

  if (isPlaying.value) {
    // 如果正在播放动画，设置待暂停标志，否则立即暂停
    if (isPlayingAnimations.value) {
      pendingPause.value = true
    } else {
      stopPlayback()
    }
  } else {
    await startPlayback()
  }
}

const startPlayback = async () => {
  if (currentReplayTurn.value >= totalReplayTurns.value) {
    // 如果已经在最后一回合，从头开始
    store.setReplayTurn(0)
    // 等待一个tick确保状态更新完成
    await nextTick()
  }

  if (disposed) return
  isPlaying.value = true
  scheduleNextTurn()
}

const stopPlayback = () => {
  isPlaying.value = false
  pendingPause.value = false // 清除待暂停标志
  if (playbackTimer) {
    clearTimeout(playbackTimer)
    playbackTimer = null
  }
}

const scheduleNextTurn = async () => {
  if (!isPlaying.value) return

  // 播放当前回合的动画（自动播放模式，不自动推进）
  await playCurrentTurnAnimations(false)

  // 检查是否在动画播放期间被停止
  if (!isPlaying.value) return

  playbackTimer = setTimeout(() => {
    if (currentReplayTurn.value < totalReplayTurns.value) {
      store.nextReplayTurn()

      // 检查是否有待暂停标志，如果有则在推进状态后暂停
      if (pendingPause.value) {
        stopPlayback() // 执行待暂停操作
        return
      }

      scheduleNextTurn() // 继续下一回合
    } else {
      // 播放完毕，停止播放
      stopPlayback()
    }
  }, 1000)
}

// 播放当前回合的动画（通过消息订阅系统）
const playCurrentTurnAnimations = async (autoAdvance = false) => {
  if (isPlayingAnimations.value) return

  isPlayingAnimations.value = true

  try {
    // 开始播放当前回合的动画
    await store.playReplayTurnAnimations(currentReplayTurn.value)

    // 只有在手动播放（非自动播放）时才自动推进到下一个快照
    if (!disposed && autoAdvance && currentReplayTurn.value < totalReplayTurns.value) {
      store.nextReplayTurn()
    }
  } catch (error) {
    console.error('Error playing turn animations:', error)
  } finally {
    isPlayingAnimations.value = false
  }
}

onBeforeUnmount(() => {
  disposed = true
  stopPlayback()
})
function exitReplay() {
  stopPlayback()
  emit('exit')
}
</script>
<template>
  <section class="battle-dock" aria-label="录像回放">
    <div class="battle-dock__log"><BattleLogPanel :compact="portrait" /></div>
    <div class="battle-dock__toolbar">
      <BattleSkinToggle />
      <span>回合 {{ currentReplayTurnNumber }} / {{ totalReplayTurnNumber }}</span>
      <label class="battle-motion">
        <span class="sr-only">精灵表现</span>
        <SeerSelect v-model="gameSettingStore.battleRenderer">
          <option value="swf">动态模型</option>
          <option value="image">纯图片战斗</option>
        </SeerSelect>
      </label>
    </div>
    <div class="battle-dock__commands flex items-center gap-3">
      <button
        class="battle-control battle-control--icon"
        title="上一回合"
        :disabled="currentReplayTurn <= 0 || isPlaying || !ready"
        @click="previousTurn"
      >
        <el-icon><DArrowLeft /></el-icon>
      </button>
      <button class="battle-control" :disabled="!ready" @click="togglePlayback">
        <el-icon><VideoPause v-if="isPlaying" /><VideoPlay v-else /></el-icon>
        {{ isPlaying ? (pendingPause ? '暂停中…' : '暂停') : '播放' }}
      </button>
      <button
        class="battle-control battle-control--icon"
        :disabled="isPlaying || isPlayingAnimations || !ready"
        title="播放当前回合动画并推进到下一个快照"
        @click="playCurrentTurnAnimations(true)"
      >
        <el-icon><Film /></el-icon>
      </button>
      <button
        class="battle-control battle-control--icon"
        title="下一回合"
        :disabled="currentReplayTurn >= totalReplayTurns || isPlaying || !ready"
        @click="nextTurn"
      >
        <el-icon><DArrowRight /></el-icon>
      </button>
      <input
        type="range"
        class="min-w-0 flex-1 h-11 accent-[var(--battle-cyan)]"
        aria-label="回放进度"
        :aria-valuetext="`回合 ${currentReplayTurnNumber} / ${totalReplayTurnNumber}`"
        min="0"
        :max="totalReplayTurns"
        :value="currentReplayTurn"
        :disabled="!totalReplayTurns || isPlaying || isPlayingAnimations || !ready"
        @input="seekReplay"
      />
    </div>
    <div class="battle-dock__actions">
      <button class="battle-control" @click="exitReplay">返回本地战报</button>
    </div>
  </section>
</template>
