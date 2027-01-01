<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  value: number
  artwork: ReadonlyMap<string, HTMLImageElement>
  type: 'normal' | 'blue' | 'red'
  crit?: boolean
}>()

const tip = computed(() => (props.crit ? 'crit' : props.type === 'normal' ? undefined : props.type))
const labels = { crit: '暴击', red: '克制', blue: '微弱' }

// HpDecreaseAnimation places each symbol by its registration point, not its visible bounds.
const layout = computed(() => {
  const keys = ['minus', ...String(props.value)]
  const start = tip.value ? 1 : 0
  const count = keys.length + start
  const x = (100 - 30 * count) >> 1
  const y = (100 - 38 - 2 * count) >> 1
  const digits = keys.map((key, i) => {
    const slot = i + start
    return { key, x: x + 30 * slot, y: y + 2 * slot, src: props.artwork.get('digit:' + key)?.src }
  })
  return { digits, tipX: x - 10, tipY: y + 10 }
})
const background = computed(() => props.artwork.get('damage:' + props.type)?.src)
</script>

<template>
  <div class="battle-damage" :aria-label="`伤害 ${value}`">
    <img v-if="background" :src="background" alt="" class="battle-damage__background" />
    <svg width="100" height="100" overflow="visible" aria-hidden="true">
      <use v-if="!background" :href="'#fp-damage-' + type" />
      <template v-if="tip">
        <title>{{ labels[tip] }}</title>
        <use :href="'#fp-tip-' + tip" :x="layout.tipX" :y="layout.tipY" />
      </template>
      <template v-for="(glyph, i) in layout.digits" :key="i">
        <use v-if="!glyph.src" :href="'#fp-digit-' + glyph.key" :x="glyph.x" :y="glyph.y" />
      </template>
    </svg>
    <template v-for="(glyph, i) in layout.digits" :key="i">
      <img v-if="glyph.src" :src="glyph.src" alt="" :style="{ left: glyph.x + 'px', top: glyph.y + 'px' }" />
    </template>
  </div>
</template>

<style scoped>
.battle-damage {
  position: absolute;
  width: 100px;
  height: 100px;
  pointer-events: none;
  z-index: 1002;
}
.battle-damage svg {
  overflow: visible;
}
.battle-damage img {
  position: absolute;
  max-width: none;
  width: 35.8px;
  height: 38px;
  object-fit: contain;
}
.battle-damage .battle-damage__background {
  left: -14.6px;
  top: -1px;
  width: 150.6px;
  height: 103.95px;
}
</style>
