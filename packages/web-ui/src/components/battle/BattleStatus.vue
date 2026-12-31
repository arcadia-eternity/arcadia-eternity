<script setup lang="ts">
import { getNumericAttributeModifier } from '@/utils/modifierStyles'
import { useStatusMarks } from './markVisibility'
import { computed, ref, watch } from 'vue'
import fighterChrome from '@/assets/battle/status/fighter-panel.svg'
import bossChrome from '@/assets/battle/status/spt-panel.svg'
import allyChrome from '@/assets/battle/status/ally-status.svg'
import statusChrome from '@/assets/battle/status/status-chrome.svg'
import HealthRageBar from './HealthRageBar.vue'
import PetIcon from '../PetIcon.vue'
import Mark from './Mark.vue'
import Tooltip from '../SeerTooltip.vue'
import BattlePetStats from './BattlePetStats.vue'
import ModifiedValue from './ModifiedValue.vue'
import type { PlayerMessage } from '@arcadia-eternity/const'
import ElementIcon from './ElementIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { useBattleStore } from '@/stores/battle'
import { petIconProps, petName } from './commandDock'
import i18next from 'i18next'
import { getPetEffectiveness } from '@/utils/typeEffectiveness'

const gameDataStore = useGameDataStore()
const battleStore = useBattleStore()

const props = defineProps<{
  portrait?: boolean
  bossSegments?: number
  player: PlayerMessage
  side: 'left' | 'right'
}>()

const activePet = computed(() => props.player.team?.find(pet => pet.id === props.player.activePet))
const allyPanel = computed(() => props.portrait && props.side === 'left')
const statusMarks = useStatusMarks()
const status = computed(() => statusMarks(activePet.value?.marks ?? []))
const emit = defineEmits<{ stats: [side: 'left' | 'right'] }>()
const statsOpen = ref(false)
watch([() => props.player.activePet, () => props.portrait], () => {
  statsOpen.value = false
})

const markCapacity = 12
const visibleMarkCount = computed(() => {
  const count = status.value.marks.length
  return !props.portrait && count > markCapacity ? markCapacity - 1 : count
})
const visibleMarks = computed(() => status.value.marks.slice(0, visibleMarkCount.value))
const overflowMarks = computed(() => status.value.marks.slice(visibleMarkCount.value))

const portraitTint = computed(() => {
  const other = props.side === 'left' ? battleStore.opponent : battleStore.currentPlayer
  const foe = other && battleStore.getPetById(other.activePet)
  if (activePet.value && foe) return getPetEffectiveness(activePet.value, foe, gameDataStore.elementMultipliers).bgColor
})
</script>

<template>
  <div v-if="activePet" class="battle-status" :class="`battle-status--${side}`" :data-battle-status="side">
    <div
      class="battle-status__panel"
      :class="{
        'battle-status__panel--boss': bossSegments && side === 'right',
        'battle-status__panel--fighter': bossSegments && side === 'left',
      }"
    >
      <img
        :src="
          allyPanel
            ? allyChrome
            : bossSegments
              ? side === 'right'
                ? bossChrome
                : fighterChrome
              : statusChrome
        "
        class="battle-status__chrome"
        alt=""
      />
      <Tooltip
        v-model:show="statsOpen"
        :disabled="portrait"
        instant
        content-class="pet-tip pet-stats-tip"
        portal
        :position="side === 'right' ? 'left' : 'right'"
        class="battle-status__portrait-anchor"
      >
        <template #trigger>
          <button
            type="button"
            class="battle-status__portrait"
            :aria-label="`${petName(activePet)} ${i18next.t('stats.title', { ns: 'webui' })}`"
            :aria-expanded="statsOpen"
            :aria-haspopup="portrait ? 'dialog' : undefined"
            @click="portrait ? emit('stats', side) : (statsOpen = !statsOpen)"
          >
            <span class="battle-status__tint" :class="portraitTint"></span>
            <PetIcon
              v-bind="petIconProps(activePet, gameDataStore)"
              class="battle-status__pet"
              :reverse="side === 'right'"
            />
            <slot name="portrait-badge" :pet="activePet" />
          </button>
        </template>
        <BattlePetStats :pet="activePet" :side="side" />
      </Tooltip>

      <div class="battle-status__name">
        {{ petName(activePet) }}
      </div>
      <div class="battle-status__level">
        <span>LV:</span>
        <ModifiedValue
          :value="activePet.level"
          :attribute-info="getNumericAttributeModifier(activePet.modifierState, 'level')"
          size="sm"
          inline
        />
      </div>
      <span class="battle-status__element flex">
        <ElementIcon v-for="kind in activePet.elements ?? [activePet.element]" :key="kind" :element="kind" :size="17" />
      </span>

      <HealthRageBar
        :ally-panel="allyPanel"
        :boss-segments="bossSegments"
        :boundaries="activePet.boundaries"
        :shields="status.shields"
        :key="activePet.id"
        :current="activePet.currentHp"
        :max="activePet.maxHp"
        :rage="player.rage"
        :maxRage="player.maxRage"
        :reverse="props.side === 'right'"
        :current-hp-modifier-info="getNumericAttributeModifier(activePet.modifierState, 'currentHp')"
        :max-hp-modifier-info="getNumericAttributeModifier(activePet.modifierState, 'maxHp')"
        :rage-modifier-info="getNumericAttributeModifier(player.modifierState, 'rage')"
        :max-rage-modifier-info="getNumericAttributeModifier(player.modifierState, 'maxRage')"
      />

      <div v-if="visibleMarks.length" class="battle-status__marks">
        <Mark v-for="mark in visibleMarks" :key="mark.id" :mark="mark" :replay="battleStore.isReplayMode" pet-mark />
        <details v-if="overflowMarks.length" class="battle-status__more">
          <summary :aria-label="`展开其余 ${overflowMarks.length} 个印记`">+{{ overflowMarks.length }}</summary>
          <div>
            <Mark
              v-for="mark in overflowMarks"
              :key="mark.id"
              :mark="mark"
              :replay="battleStore.isReplayMode"
              pet-mark
            />
          </div>
        </details>
      </div>
    </div>
  </div>
</template>

<style scoped>
.battle-status {
  width: 100%;
  height: 151px;
}
.battle-status__panel {
  position: relative;
  width: var(--status-panel-width);
  height: var(--status-panel-height);
  scale: var(--status-scale);
  transform-origin: top left;
}
.battle-status__chrome {
  position: absolute;
  inset: 0;
  width: 100%;
}
.battle-status--right .battle-status__chrome,
.battle-status--right .battle-status__element {
  scale: -1 1;
}
.battle-status .battle-status__portrait-anchor {
  position: absolute;
  top: 7px;
  left: 6px;
  pointer-events: auto;
}
.battle-status--right .battle-status__portrait-anchor {
  left: auto;
  right: 6px;
}
.battle-status__portrait {
  position: relative;
  display: block;
  width: 72px;
  height: 72px;
  cursor: pointer;
}
.battle-status__tint,
.battle-status__pet {
  position: absolute;
  inset: 0;
}
.battle-status__tint {
  clip-path: polygon(0 14%, 14% 0, 83% 0, 100% 14%, 100% 88%, 86% 100%, 14% 100%, 0 88%);
}
.battle-status__name {
  position: absolute;
  top: 86px;
  left: 4px;
  width: 74px;
  padding-inline: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #52e5f9;
  text-align: center;
  font: 12px/19.6px var(--battle-title);
}
.battle-status--right .battle-status__name {
  left: auto;
  right: 4px;
}
.battle-status__level {
  position: absolute;
  top: 53px;
  left: 88px;
  display: flex;
  gap: 3px;
  align-items: center;
  height: 15px;
  color: #9de8f9;
  font: 11px/1 var(--battle-number);
  text-shadow:
    0 1px 2px #10182c,
    0 0 4px #10182c;
}
.battle-status--right .battle-status__level {
  left: auto;
  right: 88px;
}
.battle-status__element {
  position: absolute;
  top: 51.5px;
  left: 139px;
}
.battle-status--right .battle-status__element {
  left: auto;
  right: 139px;
}
/* Marks hang below the panel in rows of six, mirrored on the right. */
.battle-status__marks {
  --mark-size: 27px;
  position: absolute;
  top: 86px;
  left: 86px;
  display: grid;
  grid-template-columns: repeat(6, var(--mark-size));
  grid-auto-rows: var(--mark-size);
  gap: 7px 5px;
  pointer-events: auto;
}
.battle-status--right .battle-status__marks {
  left: auto;
  right: 86px;
  direction: rtl;
}
.battle-status__marks > * {
  direction: ltr;
}
.battle-status__more {
  position: relative;
}
.battle-status__more summary {
  display: grid;
  place-items: center;
  width: var(--mark-size);
  height: var(--mark-size);
  background: var(--battle-panel-soft);
  color: var(--battle-cyan);
  cursor: pointer;
  font-size: 12px;
  list-style: none;
}
.battle-status--left .battle-status__more > div {
  left: 0;
  right: auto;
}
.battle-status__more > div {
  position: absolute;
  top: 32px;
  right: 0;
  width: 190px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px;
  background: var(--battle-panel);
  border: 1px solid var(--battle-line);
  z-index: 100;
}
.battle-status__panel--boss {
  position: absolute;
  right: 0;
  width: 798px;
  height: 128px;
  scale: 1.25;
  transform-origin: top right;
}
.battle-status__panel--boss .battle-status__chrome {
  scale: 1;
}
.battle-status__panel--boss .battle-status__portrait {
  width: 85px;
  height: 85px;
}
.battle-status__panel--boss .battle-status__name {
  top: 104px;
  width: 90px;
}
.battle-status__panel--boss .battle-status__level {
  right: 104px;
}
.battle-status__panel--boss .battle-status__element {
  right: 159px;
}
.battle-status__panel--boss .battle-status__marks {
  right: 104px;
  top: 73px;
}
.battle-status__panel--fighter {
  width: 374px;
  height: 101px;
  top: 25px;
  scale: 1.25;
}
.battle-status__panel--fighter .battle-status__portrait {
  width: 60px;
  height: 60px;
}
.battle-status__panel--fighter .battle-status__portrait-anchor {
  top: 6px;
  left: 10px;
}
.battle-status__panel--fighter .battle-status__name {
  top: 78px;
}
.battle-status__panel--fighter .battle-status__level {
  top: 15px;
  left: 80px;
}
.battle-status__panel--fighter .battle-status__element {
  top: 13px;
}
.battle-status__panel--fighter .battle-status__marks {
  top: 74px;
}
.battle-portrait .battle-status {
  width: var(--status-width);
}
.battle-portrait .battle-status__marks {
  --mark-size: 37px;
  display: flex;
  top: 73px;
  width: 338px;
  overflow-x: auto;
  gap: 5px;
  scrollbar-width: none;
}
.battle-portrait .battle-status__marks > * {
  flex: none;
}
.battle-portrait .battle-status--left .battle-status__marks {
  top: 0;
}
.battle-portrait .battle-status--left .battle-status__portrait-anchor {
  top: 31px;
}
.battle-portrait .battle-status--left .battle-status__name {
  top: 4px;
}
.battle-portrait .battle-status--left .battle-status__level {
  top: 42px;
}
.battle-portrait .battle-status--left .battle-status__element {
  top: 41px;
}
.battle-portrait .battle-status__name {
  font-size: 14px;
}
.battle-portrait .battle-status__level {
  font-size: 12px;
}
</style>
