<script setup lang="ts">
import { onMounted, useTemplateRef, watchEffect } from 'vue'

const props = defineProps<{ charge: number; active: boolean }>()
const surface = useTemplateRef('surface')

// Draw in units of the button height so the meniscus and bubbles stay round.
function drawWater(ctx: CanvasRenderingContext2D, width: number, charge: number, time: number) {
  const full = charge >= 1
  const t = time * (full ? 1.7 : 1.3)
  ctx.clearRect(0, 0, width, 1)
  ctx.save()
  if (!full) {
    const wave = new Path2D()
    for (let i = 0; i <= 90; i++) {
      const x = i / 90
      const edge = Math.exp(-Math.min(x, 1 - x) * width * 22)
      const sway = Math.sin(8.3 * x - t * 1.48) + 0.38 * Math.sin(15.7 * x + t * 1.77)
      wave.lineTo(x * width, 1 - charge - 0.018 * sway - 0.053 * edge)
    }
    ctx.strokeStyle = '#9bfaff30'
    ctx.lineWidth = 0.064
    ctx.stroke(wave)
    ctx.strokeStyle = '#deffffaa'
    ctx.lineWidth = 0.016
    ctx.stroke(wave)
    wave.lineTo(width, 1)
    wave.lineTo(0, 1)
    ctx.clip(wave)
  }

  const glass = ctx.createLinearGradient(0, 0, 0, 1)
  glass.addColorStop(0, full ? '#39eeff39' : '#51efff0d')
  glass.addColorStop(0.24, '#15cbef0e')
  glass.addColorStop(0.75, full ? '#16d3ff25' : '#0eaeef16')
  glass.addColorStop(0.97, full ? '#2de5ff70' : '#31eaff44')
  glass.addColorStop(1, '#bcffffa0')
  ctx.fillStyle = glass
  ctx.fillRect(0, 0, width, 1)

  // One wide moving light at the bottom, never a surface line at full charge.
  ctx.save()
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.23)
  ctx.translate(width * (0.49 + 0.06 * Math.sin(t * 1.1)), 1.06)
  ctx.scale(width * (0.28 + 0.08 * pulse), 0.7 + 0.22 * pulse)
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  glow.addColorStop(0, '#bbffff')
  glow.addColorStop(0.43, '#2ee9ff64')
  glow.addColorStop(1, '#09baff00')
  ctx.fillStyle = glow
  ctx.globalAlpha = full ? 0.62 + 0.36 * pulse : 0.24
  ctx.fillRect(-1, -1, 2, 1)
  ctx.restore()

  const count = Math.round(width * (full ? 5 : 2))
  for (let i = 0; i < count; i++) {
    const cycle = t * (full ? 0.26 + ((i * 0.137) % 0.3) : 0.14) + i * 0.618
    const age = cycle % 1
    const key = i * 17 + Math.floor(cycle) * 7
    const radius = (0.012 + ((key * 0.173) % 1) ** 2 * 0.052) * (full ? 1 : 0.48)
    const x = ((i + 0.5) * width) / count + 0.05 * Math.sin(key + age * 6)
    const y = 1 - age * charge
    ctx.globalAlpha = Math.sin(Math.PI * age) * (0.3 + ((key * 0.37) % 0.7))
    ctx.lineWidth = radius * 0.22
    ctx.strokeStyle = '#83efffa6'
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = '#efffff'
    ctx.lineWidth = radius * 0.36
    ctx.beginPath()
    ctx.arc(x, y, radius * 0.7, 3.5, 4.7)
    ctx.stroke()
  }
  ctx.restore()
}

onMounted(() => {
  const canvas = surface.value!
  const ctx = canvas.getContext('2d')!
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let level = props.charge
  watchEffect(cleanup => {
    const target = props.charge
    if (!props.active) {
      level = target
      return
    }
    const from = level
    const start = performance.now()
    let frame = 0
    let last = -Infinity
    const draw = (ms: number) => {
      if (ms - last >= 32) {
        last = ms
        const progress = reduced.matches ? 1 : Math.min(1, (ms - start) / 420)
        const ease = progress * progress * (3 - 2 * progress)
        level = progress === 1 ? target : from + (target - from) * ease
        const width = canvas.width / canvas.height
        if (level > 0) drawWater(ctx, width, level, ms / 1000)
        else ctx.clearRect(0, 0, width, 1)
      }
      if (!reduced.matches && (level > 0 || target > 0)) frame = requestAnimationFrame(draw)
    }
    const resize = () => {
      const { width, height } = canvas.getBoundingClientRect()
      if (!width || !height) return
      const density = Math.min(devicePixelRatio, 2)
      canvas.width = Math.round(width * density)
      canvas.height = Math.round(height * density)
      ctx.setTransform(canvas.height, 0, 0, canvas.height, 0, 0)
      cancelAnimationFrame(frame)
      last = -Infinity
      draw(performance.now())
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    reduced.addEventListener('change', resize)
    cleanup(() => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      reduced.removeEventListener('change', resize)
    })
  })
})
</script>
<template><canvas ref="surface" aria-hidden="true" /></template>
<style scoped>
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
</style>
