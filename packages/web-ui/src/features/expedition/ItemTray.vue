<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Capsule } from '@arcadia-eternity/expedition'
import CapsuleArt from './CapsuleArt.vue'
const props = defineProps<{
  items: readonly { key: Capsule; name: string; detail: string; quantity: number; enabled: boolean }[]
}>()
const emit = defineEmits<{ use: [key: Capsule] }>()
const size = 9
const page = ref(0)
const last = computed(() => Math.max(0, Math.ceil(props.items.length / size) - 1))
watch(last, n => {
  page.value = Math.min(n, page.value)
})
const slots = computed(() => Array.from({ length: size }, (_, i) => props.items[page.value * size + i]))
</script>
<template>
  <div class="tray">
    <button class="arrow" aria-label="上一页胶囊" :disabled="page === 0" @click="page--"></button>
    <div v-for="(item, i) of slots" :key="i" class="cell">
      <button
        v-if="item"
        :aria-label="item.name + ' × ' + item.quantity"
        :aria-description="item.detail"
        :aria-disabled="!item.enabled"
        @click="item.enabled && emit('use', item.key)"
      >
        <CapsuleArt :item="item.key" />
        <b>{{ item.quantity }}</b>
        <span class="tip" role="tooltip"
          ><strong>{{ item.name }}</strong
          >{{ item.detail }}</span
        >
      </button>
      <span v-else aria-hidden="true">?</span>
    </div>
    <button class="arrow next" aria-label="下一页胶囊" :disabled="page === last" @click="page++"></button>
  </div>
</template>
<style scoped>
.tray {
  max-width: 910px;
  margin: auto;
  display: grid;
  grid-template-columns: 3fr repeat(9, 6.3fr) 3fr;
  gap: 1.39%;
  align-items: center;
  padding: 0 0 2.8%;
  isolation: isolate;
}
.cell {
  position: relative;
  aspect-ratio: 63/62;
  border-radius: 21%;
  border: 2px solid #47c8ee;
  box-shadow:
    0 2px 3px #0009,
    inset 0 0 0 2px #0b5e8d,
    inset 0 1px 12px #86ecffb0;
  background: linear-gradient(160deg, #85edff77, #0b94c766 46%, #06547c99 47%, #0b9dc588);
  display: grid;
  place-items: center;
}
.cell:nth-child(odd) {
  transform: translateY(32%);
}
.cell > span {
  font: bold 36px/1 sans-serif;
  color: #88deee60;
  text-shadow: 0 1px 0 #07354c60;
}
.cell button {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  cursor: pointer;
}
.cell svg {
  width: 86%;
  margin: 0 auto;
  filter: drop-shadow(0 2px 2px #051b3aab);
}
.cell b {
  position: absolute;
  bottom: -1px;
  right: 4px;
  font: 900 19px/1.1 sans-serif;
  color: #fff;
  paint-order: stroke fill;
  -webkit-text-stroke: 3px #062044;
}
.cell:has(button:is(:hover, :focus-visible)) {
  z-index: 1;
  border-color: #fded91;
  box-shadow:
    inset 0 0 10px #ffdb56,
    0 0 10px #fff6ad77;
}
.cell [aria-disabled='true'] {
  cursor: default;
}
[aria-disabled='true'] svg {
  filter: grayscale(0.8);
  opacity: 0.65;
}
.tip {
  display: none;
  position: absolute;
  pointer-events: none;
  bottom: calc(100% + 102px);
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  padding: 10px 16px;
  text-align: left;
  background: #08294bf5;
  border: 2px solid #64e1ff;
  box-shadow: 0 4px 8px #03162ea6;
  border-radius: 10px;
  color: #d4f8ff;
  font-size: 17px;
}
.tip strong {
  display: block;
  color: #ffe878;
  font-size: 19px;
}
.cell:nth-child(odd) .tip {
  bottom: calc(132% + 102px);
}
.tip:after {
  content: '';
  position: absolute;
  bottom: -9px;
  left: calc(50% - 8px);
  border: solid #64e1ff;
  border-width: 0 2px 2px 0;
  background: #08294b;
  width: 15px;
  height: 15px;
  transform: rotate(45deg);
}
button:is(:hover, :focus-visible) .tip {
  display: block;
}
.arrow {
  height: 100%;
  display: grid;
  place-items: center;
  cursor: pointer;
  transform: translateY(16%);
}
.arrow:before {
  content: '';
  width: 60%;
  aspect-ratio: 16/29;
  clip-path: polygon(100% 0, 100% 28%, 49% 50%, 100% 72%, 100% 100%, 0 50%);
  background: linear-gradient(#bafcff, #23ccff);
}
.next:before {
  transform: scaleX(-1);
}
.arrow:disabled {
  opacity: 0.4;
  cursor: default;
}
</style>
