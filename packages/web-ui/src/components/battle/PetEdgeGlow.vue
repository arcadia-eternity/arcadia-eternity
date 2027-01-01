<script setup lang="ts">
import { useTemplateRef, watchEffect } from 'vue'
import { usePreferredReducedMotion } from '@vueuse/core'

const props = defineProps<{ active: boolean }>()
const canvas = useTemplateRef<HTMLCanvasElement>('surface')
const motion = usePreferredReducedMotion()

watchEffect(cleanup => {
  const surface = canvas.value
  if (!surface || !props.active || motion.value === 'reduce') return
  const ctx = surface.getContext('2d')!
  let frame = 0
  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry!.contentRect
    cancelAnimationFrame(frame)
    if (!width || !height) return
    const density = Math.min(devicePixelRatio, 2)
    surface.width = Math.round(width * density)
    surface.height = Math.round(height * density)
    ctx.setTransform(surface.width / width, 0, 0, surface.height / height, 0, 0)
    ctx.lineCap = 'round'

    // One dash per half perimeter keeps the two glints opposite, including on corners.
    const radius = 8
    const path = new Path2D()
    path.roundRect(1, 1, width - 2, height - 2, radius)
    const period = width + height - 4 + (Math.PI - 4) * radius
    const draw = (now: number) => {
      ctx.clearRect(0, 0, width, height)
      const travel = ((now % 1600) / 1600) * period
      const stroke = (back: number, front: number, thickness: number, alpha: number) => {
        ctx.setLineDash([back + front, period - back - front])
        ctx.lineDashOffset = back - travel
        ctx.lineWidth = thickness
        ctx.globalAlpha = alpha
        ctx.stroke(path)
      }

      // Build the soft halo and tapered crest on the same arc, without a blur pass.
      ctx.strokeStyle = '#43d7e3'
      stroke(68, 10, 12, 0.06)
      stroke(53, 8, 8, 0.09)
      stroke(38, 6, 5, 0.13)
      for (let i = 16; i > 0; i--) stroke(22 + 3.5 * i, 6 + 0.55 * i, 2, 1 / i)
      ctx.strokeStyle = '#bcf0f5'
      for (let i = 8; i > 0; i--) stroke(2.75 * i, i, 2, 1 / i)
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
  })
  observer.observe(surface)
  cleanup(() => {
    observer.disconnect()
    cancelAnimationFrame(frame)
  })
})
</script>

<template>
  <canvas ref="surface" v-show="active && motion !== 'reduce'" class="pet-glow" aria-hidden="true" />
</template>

<style scoped>
.pet-glow {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
</style>
