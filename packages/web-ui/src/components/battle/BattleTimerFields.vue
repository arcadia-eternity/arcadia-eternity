<script setup lang="ts">
import { ElInputNumber } from 'element-plus'
import { DEFAULT_TIMER_CONFIG, type TimerConfig } from '@arcadia-eternity/const'

const timerConfig = defineModel<TimerConfig>({ required: true })
withDefaults(defineProps<{ game?: boolean; maxAnimationDuration?: number }>(), { maxAnimationDuration: 60000 })
const limits = [
  { key: 'turnTimeLimit', label: '每回合时间限制' },
  { key: 'totalTimeLimit', label: '总思考时间限制' },
] as const

function toggleLimit(key: (typeof limits)[number]['key']) {
  timerConfig.value = { ...timerConfig.value, [key]: timerConfig.value[key] ? 0 : DEFAULT_TIMER_CONFIG[key] }
}
</script>

<template>
  <template v-for="{ key, label } in limits" :key="key">
    <label :class="game ? 'seer-field mb-2' : 'flex items-center gap-2 mb-3'">
      启用{{ label }}
      <input
        type="checkbox"
        :class="{ 'seer-switch': game }"
        :checked="!!timerConfig[key]"
        @change="toggleLimit(key)"
      />
    </label>
    <div v-if="timerConfig[key]" class="mb-3 flex items-center gap-2">
      <ElInputNumber
        :aria-label="label"
        :class="{ 'seer-stepper': game }"
        :controls-position="game ? undefined : 'right'"
        :precision="0"
        :model-value="timerConfig[key]"
        @update:model-value="timerConfig = { ...timerConfig, [key]: $event ?? timerConfig[key] }"
        :value-on-clear="DEFAULT_TIMER_CONFIG[key]"
        :min="1"
        :max="86400"
      />
      秒
    </div>
  </template>
  <label class="mb-3" :class="{ 'seer-tab seer-tab--check': game }">
    <input
      type="checkbox"
      :checked="timerConfig.animationPauseEnabled"
      @change="timerConfig = { ...timerConfig, animationPauseEnabled: ($event.target as HTMLInputElement).checked }"
    />
    动画期间暂停计时器
  </label>
  <div class="mb-3 flex items-center">
    <label class="flex flex-wrap items-center gap-2 text-sm">
      最大动画时长 (毫秒):
      <ElInputNumber
        aria-label="最大动画时长"
        :class="{ 'seer-stepper': game }"
        :controls-position="game ? undefined : 'right'"
        :precision="0"
        :model-value="timerConfig.maxAnimationDuration"
        @update:model-value="
          timerConfig = { ...timerConfig, maxAnimationDuration: $event ?? timerConfig.maxAnimationDuration }
        "
        :value-on-clear="'min'"
        :min="1"
        :max="maxAnimationDuration"
      />
    </label>
  </div>
</template>
