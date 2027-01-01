<script setup lang="ts">
const value = defineModel<number>({ required: true })
const props = withDefaults(defineProps<{ max?: number }>(), { max: 100 })
const emit = defineEmits<{ change: [value: number] }>()
</script>

<template>
  <input
    v-model.number="value"
    class="seer-range"
    type="range"
    min="0"
    :max="props.max"
    :style="{ '--value': (props.max > 0 ? (value / props.max) * 100 : 0) + '%' }"
    @change="emit('change', value)"
  />
</template>
