<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Capsule } from '@arcadia-eternity/expedition'
import CapsuleArt from './CapsuleArt.vue'
const props = defineProps<{
  portrait?: boolean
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
  <div v-if="portrait" class="pocket seer-scroll">
    <div class="pocket-page" v-for="n in last + 1" :key="n">
      <button
        v-for="item in items.slice((n - 1) * size, n * size)"
        :key="item.key"
        :aria-label="item.name + ' × ' + item.quantity"
        :aria-description="item.detail"
        :disabled="!item.enabled"
        @click="emit('use', item.key)"
      >
        <CapsuleArt :item="item.key" /><span>{{ item.name }}</span
        ><b>×{{ item.quantity }}</b>
      </button>
    </div>
  </div>
  <div v-else class="tray">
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
        <b v-if="item.quantity > 1">{{ item.quantity }}</b>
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
.pocket {
  height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-snap-type: y mandatory;
}
.pocket-page {
  height: 100%;
  display: grid;
  grid-template: repeat(3, minmax(0, 1fr)) / repeat(3, minmax(0, 1fr));
  gap: 7px;
  scroll-snap-align: start;
  scroll-snap-stop: always;
}
.pocket-page button {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  position: relative;
  border: 1px solid #47c8da;
  color: #c6f4ff;
  border-radius: 9px;
  background: linear-gradient(155deg, #26415b, #051326 52%, #0f2c45);
  font: 13px var(--battle-body);
}
.pocket-page .capsule-art {
  width: 38px;
  height: 38px;
  margin-bottom: 3px;
}
.pocket-page b {
  position: absolute;
  top: 5px;
  right: 6px;
  font-size: 11px;
  color: white;
}
.pocket-page button:disabled {
  opacity: 0.56;
}

/* FramePlayer ItemPanel: 60px slots, 73px pitch, second row 20px lower. */
.tray {
  max-width: 928px;
  margin: auto;
  display: grid;
  grid-template-columns: 15fr repeat(9, 60fr) 11fr;
  column-gap: calc(100% * 13 / 696);
  aspect-ratio: 696 / 70;
  align-items: start;
  isolation: isolate;
}
.cell {
  position: relative;
  aspect-ratio: 1;
  border-radius: 16.67%;
  background: #0e1525;
  box-shadow: inset 0 0 0 1.3px #3ee;
  display: grid;
  place-items: center;
}
.cell::before {
  content: '';
  position: absolute;
  inset: 1px;
  border-radius: inherit;
  background: linear-gradient(135deg, #ccffff4d 0%, transparent 48%);
  mask: radial-gradient(ellipse 92% 115% at 108% 105%, transparent 99%, #000);
}
.cell:nth-child(odd) {
  transform: translateY(33.333%);
}
.cell > span {
  color: #66e9f799;
  font: 900 57px/1 sans-serif;
  transform: rotate(-10deg);
}
.cell button {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  cursor: pointer;
}
.cell .capsule-art {
  width: 100%;
  height: 100%;
}
.cell b {
  position: absolute;
  bottom: 0;
  right: 1px;
  font: 21px/1 var(--battle-number);
  color: white;
  paint-order: stroke fill;
  -webkit-text-stroke: 3px #041020;
}
.cell:has(button:is(:hover, :focus-visible)) {
  z-index: 1;
}
.cell [aria-disabled='true'] {
  cursor: default;
}
[aria-disabled='true'] .capsule-art {
  filter: grayscale(0.8);
  opacity: 0.65;
}
.tip {
  display: none;
  position: absolute;
  pointer-events: none;
  bottom: calc(100% + 12px);
  left: -10px;
  width: 146px;
  padding: 7px 9px 10px;
  text-align: left;
  background: #10161b;
  border: 2px solid #52e5f9;
  border-radius: 8px;
  color: #6ff;
  font: 16px/1.35 var(--battle-body);
}
.tip strong {
  display: block;
  color: #ffff66;
  font: 18px/1.2 var(--battle-body);
}
.tip::after {
  content: '';
  position: absolute;
  left: 22px;
  bottom: -10px;
  border: solid #52e5f9;
  border-width: 0 2px 2px 0;
  background: #10161b;
  width: 16px;
  height: 16px;
  transform: rotate(45deg);
}
button:is(:hover, :focus-visible) .tip {
  display: block;
}
.arrow {
  display: grid;
  place-items: center;
  align-self: stretch;
  cursor: pointer;
  transform: translateY(26%);
}
.arrow::before {
  content: '';
  width: 18px;
  aspect-ratio: 13 / 27;
  clip-path: polygon(100% 0, 100% 30%, 59% 50%, 100% 70%, 100% 100%, 0 50%);
  background: #52e5f9;
}
.next {
  transform: translateY(7%) scaleX(-1);
}
.arrow:enabled:hover::before {
  background: #9ef1fa;
  scale: 1.1;
}
.arrow:disabled {
  cursor: default;
}
</style>
