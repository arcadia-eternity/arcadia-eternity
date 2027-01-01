<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ value: number; side: 'left' | 'right'; particles: boolean }>()
const start = computed(() => (props.side === 'left' ? 200 : 760))
</script>

<template>
  <svg class="battle-heal" viewBox="0 0 1200 660" role="img" :aria-label="'+' + value">
    <use
      v-if="particles"
      class="heal-particles"
      href="#fp-recover-0"
      :transform="side === 'right' ? 'translate(1200 0) scale(-1 1)' : undefined"
    />
    <g class="heal-digits" transform="translate(0 250)">
      <use href="#fp-heal-plus" :x="start" />
      <use v-for="(digit, i) in String(value)" :key="i" :href="'#fp-heal-' + digit" :x="start + (i + 1) * 25" />
    </g>
  </svg>
</template>

<style scoped>
.battle-heal {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 1002;
}
</style>
