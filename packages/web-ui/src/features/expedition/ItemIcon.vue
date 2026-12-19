<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { expeditionArt } from './expeditionArt'
import { relicIllustrations } from './relicIllustrations'
import type { ItemIcon } from './itemArt'
import ExpeditionImage from './ExpeditionImage.vue'

// Coordinates share a 24px grid so the same symbols read at badge and card sizes.
const paths: Record<string, string> = {
  gem: 'M5 4h14l4 6-11 12L1 10z M1 10h22M5 4l3 6 4 12 4-12 3-6M8 10l4-6 4 6',
  medical: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z',
  flywheel: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 9V4m3 8h5m-8 3v5m-3-8H4 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  amplifier: 'M3 20h18M5 17v-4h3v4zm6 0V9h3v8zm6 0V5h3v12zM4 8l5-4 3 1 5-3',
  capsule: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M3 12h6m6 0h6m-6 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  chip: 'M6 6h12v12H6z M9 9h6v6H9z M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3',
  shield: 'M12 3l8 4v5c0 5-4 8-8 10-4-2-8-5-8-10V7z M8 12l3 3 5-6',
  ring: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  hammer: 'M3 7l4-4 9 9-4 4z M14 14l6 6 2-2-6-6',
  stars: 'M9 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z M18 12l1 4 4 1-4 1-1 4-1-4-4-1 4-1z',
  wave: 'M2 12h4l2-6 4 12 4-12 2 6h4',
  copy: 'M9 8h11v13H9z M5 16H3V3h12v2',
  sensor: 'M12 2l7 7-7 7-7-7z M4 15l8 7 8-7 M12 6v6',
  radar: 'M12 3a9 9 0 1 0 9 9 M12 7a5 5 0 1 0 5 5 M12 12l8-8 M12 12h.01',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15m6-12v15',
  scan: 'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5m0-4h18 M8 8h8v8H8z',
  bulb: 'M9 17c0-3-4-4-4-8a7 7 0 1 1 14 0c0 4-4 5-4 8z M9 21h6 M12 17v-6',
  drop: 'M12 2c2 4 7 9 7 13a7 7 0 0 1-14 0c0-4 5-9 7-13z M8 15c0 2 1 3 3 4',
  baton: 'M4 16L16 4a3 3 0 0 1 4 4L8 20a3 3 0 0 1-4-4z M6 14l4 4 M14 6l4 4',
  shelf: 'M3 3v18m18-18v18M3 11h18M3 19h18M6 6h5v5H6zm8 8h4v5h-4z',
  bell: 'M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3z M10 21h4 M12 3V1',
  bowl: 'M2 11h20a10 10 0 0 1-20 0z M8 22h8 M8 8l2-5 3 3 4-2 1 4',
  coin: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 6l2 4 4 2-4 2-2 4-2-4-4-2 4-2z',
  egg: 'M5 15C5 9 9 3 12 3s7 6 7 12a7 7 0 0 1-14 0z M2 19l3 3h14l3-3',
  target: 'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16z M12 1v6m0 10v6M1 12h6m10 0h6m-11 0h.01',
  blade: 'M19 3h3v3l-10 10-4-4z M5 10l9 9 M9 15l-6 6',
  bolt: 'M13 2L4 14h7l-1 8 10-13h-7z',
  leaf: 'M20 3c0 12-3 16-10 16a5 5 0 0 1-5-5C5 7 11 6 20 3z M3 22L15 10',
  return: 'M8 4L3 9l5 5 M3 9h12a5 5 0 1 1 0 10h-4',
  anchor: 'M12 7v14m-8-7c0 4 3 7 8 7s8-3 8-7 M3 16l1-3 3 1m14 2-1-3-3 1 M15 4a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  salvo: 'M3 19l9-9m-8 3L14 3m-3 18L21 11 M9 3h5v5m2 3h5v5',
  fire: 'M12 2c3 5 7 8 7 13a7 7 0 1 1-14 0c0-3 2-5 4-7l1 4z M10 19l2-4 2 4',
  battery: 'M7 5h10v16H7z M10 2h4v3 M12 8l-2 5h4l-2 5',
  plus: 'M12 5v14M5 12h14',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 6v6l4 2',
  gift: 'M3 8h18v5H3z M5 13v8h14v-8 M12 8v13 M12 8C3 8 5 0 9 3z M12 8c9 0 7-8 3-5z',
  leave: 'M11 4H4v16h7 M9 12h12m-5-5 5 5-5 5',
  scroll: 'M5 3h14v16H5z M8 8h8m-8 4h8m-8 4h5 M3 21h16',
  mail: 'M3 5h18v14H3z M3 5l9 8 9-8',
  moon: 'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z M17 3v6m-3-3h6',
  choice: 'M12 22v-9m0 0L5 6m7 7 7-7 M5 11V6h5m4 0h5v5',
}

const props = defineProps<{ icon: ItemIcon }>()
const gradientId = useId()
const illustration = computed(() => props.icon.illustration && relicIllustrations[props.icon.illustration])
const source = computed(() => expeditionArt(props.icon.asset))
const failed = ref(false)
watch(source, () => {
  failed.value = false
})
const hasImage = computed(() => Boolean(source.value) && !failed.value)
const fallback = computed(() => props.icon.fallback ?? props.icon.symbol ?? 'gift')
</script>

<template>
  <span class="item-art" :style="{ color: icon.tint }" aria-hidden="true">
    <ExpeditionImage
      v-if="icon.asset && hasImage"
      :asset="icon.asset"
      alt=""
      draggable="false"
      @error="failed = true"
    />
    <svg v-else-if="illustration" class="illustration" viewBox="0 0 48 48" focusable="false">
      <defs>
        <linearGradient :id="gradientId" x1="16%" y1="0%" x2="84%" y2="100%">
          <stop :stop-color="illustration.palette[0]" />
          <stop offset="100%" :stop-color="illustration.palette[1]" />
        </linearGradient>
      </defs>
      <path
        v-for="([color, path], index) in illustration.layers"
        :key="index"
        :d="path"
        :fill="color === 'paint' ? 'url(#' + gradientId + ')' : color"
        :stroke="index === 0 ? '#16283a' : 'none'"
        fill-rule="evenodd"
      />
    </svg>
    <svg v-else viewBox="0 0 24 24" focusable="false">
      <path :d="paths[fallback]" />
    </svg>
    <svg v-if="icon.symbol && (hasImage || icon.fallback)" viewBox="0 0 24 24" class="badge" focusable="false">
      <path :d="paths[icon.symbol]" />
    </svg>
  </span>
</template>

<style scoped>
.item-art {
  display: inline-grid;
  position: relative;
  place-items: center;
  width: 1.75em;
  height: 1.75em;
  flex: none;
  vertical-align: middle;
  color: #bde9ff;
}
.item-art :is(img, svg) {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.item-art svg {
  width: 86%;
  height: 86%;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.65;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.item-art svg.illustration {
  width: 100%;
  height: 100%;
  filter: drop-shadow(0 1px 1px #07121f99);
}
.item-art svg.badge {
  position: absolute;
  width: 51%;
  height: 51%;
  right: -7%;
  bottom: -7%;
  padding: 6%;
  box-sizing: border-box;
  border-radius: 50%;
  background: #142439;
  border: 1px solid currentColor;
}
</style>
