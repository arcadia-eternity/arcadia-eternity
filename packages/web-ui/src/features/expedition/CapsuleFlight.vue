<script setup lang="ts">
import type { Capsule } from '@arcadia-eternity/expedition'
import CapsuleArt from './CapsuleArt.vue'
defineProps<{ item: Capsule; caught: boolean }>()
defineEmits<{ done: [] }>()
</script>
<template>
  <div
    class="capsule-flight"
    :data-result="caught ? 'caught' : 'escaped'"
    role="status"
    @animationend.self="$emit('done')"
  >
    <i class="burst" />
    <span class="arc">
      <CapsuleArt :item="item" />
    </span>
    <div class="outcome">
      <i v-for="n in 8" :key="n" :style="{ '--angle': n * 45 + 'deg' }" />
      <b>{{ caught ? '捕捉成功' : '挣脱了' }}</b>
    </div>
  </div>
</template>
<style scoped>
.capsule-flight {
  --shine: #a6faff;
  --duration: 1.4s;
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 100;
  animation: complete var(--duration) both;
}
.capsule-flight[data-result='caught'] {
  --shine: #fff49c;
}
.arc {
  position: absolute;
  width: 100px;
  height: 100px;
  margin: -50px;
  left: 67%;
  top: 49%;
  animation: cast-x var(--duration) linear both;
}
.capsule-art {
  width: 100%;
  height: 100%;
  filter: drop-shadow(0 0 12px var(--shine));
  animation: cast-y var(--duration) both;
}
.burst,
.outcome {
  position: absolute;
  left: 67%;
  top: 49%;
}
.burst {
  width: 450px;
  aspect-ratio: 1;
  margin: -225px;
  background: radial-gradient(closest-side, white 12%, var(--shine) 30%, transparent 86%);
  border-radius: 50%;
  border: 5px solid var(--shine);
  animation: flash var(--duration) both;
}
.outcome i {
  position: absolute;
  width: 28px;
  height: 42px;
  background: #fff;
  box-shadow: 0 0 20px var(--shine);
  clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
  animation: flare var(--duration) both;
}
.outcome b {
  display: block;
  font-size: 52px;
  color: var(--shine);
  text-shadow: 0 4px 8px #001329;
  paint-order: stroke fill;
  -webkit-text-stroke: 6px #06213b;
  letter-spacing: 4px;
  animation: result var(--duration) both;
}
@keyframes complete {
  0%,
  90% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
@keyframes cast-x {
  0% {
    transform: translateX(-870px);
  }
  32%,
  100% {
    transform: translateX(0);
  }
}
@keyframes cast-y {
  0% {
    transform: translateY(205px) rotate(-570deg) scale(0.6);
    animation-timing-function: cubic-bezier(0.15, 0.5, 0.55, 1);
  }
  18% {
    transform: translateY(-213px) rotate(-238deg) scale(1.25);
    animation-timing-function: ease-in;
  }
  32% {
    transform: translateY(0) rotate(0);
  }
  41% {
    transform: translateY(0) scale(1.5);
  }
  50% {
    transform: translateY(138px) scale(0.94);
  }
  56% {
    transform: translateY(98px);
  }
  62%,
  73% {
    transform: translateY(141px) rotate(-18deg);
  }
  67% {
    transform: translateY(141px) rotate(18deg);
  }
  78% {
    transform: translateY(141px) rotate(0) scale(1);
    opacity: 1;
  }
  94%,
  100% {
    transform: translateY(141px) scale(0.25);
    opacity: 0;
  }
}
@keyframes flash {
  0%,
  30%,
  55%,
  100% {
    opacity: 0;
    transform: scale(0.05);
  }
  39% {
    opacity: 1;
    transform: scale(1);
  }
  74% {
    opacity: 0;
    transform: scale(0.3);
  }
  81% {
    opacity: 0.9;
    transform: scale(0.85);
  }
  94% {
    opacity: 0;
    transform: scale(1.15);
  }
}
@keyframes flare {
  0%,
  74% {
    opacity: 0;
    transform: rotate(var(--angle)) translateY(30px);
  }
  80% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: rotate(var(--angle)) translateY(205px);
  }
}
@keyframes result {
  0%,
  72% {
    opacity: 0;
    transform: translate(-50%, 0) scale(0.6);
  }
  82%,
  100% {
    opacity: 1;
    transform: translate(-50%, -70px);
  }
}
</style>
<style>
/* Scope the effect to the mounted camera and retain any transform owned by the sprite player. */
.battle-shell:has(.capsule-flight) :is(.battle-scenery .right-0, .double-sprite.right:not(.rear), .resting.opponent) {
  animation: capsule-absorb 1.4s both;
  transform-origin: 67% 50%;
}
.battle-shell:has(.capsule-flight[data-result='caught'])
  :is(.battle-scenery .right-0, .double-sprite.right:not(.rear), .resting.opponent) {
  animation-name: capsule-absorb-success;
}
@keyframes capsule-absorb {
  0%,
  32%,
  93%,
  100% {
    scale: 1;
    opacity: 1;
  }
  41%,
  76% {
    scale: 0.06;
    opacity: 0;
  }
}
@keyframes capsule-absorb-success {
  0%,
  32% {
    scale: 1;
    opacity: 1;
  }
  41%,
  100% {
    scale: 0.06;
    opacity: 0;
  }
}
</style>
