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
  <dialog
    ref="dialog"
    class="selection seer-window seer-window--metal seer-ui"
    :aria-label="title"
    @cancel.prevent="emit('close')"
  >
    <header>
      <span class="seer-pet-icon" aria-hidden="true"></span>
      <h2 class="seer-title">{{ title }}</h2>
      <button type="button" class="seer-btn seer-btn--close" aria-label="返回" @click="emit('close')"></button>
    </header>
    <div class="selection-body seer-scroll"><slot /></div>
    <footer v-if="$slots.actions"><slot name="actions" /></footer>
  </dialog>
</template>

<style scoped>
dialog.selection {
  width: min(94rem, 100%);
  height: min(60rem, 100%);
  max-width: none;
  max-height: none;
  margin: auto;
  --seer-surface: #040d1a;
  background: var(--seer-wash), repeating-linear-gradient(transparent 0 9px, #30dafa12 9px 10px), var(--seer-surface);
  font: clamp(14px, 1.28vw, 17px)/1.5 var(--seer-body);
}
.selection::backdrop {
  background: #010718b8;
}
.selection[open] {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
}
.selection > header {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) 34px;
  align-items: center;
  gap: 8px;
  padding: 8px clamp(10px, 2vw, 32px);
}
.selection > header h2 {
  font: clamp(19px, 2.1vw, 29px)/1.25 var(--seer-title);
  justify-self: center;
  width: min(100%, 40rem);
  text-align: center;
  overflow-wrap: anywhere;
}
.selection > footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  padding: 8px 2%;
  gap: 12px;
  border-top: 1px solid var(--seer-rule);
}
.selection-body {
  min-height: 0;
  overflow: auto;
  padding: 2px clamp(6px, 1.5vw, 22px) 6px;
}
.selection :deep(button:disabled) {
  opacity: 0.5;
}
@media (pointer: coarse) {
  .selection-body :deep([data-description-kind][tabindex='0']) {
    min-height: 2rem;
    text-decoration: underline dotted;
    text-underline-offset: 4px;
  }
}
</style>
