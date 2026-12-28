<template>
  <!-- 回合时间部分 -->
  <div
    v-if="type === 'turn' && isEnabled && shouldShowTurnTime"
    class="flex items-center gap-1 text-white font-mono text-sm"
  >
    <span class="text-gray-300">{{ i18next.t('turn-time', { ns: 'battle', defaultValue: '回合:' }) }}</span>
    <span
      class="font-bold transition-colors duration-300"
      :class="{
        'text-green-400': turnTimePercent > 30,
        'text-yellow-400': turnTimePercent <= 30 && turnTimePercent > 10,
        'text-red-400 animate-pulse': turnTimePercent <= 10,
      }"
    >
      {{ formatTime(turnTime) }}
    </span>
    <!-- 状态指示器 -->
    <div
      class="w-2 h-2 rounded-full transition-colors duration-300"
      :class="{
        'bg-green-400': state === TimerState.Running,
        'bg-yellow-400 animate-pulse': state === TimerState.Paused,
        'bg-gray-400': state === TimerState.Stopped,
        'bg-red-400 animate-pulse': state === TimerState.Timeout,
      }"
    ></div>
  </div>

  <!-- 总时间部分 -->
  <div
    v-if="type === 'total' && isEnabled && shouldShowTotalTime"
    class="flex items-center gap-1 text-white font-mono text-sm"
  >
    <div
      class="w-2 h-2 rounded-full transition-colors duration-300"
      :class="{
        'bg-green-400': state === TimerState.Running,
        'bg-yellow-400 animate-pulse': state === TimerState.Paused,
        'bg-gray-400': state === TimerState.Stopped,
        'bg-red-400 animate-pulse': state === TimerState.Timeout,
      }"
    ></div>
    <span class="text-gray-300">{{ i18next.t('total-time', { ns: 'battle', defaultValue: '总计:' }) }}</span>
    <span
      class="font-bold transition-colors duration-300"
      :class="{
        'text-green-400': totalTimePercent > 30,
        'text-yellow-400': totalTimePercent <= 30 && totalTimePercent > 10,
        'text-red-400 animate-pulse': totalTimePercent <= 10,
      }"
    >
      {{ formatTime(totalTime) }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TimerSnapshot, playerId as PlayerId } from '@arcadia-eternity/const'
import { TimerState } from '@arcadia-eternity/const'
import { useBattleStore } from '../stores/battle'
import { LocalTimerCalculator } from '../timer/localTimerCalculator'
import i18next from 'i18next'

interface Props {
  playerId?: string
  type: 'turn' | 'total'
}

const props = defineProps<Props>()
const battleStore = useBattleStore()

const timerSnapshot = ref<TimerSnapshot | null>(null)

// 计算属性 - 基于TimerSnapshot
const isEnabled = computed(() => timerSnapshot.value?.config.enabled || false)
const timerConfig = computed(() => timerSnapshot.value?.config || null)
const turnTime = computed(() => timerSnapshot.value?.remainingTurnTime || 0)
const totalTime = computed(() => timerSnapshot.value?.remainingTotalTime || 0)
const state = computed(() => timerSnapshot.value?.state || TimerState.Stopped)

// 判断是否应该显示时间
const shouldShowTurnTime = computed(() => {
  return !!timerConfig.value?.turnTimeLimit
})

const shouldShowTotalTime = computed(() => {
  return !!timerConfig.value?.totalTimeLimit
})

// 计算时间百分比
const turnTimePercent = computed(() => {
  if (!timerConfig.value?.turnTimeLimit) return 100
  return Math.max(0, (turnTime.value / timerConfig.value.turnTimeLimit) * 100)
})

const totalTimePercent = computed(() => {
  if (!timerConfig.value?.totalTimeLimit) return 100
  return Math.max(0, (totalTime.value / timerConfig.value.totalTimeLimit) * 100)
})

// 方法
const formatTime = (seconds: number): string => {
  const remaining = Math.ceil(seconds)
  const mins = Math.floor(remaining / 60)
  const secs = remaining % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

// Keep the snapshot order and receipt clock scoped to a single battle.
watch(
  [() => battleStore.battleInterface, () => props.playerId],
  ([battle, playerId], _, onCleanup) => {
    timerSnapshot.value = null
    if (!battle || !playerId) return
    const calculator = new LocalTimerCalculator()
    calculator.onPlayerTimerUpdate(playerId as PlayerId, snapshot => {
      timerSnapshot.value = snapshot
    })
    const unsubscribe = battle.onTimerEvent('timerSnapshot', ({ snapshots }) => {
      if (snapshots) calculator.updateSnapshots(snapshots)
    })
    onCleanup(() => {
      unsubscribe()
      calculator.cleanup()
    })
  },
  { immediate: true },
)
</script>
