<script setup lang="ts">
defineProps<{ gold?: boolean }>()
</script>
<template>
  <div class="orbit seer-cradle" :class="{ gold }" aria-hidden="true"><div class="seer-radar"></div></div>
</template>
<style scoped>
.orbit {
  --beam: var(--seer-light);

  display: grid;
  place-items: center;
}
.orbit .seer-radar {
  clip-path: inset(-6px -6px 13%);
  width: 87%;
  color: color-mix(in srgb, var(--beam) 38%, transparent);
}
.orbit .seer-radar::after {
  content: '';
  position: absolute;
  left: calc(50% - 4px);
  top: -4px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--beam);
  box-shadow: 0 0 10px var(--beam);
}
.orbit.gold {
  --beam: var(--seer-gold);
}
</style>
