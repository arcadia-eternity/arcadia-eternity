<script setup lang="ts">
import SeerRange from '@/components/SeerRange.vue'
import SeerSelect from '@/components/SeerSelect.vue'
import { computed, shallowRef, watch, ref, onBeforeUnmount } from 'vue'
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

const isPlaying = ref(false)
const pendingPause = ref(false)
const playingTurn = shallowRef<AbortController>()
const canSeek = computed(() => props.ready && !isPlaying.value && !playingTurn.value)
let playbackTimer: ReturnType<typeof setTimeout> | undefined

function seek(turn: number) {
  if (!canSeek.value) return
  emit('seek')
  store.setReplayTurn(turn)
}

function stopPlayback() {
  playingTurn.value?.abort()
  playingTurn.value = undefined
  isPlaying.value = false
  pendingPause.value = false
  clearTimeout(playbackTimer)
}

function togglePlayback() {
  if (isPlaying.value) {
    if (playingTurn.value) pendingPause.value = true
    else stopPlayback()
    return
  }
  if (!canSeek.value) return
  if (currentReplayTurn.value >= totalReplayTurns.value) seek(0)
  isPlaying.value = true
  void playCurrentTurn(false)
}

async function playCurrentTurn(manual: boolean) {
  if (manual ? !canSeek.value : !isPlaying.value || playingTurn.value) return
  const turn = currentReplayTurn.value
  const request = new AbortController()
  playingTurn.value = request
  try {
    const completed = await store.playReplayTurnAnimations(turn, request.signal)
    if (request.signal.aborted) return
    if (!completed || turn !== currentReplayTurn.value) return stopPlayback()
    if (manual) {
      store.nextReplayTurn()
      return
    }
    playbackTimer = setTimeout(() => {
      if (turn !== currentReplayTurn.value || turn >= totalReplayTurns.value) return stopPlayback()
      store.nextReplayTurn()
      if (pendingPause.value) return stopPlayback()
      void playCurrentTurn(false)
    }, 1000)
  } catch (error) {
    if (!request.signal.aborted) {
      stopPlayback()
      console.error('Error playing turn animations:', error)
    }
  } finally {
    if (playingTurn.value === request) playingTurn.value = undefined
  }
}

watch(() => store._initializationGeneration, stopPlayback, { flush: 'sync' })
onBeforeUnmount(stopPlayback)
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
        class="battle-control seer-glass-surface battle-control--icon"
        title="上一回合"
        :disabled="currentReplayTurn <= 0 || !canSeek"
        @click="seek(currentReplayTurn - 1)"
      >
        <el-icon><DArrowLeft /></el-icon>
      </button>
      <button class="battle-control seer-glass-surface" :disabled="!canSeek && !isPlaying" @click="togglePlayback">
        <el-icon><VideoPause v-if="isPlaying" /><VideoPlay v-else /></el-icon>
        {{ isPlaying ? (pendingPause ? '暂停中…' : '暂停') : '播放' }}
      </button>
      <button
        class="battle-control seer-glass-surface battle-control--icon"
        :disabled="!canSeek"
        title="播放当前回合动画并推进到下一个快照"
        @click="playCurrentTurn(true)"
      >
        <el-icon><Film /></el-icon>
      </button>
      <button
        class="battle-control seer-glass-surface battle-control--icon"
        title="下一回合"
        :disabled="currentReplayTurn >= totalReplayTurns || !canSeek"
        @click="seek(currentReplayTurn + 1)"
      >
        <el-icon><DArrowRight /></el-icon>
      </button>
      <SeerRange
        class="min-w-0 flex-1"
        style="height: 44px"
        aria-label="回放进度"
        :aria-valuetext="`回合 ${currentReplayTurnNumber} / ${totalReplayTurnNumber}`"
        :max="totalReplayTurns"
        :model-value="currentReplayTurn"
        :disabled="!totalReplayTurns || !canSeek"
        @update:model-value="seek"
      />
    </div>
    <div class="battle-dock__actions">
      <button class="battle-control seer-glass-surface" @click="exitReplay">返回本地战报</button>
    </div>
  </section>
</template>
