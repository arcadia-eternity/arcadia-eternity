<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import type { ExpeditionHost } from './host'
import type { Artwork } from '@arcadia-eternity/expedition'
const props = defineProps<{
  host: ExpeditionHost
  art: Artwork
  name: string
  reverse: boolean
  moves: { user: string; category?: string }[]
  petId: string
}>()
const layer = ref<HTMLElement>()
const imageReady = ref(false)
const scale = ref(1)
const box = ref<HTMLElement>()
const resize = new ResizeObserver(([entry]) => {
  scale.value = entry.contentRect.width / 340
})
const ready = ref(false)
let movie: Awaited<ReturnType<ExpeditionHost['animate']>> | undefined
const controller = new AbortController()
onMounted(async () => {
  resize.observe(box.value!)
  try {
    movie = await props.host.animate(layer.value!, props.art, props.reverse, controller.signal)
    ready.value = true
  } catch {
    // A missing movie never blocks input.
  }
})
watch(
  () => props.moves,
  moves => {
    const move = moves.find(m => m.user === props.petId)
    if (move) movie?.play(move.category === 'Physical' ? '物理攻击' : '特殊攻击')
  },
)
onBeforeUnmount(() => {
  resize.disconnect()
  controller.abort()
})
</script>
<template>
  <div ref="box" class="fighter" :style="{ '--scale': scale }" :class="{ reverse }" role="img" :aria-label="name">
    <div class="body" :class="{ attack: moves.some(m => m.user === petId) }">
      <div ref="layer" class="movie" :class="{ ready }" />
      <div class="still">
        <img v-show="imageReady" :src="art.portrait" alt="" referrerpolicy="no-referrer" @load="imageReady = true" />
        <span v-if="!imageReady">{{ name.slice(0, 1) }}</span>
      </div>
    </div>
  </div>
</template>
<style scoped>
.fighter {
  position: relative;
  width: min(39cqw, 40cqh);
  aspect-ratio: 1;
  pointer-events: none;
}
.fighter::before {
  content: '';
  position: absolute;
  inset: auto 2% 3%;
  height: 16%;
  border-radius: 50%;
  box-shadow:
    0 0 22px #79e5eb88,
    inset 0 0 12px #8ce8de6e;
  background: #0a3146b8;
  border: 1px solid #b3f5e6;
}
.body,
.still {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}
.movie {
  position: absolute;
  width: 1000px;
  height: 640px;
  left: 50%;
  top: 89%;
  opacity: 0;
  transform-origin: 0 0;
  transform: scale(var(--scale)) translate(-465px, -570px);
}
.reverse .movie {
  transform: scale(var(--scale)) translate(-535px, -570px);
}
.movie.ready:not([hidden]) {
  opacity: 1;
}
.movie.ready:not([hidden]) + .still {
  display: none;
}
.still img {
  width: 82%;
  height: 82%;
  object-fit: contain;
  filter: drop-shadow(0 8px 8px #11344666);
}
.reverse img {
  transform: scaleX(-1);
}
.still span {
  padding: 0.5em;
  border: 2px solid #b3f5e6;
  border-radius: 50%;
  font: 700 6cqh serif;
  color: white;
  background: #0a3146;
}
@media (prefers-reduced-motion: no-preference) {
  .attack {
    animation: strike 0.35s ease-in-out;
  }
  .reverse .attack {
    --dx: -6%;
  }
}
@keyframes strike {
  50% {
    transform: translateX(var(--dx, 6%));
  }
}
</style>
