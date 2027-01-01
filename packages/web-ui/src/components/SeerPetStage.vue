<script setup lang="ts">
import { useId } from 'vue'

const model = defineModel<boolean>({ required: true })
const modeName = useId()
</script>

<template>
  <div class="preview">
    <div class="toolbar">
      <slot name="forms" />
      <div class="seer-choices" role="radiogroup" aria-label="预览方式">
        <label class="seer-tab"><input v-model="model" :name="modeName" type="radio" :value="true" />战斗模型</label>
        <label class="seer-tab"><input v-model="model" :name="modeName" type="radio" :value="false" />立绘</label>
      </div>
    </div>
    <div class="viewport">
      <div class="seer-radar seer-radar--segments" aria-hidden="true"></div>
      <slot />
    </div>
    <div v-if="model" class="actions"><slot name="actions" /></div>
  </div>
</template>

<style scoped>
.preview {
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--seer-rule);
  border-radius: 10px;
  background: var(--seer-ink);
}
.toolbar,
.actions,
.seer-choices {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.viewport {
  position: relative;
  display: grid;
  place-items: center;
  overflow: hidden;
  aspect-ratio: 610 / 530;
  width: 100%;
  max-height: clamp(220px, 36vh, 410px);
}
.viewport .seer-radar {
  position: absolute;
  height: 92%;
  opacity: 0.48;
  pointer-events: none;
}
.actions :slotted(.seer-btn) {
  min-height: 28px;
  padding: 3px 9px;
  font-size: 14px;
}
</style>
