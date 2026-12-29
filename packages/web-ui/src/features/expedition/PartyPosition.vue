<script setup lang="ts">
import SeerSelect from '@/components/SeerSelect.vue'
defineProps<{ position: number; size: number }>()
defineEmits<{ move: [position: number] }>()
</script>

<template>
  <SeerSelect
    class="seer-picker"
    v-if="size > 1"
    aria-label="调整队伍顺序"
    :model-value="position"
    @update:model-value="$emit('move', $event)"
  >
    <option v-for="n in size" :key="n" :value="n - 1">
      {{ n === 1 ? (position === 0 ? '第 1 位' : '设为首发') : '第 ' + n + ' 位' }}
    </option>
  </SeerSelect>
</template>
