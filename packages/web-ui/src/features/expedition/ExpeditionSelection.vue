<script setup lang="ts">
import { onMounted, provide, ref } from 'vue'
import { battleTooltipPortalKey } from '@/symbol/battleTooltip'

defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)
// A modal sits above body-level teleports, regardless of their z-index.
provide(battleTooltipPortalKey, { container: dialog, scale: ref(1), toggleOnTap: true })
onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog ref="dialog" class="selection" :aria-label="title" @cancel.prevent="emit('close')">
    <header>
      <button type="button" @click="emit('close')">‹ 返回</button>
      <h2>{{ title }}</h2>
    </header>
    <div class="selection-body"><slot /></div>
    <footer v-if="$slots.actions"><slot name="actions" /></footer>
  </dialog>
</template>

<style scoped>
.selection {
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: #0c1b2d;
  color: #eef6ff;
}
.selection[open] {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
}
.selection header,
.selection footer {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.75rem clamp(1rem, 5vw, 4rem);
  background: #142a43;
}
.selection h2 {
  margin: 0;
  font-size: 1.25rem;
}
.selection footer {
  justify-content: flex-end;
}
.selection-body {
  overflow: auto;
  padding: 1rem clamp(1rem, 5vw, 4rem);
}
.selection :deep(.party-strip) {
  position: sticky;
  top: -1rem;
  z-index: 1;
  background: #0c1b2d;
}
.selection :deep(button) {
  border: 1px solid #566f8b;
  border-radius: 0.5rem;
  background: #1c3856;
  color: inherit;
  padding: 0.5rem 0.75rem;
}
.selection :deep(button[aria-pressed='true']) {
  border-color: #99d4ff;
  background: #294f75;
}
.selection :deep(button:disabled) {
  opacity: 0.5;
}
.selection :deep(.selection-grid) {
  display: grid;
  gap: 0.75rem;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
}
.selection :deep(.selection-options) {
  display: grid;
  gap: 0.5rem;
  align-content: start;
}
@media (pointer: coarse) {
  .selection-body :deep([data-description-kind][tabindex='0']) {
    min-height: 2rem;
    padding-inline: 0.35rem;
    border-radius: 0.4rem;
    background: rgb(255 255 255 / 9%);
    box-shadow: inset 0 -1px currentColor;
  }
}
</style>
