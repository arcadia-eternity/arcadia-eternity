<script setup lang="ts">
import { onMounted, ref } from 'vue'
defineProps<{ track: { source: string; title: string } }>()
const banner = ref<HTMLElement>()
onMounted(() => banner.value?.showPopover?.())
</script>

<template>
  <Teleport to="body">
    <div ref="banner" popover="manual" class="voyage-track" role="status">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M9 5v11a4 3 0 1 0 2 2V9l9-2v7a4 3 0 1 0 2 2V2Z" />
      </svg>
      <div>
        <small>{{ track.source }}</small><strong>{{ track.title }}</strong>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.voyage-track {
  position: fixed;
  inset: max(12px, env(safe-area-inset-top)) 0 auto;
  width: fit-content;
  max-width: min(80vw, 26rem);
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 19px;
  border: 1px solid #ffe1a455;
  border-radius: 16px;
  color: #ffdc92;
  background: #102236ed;
  box-shadow: 0 5px 20px #06142242;
  pointer-events: none;
  z-index: 9999;
  font: 14px/1.4 system-ui;
  animation: track-fade 3.6s both;
}
svg {
  flex: none;
}
small,
strong {
  display: block;
}
strong {
  color: #fff;
}
@keyframes track-fade {
  0%,
  100% {
    opacity: 0;
  }
  8%,
  84% {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .voyage-track {
    animation: none;
  }
}
</style>
