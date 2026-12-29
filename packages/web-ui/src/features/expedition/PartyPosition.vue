<script setup lang="ts">
import SeerSelect from '@/components/SeerSelect.vue'
withDefaults(defineProps<{ position: number; size: number; numbered?: boolean; first?: number; names?: string[] }>(), {
  first: 0,
})
defineEmits<{ move: [position: number] }>()
</script>

<template>
  <SeerSelect
    class="seer-picker"
    v-if="size - first > 1"
    aria-label="调整队伍顺序"
    :model-value="position"
    @update:model-value="$emit('move', $event)"
  >
    <option v-for="n in size - first" :key="n" :value="n - 1 + first">
      {{ n === 1 && !first && position !== 0 && !numbered ? '设为首发' : '第 ' + (n + first) + ' 位'
      }}<template v-if="names && (n > 1 || position === 0)"> · {{ names[n - 1 + first] }}</template>
    </option>
  </SeerSelect>
</template>
