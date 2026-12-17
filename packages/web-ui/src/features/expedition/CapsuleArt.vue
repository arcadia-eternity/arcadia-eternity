<script setup lang="ts">
import type { Capsule } from '@arcadia-eternity/expedition'
import capsule from '@/assets/battle/capsule.png'
defineProps<{ item: Capsule }>()
</script>
<template>
  <img :src="capsule" :class="['capsule-art', item]" draggable="false" alt="" aria-hidden="true" />
</template>
<style scoped>
.capsule-art {
  object-fit: contain;
  filter: hue-rotate(var(--tint, 0deg)) saturate(1.4) drop-shadow(0 2px 2px #051b3aab);
}
.great {
  --tint: 42deg;
}
.ultra {
  --tint: -126deg;
}
.rogue {
  --tint: 104deg;
}
.master {
  --tint: 155deg;
}
</style>
