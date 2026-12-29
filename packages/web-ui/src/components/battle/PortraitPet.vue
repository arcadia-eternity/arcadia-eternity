<script setup lang="ts">
import { computed } from 'vue'
import type { PetMessage } from '@arcadia-eternity/const'
import { useGameDataStore } from '@/stores/gameData'
import { petMatchup, petStat } from './commandDock'
import PetIcon from '../PetIcon.vue'
import ElementIcon from './ElementIcon.vue'
const props = defineProps<{ pet: PetMessage; foe?: PetMessage; compact?: boolean; side?: string }>()
const data = useGameDataStore()
const species = computed(() => (props.pet.isUnknown ? undefined : data.getSpecies(props.pet.speciesID)))
function value(key: 'currentHp' | 'maxHp' | 'level') {
  return petStat(props.pet, key)
}
const rates = computed(() => {
  if (props.compact || (!props.side && value('currentHp') <= 0)) return []
  const matchup = petMatchup(props.pet, props.foe, data.elementMultipliers)
  return matchup
    ? [
        { label: '攻', value: matchup.attack },
        { label: '受', value: matchup.guard },
      ]
    : []
})
</script>
<template>
  <span class="face" :class="{ dead: !pet.isUnknown && value('currentHp') <= 0 }">
    <PetIcon
      :species="species"
      :id="species?.num"
      :skin-id="pet.skinId"
      :original-species-id="pet.originalSpeciesID"
      :is-unknown="pet.isUnknown"
    />
    <span v-if="!compact && !pet.isUnknown" class="kinds"
      ><ElementIcon v-for="kind in pet.elements ?? [pet.element]" :key="kind" :element="kind" :size="side ? 23 : 19"
    /></span>
  </span>
  <span v-if="!compact" class="identity" :class="{ heading: side }">
    <span class="name"
      >{{ pet.isUnknown ? '未知精灵' : pet.name }}<small v-if="side">{{ side }}精灵</small></span
    >
    <template v-if="!pet.isUnknown">
      <span class="hp">LV.{{ value('level') }} HP {{ value('currentHp') }} / {{ value('maxHp') }}</span>
      <span class="meter seer-meter" :style="{ '--value': (100 * value('currentHp')) / value('maxHp') + '%' }" />
    </template>
    <span class="rates" v-if="rates.length"
      ><span
        v-for="r in rates"
        :key="r.label"
        :data-side="r.label"
        :data-scale="Math.sign(r.value - 1)"
        :class="{ zero: r.value === 0 }"
        :aria-label="(r.label === '攻' ? '进攻' : '承伤') + ' ×' + r.value"
      >
        <svg v-if="r.label === '攻'" aria-hidden="true" viewBox="0 0 20 20">
          <path
            fill="currentColor"
            d="M2 16l3.7-3.7-2-2L5 9l2 1.2L15.5 2 19 1l-1 4-8.2 8 1.3 2L10 16.4l-2.3-2.2L4 18l-.2 1.5L.5 16.2Z"
          />
          <path stroke="#ffffff86" d="M17 3 7 13" />
        </svg>
        <svg v-else aria-hidden="true" viewBox="0 0 20 20">
          <path fill="currentColor" d="M10 1 18 4v6q0 5-8 9-8-4-8-9V4z" />
          <path fill="#02122c88" d="M10 4 5 6v4q0 3 5 5.5Z" /></svg
        >×{{ r.value }}</span
      ></span
    >
  </span>
</template>
<style scoped>
.face {
  display: block;
  flex: none;
  position: relative;
  border-radius: 6px;
  width: var(--portrait-size, 45px);
  height: var(--portrait-size, 45px);
  background: #123357;
}
.face.dead {
  filter: grayscale(1);
  opacity: 0.6;
}
.face :deep(.pet-icon) {
  height: 100%;
  width: 100%;
  border-radius: inherit;
  overflow: hidden;
}
.face .kinds {
  display: flex;
  position: absolute;
  top: -5px;
  left: -5px;
  filter: drop-shadow(0 1px 1px black);
}
.identity {
  display: contents;
}
.heading {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  flex: 1;
  min-width: 0;
  gap: 3px 6px;
  line-height: 1.1;
  text-align: left;
}
.heading .hp,
.heading .meter {
  grid-column: 1/-1;
}
.name {
  font: 16px/1.2 var(--battle-title);
  color: #6ff3ff;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.hp {
  font:
    10px/1.3 Arial,
    sans-serif;
  color: #cbfc8d;
  translate: 0 -1.5px;
}
.meter {
  height: 5px;
}
.rates {
  display: flex;
  align-items: center;
  gap: 5px;
  font:
    12px/1.9 Arial,
    sans-serif;
  white-space: nowrap;
}
.rates span {
  display: flex;
  align-items: center;
  gap: 2px;
  color: #cfdfec;
}
.rates svg {
  filter: drop-shadow(0 1px 1px #010811);
  width: 12px;
  height: 12px;
}
.rates [data-side='攻'][data-scale='1'] {
  color: var(--match-strong);
}
.rates [data-side='攻'][data-scale='-1'] {
  color: var(--match-weak);
}
.rates [data-side='攻'].zero {
  color: var(--match-null);
}
.rates [data-side='受'][data-scale='1'] {
  color: var(--match-vulnerable);
}
.rates [data-side='受'][data-scale='-1'] {
  color: var(--match-resist);
}
.rates [data-side='受'].zero {
  color: var(--match-immune);
}
.heading .rates {
  grid-area: 1 / 2;
  font-size: 12px;
  gap: 8px;
}
.heading .rates svg {
  width: 15px;
  height: 15px;
}
.heading .name {
  font-size: 19px;
}
.heading small {
  margin-left: 9px;
  font: 12px var(--battle-title);
  color: #abcede;
}
.heading .hp {
  font: 14px/1.2 var(--battle-body);
}
.heading .meter {
  height: 4px;
}
</style>
