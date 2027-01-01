<script setup lang="ts">
import { nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import BattleGlyph from './BattleGlyph.vue'
const props = defineProps<{ title: string; step?: number; nested?: boolean; fixed?: boolean }>()
const emit = defineEmits<{ close: []; back: [] }>()
const sheet = useTemplateRef('sheet')
const expanded = ref(false)
watch([() => props.step, () => props.title, expanded], async () => {
  const el = sheet.value!
  const from = el.offsetHeight
  await nextTick()
  el.getAnimations()
    .find(a => a.id === 'resize')
    ?.cancel()
  const to = el.offsetHeight
  if (from !== to && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    el.animate([{ height: from + 'px' }, { height: to + 'px' }], { id: 'resize', duration: 210, easing: 'ease-out' })
})

function back() {
  if (props.nested) emit('back')
  else emit('close')
}
let startY = 0
function grab(e: PointerEvent) {
  startY = e.clientY
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function release(e: PointerEvent) {
  const delta = e.clientY - startY
  if (delta > 36) emit('close')
  else if (props.fixed) return
  else if (delta < -20) expanded.value = true
  else if (Math.abs(delta) < 6) expanded.value = !expanded.value
}
onMounted(() => sheet.value!.focus({ preventScroll: true }))
</script>
<template>
  <div class="portrait-shade" @click.self="emit('close')">
    <section
      ref="sheet"
      class="portrait-sheet"
      :class="{ expanded }"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      tabindex="-1"
      @keydown.esc.stop.prevent="back"
    >
      <button
        class="grip"
        :aria-label="fixed ? '关闭属性' : '调整高度'"
        @pointerdown="grab"
        @pointerup="release"
        @click.prevent="fixed ? emit('close') : !$event.detail && (expanded = !expanded)"
      ></button>
      <button v-if="nested" class="back" aria-label="返回精灵详情" @click="back">‹</button>
      <button class="close-sheet" aria-label="关闭详情" @click="emit('close')"><BattleGlyph name="close" /></button>

      <slot :expanded="expanded" />
    </section>
  </div>
</template>
