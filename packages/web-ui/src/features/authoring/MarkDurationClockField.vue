<script setup lang="ts">
import type { MarkDurationClock } from '@arcadia-eternity/const'
import { ElOption, ElSelect } from 'element-plus'
import { computed } from 'vue'
import { equal } from './fields'

const props = defineProps<{ clock?: unknown; disabled?: boolean }>()
const emit = defineEmits<{ change: [clock: MarkDurationClock] }>()
const options: { label: string; clock: MarkDurationClock }[] = [
  { label: '全局回合', clock: { kind: 'globalRound' } },
  { label: '初始目标精灵的行动机会', clock: { kind: 'petAction', bind: 'owner' } },
  { label: '施加方的行动机会（精灵印记下场暂停）', clock: { kind: 'petAction', bind: 'source' } },
  { label: '初始目标方的行动机会', clock: { kind: 'playerAction', bind: 'owner' } },
  { label: '施加方的行动机会', clock: { kind: 'playerAction', bind: 'source' } },
  { label: '全局回合（从下个完整回合计时）', clock: { kind: 'globalRound', start: 'nextRound' } },
]
const selected = computed(() => {
  if (props.clock === undefined) return 0
  const index = options.findIndex(option => equal(option.clock, props.clock))
  return index === -1 ? undefined : index
})
function select(index: number) {
  const option = options[index]
  if (!props.disabled && option) emit('change', { ...option.clock })
}
</script>

<template>
  <label>
    持续时间单位
    <ElSelect aria-label="持续时间单位" :disabled="disabled" :model-value="selected" @update:model-value="select">
      <ElOption v-for="(option, index) in options" :key="index" :value="index" :label="option.label" />
    </ElSelect>
  </label>
</template>
