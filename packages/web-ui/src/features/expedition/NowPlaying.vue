<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
const props = defineProps<{ track: { source: string; title: string }; analyser?: AnalyserNode }>()
const bars = ref<HTMLElement>()
const edges = [40, 90, 170, 310, 550, 950, 1700, 3100, 5800, 12000]
watch([bars, () => props.analyser], ([row, meter], _, cleanup) => {
  if (!row || !meter) return
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const data = new Uint8Array(meter.frequencyBinCount)
  const bins = edges.map(hz => Math.min(data.length, Math.round((hz * meter.fftSize) / meter.context.sampleRate)))
  const columns = Array.from(row.querySelectorAll('em'))
  let frame = 0
  function draw() {
    if (!meter || motion.matches) return
    meter.getByteFrequencyData(data)
    columns.forEach((column, index) => {
      let peak = 0
      for (let i = bins[index]; i < bins[index + 1]; i++) peak = Math.max(peak, data[i])
      column.style.transform = 'scaleY(' + (0.12 + 0.88 * (peak / 255) ** 2) + ')'
    })
    frame = requestAnimationFrame(draw)
  }
  function restart() {
    cancelAnimationFrame(frame)
    draw()
  }
  motion.addEventListener('change', restart)
  draw()
  cleanup(() => {
    cancelAnimationFrame(frame)
    motion.removeEventListener('change', restart)
  })
})
const banner = ref<HTMLElement>()
onMounted(() => banner.value?.showPopover?.())
</script>

<template>
  <Teleport to="body">
    <div ref="banner" popover="manual" class="voyage-track" role="status">
      <section>
        <strong>{{ track.title }}</strong>
        <footer>
          {{ track.source }}<i aria-hidden="true"></i>
          <span ref="bars" aria-hidden="true"><em v-for="n in edges.length - 1" :key="n"></em></span>
        </footer>
      </section>
      <aside aria-hidden="true"></aside>
    </div>
  </Teleport>
</template>

<style scoped>
.voyage-track {
  position: fixed;
  inset: max(12px, env(safe-area-inset-top)) 0 auto;
  padding: 0;
  border: 0;
  background: transparent;
  color: white;
  overflow: visible;
  z-index: 9999;
  font: 14px system-ui;
  margin: 0 auto;
  width: min(350px, 94vw);
  display: flex;
  align-items: center;
  animation: show 3.6s both;
  pointer-events: none;
}
/* Clear the top 144px of the scaled 1600 × 900 battle stage. */
:global(body:has(.battle-stage) .voyage-track) {
  top: max(env(safe-area-inset-top), min(9vw, 16vh));
}
section {
  min-width: 0;
  overflow-wrap: anywhere;
  flex: 1;
  margin-left: 32px;
  padding: 10px 19px 11px 46px;
  background: linear-gradient(110deg, #153752, #07192ef5);
  border: 1px solid #84e3e89c;
  border-radius: 8px 22px 8px 8px;
  box-shadow: 0 6px 20px #00153066;
  animation: open 0.54s both;
}
footer {
  display: flex;
  align-items: center;
  gap: 9px;
  font: bold 11px system-ui;
  letter-spacing: 1.4px;
  color: #ffda87;
}
strong {
  text-wrap: balance;
  display: block;
  font-size: 17px;
  line-height: 1.28;
  margin: 0 0 6px;
  animation: cue 0.32s 0.32s both;
}

aside {
  left: 0;
  position: absolute;
  width: 65px;
  aspect-ratio: 1;
  border-radius: 50%;
  background:
    radial-gradient(circle, #081529 4%, #fff2b4 5% 7%, #ff7757 8% 25%, #ffcc72 26% 29%, transparent 30%),
    repeating-radial-gradient(circle, transparent 0 2px, #9eebff24 2.5px 3px),
    conic-gradient(#030e20, #426281 14%, #06162b 23% 55%, #436384 65%, #071425 76%);
  border: 2px solid #ffd37c;
  box-shadow: 0 3px 10px #0008;
  animation: spin 2s linear infinite;
}
i {
  position: relative;
  flex: 1;
  height: 7px;
  background: repeating-linear-gradient(90deg, #98d6df80 0 1px, transparent 1px 5px);
}
i:after {
  content: '';
  position: absolute;
  background: #ffcf6c;
  width: 3px;
  inset: -2px auto -2px 72%;
  box-shadow: 0 0 7px orange;
  animation: tune 0.65s both;
}
span {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 2px;
  height: 14px;
}
em {
  background: #73ecdb;
  width: 3px;
  height: 14px;
  transform: scaleY(0.15);
  transition: transform 65ms linear;
}
@keyframes tune {
  from {
    left: 0;
  }
  70% {
    left: 84%;
  }
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes open {
  from {
    clip-path: inset(0 100% 0 0);
  }
  to {
    clip-path: inset(0);
  }
}
@keyframes cue {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
}
@keyframes show {
  0%,
  100% {
    opacity: 0;
    transform: translateY(-14px);
  }
  7%,
  86% {
    opacity: 1;
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .voyage-track,
  .voyage-track *,
  i::after {
    animation: none;
    transition: none;
  }
}
</style>
