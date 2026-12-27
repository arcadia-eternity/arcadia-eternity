<script setup lang="ts">
withDefaults(defineProps<{ position: number; size: number; numbered?: boolean; first?: number; names?: string[] }>(), {
  first: 0,
})
defineEmits<{ move: [position: number] }>()
</script>

<template>
  <select
    v-if="size - first > 1"
    aria-label="调整队伍顺序"
    :value="position"
    @change="$emit('move', Number(($event.target as HTMLSelectElement).value))"
  >
    <option v-for="n in size - first" :key="n" :value="n - 1 + first">
      {{ n === 1 && !first && position !== 0 && !numbered ? '设为首发' : '第 ' + (n + first) + ' 位'
      }}<template v-if="names && (n > 1 || position === 0)"> · {{ names[n - 1 + first] }}</template>
    </option>
  </select>
</template>
<style scoped>
select {
  color: white;
  background: #132e48;
  border: 1px solid #52718c;
  border-radius: 0.6rem;
  padding: 0.5rem;
  font: inherit;
}
</style>
