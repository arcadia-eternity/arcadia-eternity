<script setup lang="ts">
import ArenaBall from './ArenaBall.vue'

defineProps<{ dribble: boolean; blue: boolean }>()
</script>

<template>
  <div class="routine" :class="{ blue }">
    <template v-if="dribble">
      <div class="ball"><ArenaBall /></div>
      <div class="shade"></div>
    </template>
    <template v-else>
      <div class="puzzle"><b>?</b></div>
      <svg class="swing" viewBox="0 0 140 140">
        <path d="M20 14Q114 22 97 128Q93 37 20 14M65 12Q126 35 111 95Q111 46 65 12" fill="#fffbde" />
      </svg>
    </template>
    <svg class="dust" viewBox="0 0 168 64">
      <ellipse cx="84" cy="49" rx="68" ry="10" stroke="#fff7bd" stroke-width="5" fill="none" />
      <path d="M48 42 9 26 19 23 6 7 36 21 30 25ZM116 44 156 11 149 26 166 24Z" fill="#fff5aa" />
    </svg>
    <svg class="streak" viewBox="0 0 420 130" preserveAspectRatio="none">
      <path d="M0 82 226 52 142 36 420 5V116L35 120 218 95Z" fill="#ed6523" opacity=".74" />
      <path d="M30 66 262 34 183 20 404 8 366 41 415 44 342 78 49 99 233 63Z" fill="#ffdc43" />
      <path d="M76 68 410 25V61L206 86 271 62ZM32 118 368 88 331 102Z" fill="#fffccb" />
    </svg>
    <svg class="impact" viewBox="-150 -150 300 300">
      <path
        d="M-8 -43 -73 -137 -42 -48 -97 -59 -45 -14 -141 11 -39 20 -72 96 -6 38 33 136 33 43 111 79 48 11 140 -38 47 -37 70 -114Z"
        fill="#ffad19"
        stroke="#702816"
        stroke-width="5"
        stroke-linejoin="round"
      />
      <path
        d="M-35 -61 -12 -25 49 -76 24 -17 85 -26 33 6 71 46 15 23 22 79 -8 22 -45 51 -21 9 -81 7 -21 -9Z"
        fill="#fffdd0"
      />
    </svg>
  </div>
</template>

<style scoped>
.routine {
  position: absolute;
  pointer-events: none;
}
.routine > * {
  position: absolute;
  z-index: 12;
  opacity: 0;
}
.ball {
  opacity: 1;
  left: -38px;
  top: -38px;
  width: 76px;
}
.ball svg {
  display: block;
}
.shade {
  width: 78px;
  height: 16px;
  left: -39px;
  top: -8px;
  border-radius: 50%;
  background: #431d0d;
  z-index: 4;
}
.dust {
  width: 168px;
  left: -84px;
  top: -49px;
}
.puzzle {
  color: #fff5b9;
  font:
    1000 78px/1 system-ui,
    sans-serif;
  -webkit-text-stroke: 7px #452416;
  paint-order: stroke fill;
  text-shadow: 2px 6px #452416;
}
.puzzle b {
  display: block;
  transform: rotate(14deg);
}
.blue .puzzle b {
  transform: scaleX(-1) rotate(14deg);
}
.swing {
  width: 140px;
  left: -70px;
  top: -70px;
  filter: drop-shadow(1px 3px #ae502e);
}
.streak {
  width: 420px;
  height: 130px;
  top: -65px;
  left: -420px;
  transform-origin: right center;
  z-index: 7;
}
.impact {
  width: 300px;
  left: -150px;
  top: -150px;
}
</style>
