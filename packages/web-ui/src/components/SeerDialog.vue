<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{ title: string; closeLabel?: string; keepOnBackdrop?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLDialogElement>()

onMounted(() => panel.value!.showModal())
onBeforeUnmount(() => panel.value!.close())

function onBackdrop(event: MouseEvent) {
  if (props.keepOnBackdrop) return
  const { left, right, top, bottom } = panel.value!.getBoundingClientRect()
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) emit('close')
}
</script>

<template>
  <dialog
    ref="panel"
    class="seer-dialog seer-window seer-window--metal seer-ui seer-controls"
    :aria-label="title"
    @cancel.prevent="emit('close')"
    @click.self="onBackdrop"
    @keydown.stop
  >
    <span class="seer-hex seer-hex--frame" aria-hidden="true"></span>
    <header class="seer-console">
      <h2 class="seer-title">{{ title }}</h2>
      <button
        type="button"
        class="seer-btn seer-btn--close"
        :aria-label="closeLabel ?? '关闭'"
        @click="emit('close')"
      ></button>
    </header>
    <div class="seer-dialog-body seer-scroll"><slot /></div>
    <footer v-if="$slots.footer" class="seer-dialog-actions"><slot name="footer" /></footer>
  </dialog>
</template>
