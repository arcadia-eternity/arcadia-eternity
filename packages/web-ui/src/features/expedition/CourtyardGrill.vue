<script setup lang="ts">
defineProps<{ taken: boolean; fast: boolean }>()
</script>

<template>
  <div class="courtyard" :class="{ taken, fast }">
    <svg class="grill" viewBox="0 0 160 320" aria-hidden="true">
      <defs>
        <pattern id="grill-mesh" width="25" height="32" patternUnits="userSpaceOnUse">
          <path d="M0 16 12.5 0 25 16 12.5 32Z" fill="none" stroke="#393139" stroke-width="5" />
          <path d="M0 16 12.5 0 25 16 12.5 32Z" fill="none" stroke="#cfced0" stroke-width="2" />
        </pattern>
      </defs>
      <g stroke="#372735" stroke-linejoin="round">
        <path d="M66 107V30H94V107" fill="none" stroke-width="12" />
        <path d="M66 107V30H94V107" fill="none" stroke="#bdc5d1" stroke-width="5" />
        <rect x="53" y="6" width="54" height="72" rx="13" fill="#b6572c" stroke-width="6" />
        <path d="M66 64V18H91" fill="none" stroke="#ffb75d" stroke-width="6" stroke-linecap="round" />
        <rect x="10" y="98" width="140" height="208" rx="15" fill="url(#grill-mesh)" stroke-width="17" />
        <rect x="10" y="98" width="140" height="208" rx="15" fill="none" stroke="#95a0ae" stroke-width="8" />
        <path d="M9 174V113Q9 97 25 97H130M149 245V204" stroke="white" stroke-width="4" fill="none" />
      </g>
    </svg>
    <div v-if="taken" class="shout">别哈了！我还得烤串呢！</div>
  </div>
</template>

<style scoped>
.courtyard {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 11;
  --duration: 0.45s;
}
.fast {
  --duration: 0.225s;
}
.grill {
  position: absolute;
  width: 160px;
  left: 720px;
  top: 268px;
  transform: skewY(-7deg);
  filter: drop-shadow(3px 6px 2px #31112a55);
}
.shout {
  position: absolute;
  top: 193px;
  right: 115px;
  padding: 20px 35px;
  color: #742419;
  border: 6px solid #52261b;
  border-radius: 24px;
  background: #fff3c0;
  font-size: 47px;
  font-weight: 900;
  transform: rotate(-4deg);
  box-shadow: 6px 8px 0 #52261b;
}
.shout::after {
  content: '';
  position: absolute;
  top: 45%;
  left: 100%;
  border: 14px solid transparent;
  border-left: 65px solid #52261b;
}
.taken .grill {
  opacity: 0;
}
@media (prefers-reduced-motion: no-preference) {
  .taken .grill {
    animation: reclaim var(--duration) ease-in both;
  }
  .shout {
    animation: shout var(--duration) ease-out both;
  }
}
@keyframes reclaim {
  0%,
  30% {
    opacity: 1;
    transform: skewY(-7deg);
  }
  100% {
    opacity: 1;
    transform: translate(970px, -185px) rotate(74deg);
  }
}
@keyframes shout {
  0% {
    transform: translateX(110%) rotate(8deg);
  }
  42% {
    transform: translateX(-6%) rotate(-6deg);
  }
}
</style>
