<script setup lang="ts">
import { computed } from 'vue'
import { stageLabels, type InstallProgress } from './installProgress'

const props = defineProps<{ value?: InstallProgress }>()
const label = computed(() => props.value?.message ?? stageLabels[props.value?.stage ?? ''] ?? '处理中')
function size(bytes: number) {
  return bytes < 1048576 ? `${Math.ceil(bytes / 1024)} KiB` : `${(bytes / 1048576).toFixed(1)} MiB`
}
</script>

<template>
  <div v-if="value" class="install-progress" role="status" aria-live="polite">
    <div>
      <span
        >{{ label }}<template v-if="value.name"> · {{ value.name }}</template></span
      >
      <span v-if="value.total">{{ value.completed ?? 0 }} / {{ value.total }}</span>
      <span v-else-if="value.bytes !== undefined"
        >{{ size(value.bytes) }}<template v-if="value.totalBytes"> / {{ size(value.totalBytes) }}</template></span
      >
    </div>
    <progress v-if="value.total" :aria-label="label" :max="value.total" :value="value.completed ?? 0" />
    <progress v-else-if="value.totalBytes" :aria-label="label" :max="value.totalBytes" :value="value.bytes ?? 0" />
    <progress v-else :aria-label="label" />
  </div>
</template>

<style scoped>
.install-progress {
  width: 100%;
  padding-block: 8px;
  color: var(--el-text-color-regular);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.install-progress div {
  display: flex;
  gap: 8px;
  justify-content: space-between;
}
.install-progress span:first-child {
  overflow-wrap: anywhere;
}
.install-progress span + span {
  white-space: nowrap;
}
progress {
  display: block;
  width: 100%;
  height: 6px;
  margin-top: 6px;
  accent-color: var(--el-color-primary);
}
progress:indeterminate {
  appearance: none;
  border: 0;
  border-radius: 3px;
  overflow: hidden;
  background: linear-gradient(var(--el-color-primary) 0 0) center / 35% 100% no-repeat var(--el-fill-color-dark);
}
progress:indeterminate::-webkit-progress-bar {
  background: transparent;
}
progress:indeterminate::-moz-progress-bar {
  background: transparent;
}
@media (prefers-reduced-motion: no-preference) {
  progress:indeterminate {
    animation: pending 1.2s ease-in-out infinite alternate;
  }
}
@keyframes pending {
  from {
    background-position-x: 0%;
  }
  to {
    background-position-x: 100%;
  }
}
</style>
