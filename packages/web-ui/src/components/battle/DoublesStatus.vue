<script setup lang="ts">
import i18next from 'i18next'
import { computed, inject } from 'vue'
import type { PlayerMessage } from '@arcadia-eternity/const'
import { useGameDataStore } from '@/stores/gameData'
import { useBattleStore } from '@/stores/battle'
import PetIcon from '../PetIcon.vue'
import BattleBarNumber from './BattleBarNumber.vue'
import ElementIcon from './ElementIcon.vue'
import Mark from './Mark.vue'
import { hiddenBattleMarks } from './markVisibility'
import { shieldLayers } from './shieldLayers'
import mainHp from '@/assets/battle/doubles/main-hp.svg'
import mainRage from '@/assets/battle/doubles/main-rage.svg'
import partnerHp from '@/assets/battle/doubles/partner-hp.svg'
import partnerRage from '@/assets/battle/doubles/partner-rage.svg'

const props = defineProps<{ player: PlayerMessage; side: 'left' | 'right'; actor?: string; alliedPet?: string }>()
const data = useGameDataStore()
const battle = useBattleStore()
const hidden = inject(hiddenBattleMarks, undefined)
const fighters = computed(() =>
  (props.player.fieldPets ?? props.player.activePets)?.flatMap(entry => {
    const pet = props.player.team?.find(member => member.id === entry.id)
    if (!pet) return []
    const marks = pet.marks.filter(mark => !hidden?.has(mark.baseId))
    const shield = shieldLayers(pet.marks, id => data.getMark(id)?.presentation?.shieldColor).reduce(
      (n, s) => n + s.amount,
      0,
    )
    const defeated = !props.player.activePets?.some(active => active.id === entry.id)
    return [{ pet, marks, shield, defeated, ...entry }]
  }),
)
function fill(value: number, max: number) {
  return { clipPath: `inset(0 ${100 - 100 * Math.min(1, Math.max(0, value / Math.max(1, max)))}% 0 0)` }
}
</script>
<template>
  <section class="doubles-status" :class="side" :data-battle-status="side">
    <div
      v-for="({ pet, marks, shield, rage, maxRage, defeated }, index) in fighters"
      :key="pet.id"
      class="fighter"
      :class="{ partner: index === 1, defeated, acting: !defeated && actor === pet.id }"
      :data-fighter="pet.name"
      :aria-current="!defeated && actor === pet.id"
    >
      <div class="art">
        <img class="hp" :src="index ? partnerHp : mainHp" :style="fill(pet.currentHp, pet.maxHp)" alt="" />
        <img class="rage" :src="index ? partnerRage : mainRage" :style="fill(rage, maxRage)" alt="" />
      </div>
      <PetIcon
        class="portrait"
        :id="data.getSpecies(pet.speciesID)?.num"
        :species="data.getSpecies(pet.speciesID)"
        :skin-id="pet.skinId"
        :original-species-id="pet.originalSpeciesID"
        :is-unknown="pet.isUnknown"
      />
      <span v-if="$slots['portrait-badge']" class="portrait-badge">
        <slot name="portrait-badge" :pet="pet" />
      </span>
      <span v-if="defeated" class="level">战败</span>
      <span v-else-if="alliedPet === pet.id" class="level allied">友军 {{ pet.level }}级</span>
      <span v-else class="level">Lv. {{ pet.level }}</span>
      <span class="name">{{
        pet.fusion ? i18next.t(pet.speciesID + '.name', { ns: 'species', defaultValue: pet.name }) : pet.name
      }}</span>
      <span class="element flex"
        ><ElementIcon v-for="kind in pet.elements ?? [pet.element]" :key="kind" :element="kind" :size="index ? 15 : 22"
      /></span>
      <b class="hp-label">HP</b><b class="rage-label">怒</b>
      <BattleBarNumber class="hp-value" kind="hp" :value="`${pet.currentHp}/${pet.maxHp}`" />
      <BattleBarNumber class="rage-value" kind="rage" :value="`${rage}/${maxRage}`" />
      <div class="effects seer-scroll">
        <span v-if="shield" class="shield">盾 {{ shield }}</span>
        <Mark v-for="mark in marks" :key="mark.id" :mark="mark" pet-mark :replay="battle.isReplayMode" />
      </div>
    </div>
  </section>
</template>
<style scoped>
.doubles-status {
  grid-column: 1;
  position: relative;
  width: 425px;
  height: 120px;
  transform: scale(1.4);
  transform-origin: top left;
  color: white;
  font-weight: 800;
  filter: drop-shadow(0 2px 2px #00142862);
}
.right {
  grid-column: 3;
  justify-self: end;
  transform-origin: top left;
  transform: translateX(100%) scale(-1.4, 1.4);
}
.fighter {
  position: absolute;
  left: 0;
  top: 0;
  --frame-width: 258.4px;
  width: var(--frame-width);
  height: 114.4px;
}
.fighter.partner {
  left: 255px;
  top: 3px;
  --frame-width: 164.9px;
  height: 83.5px;
}
.fighter > *,
.art img {
  position: absolute;
}
.art {
  --frame: url('@/assets/battle/doubles/main.svg');
  inset: 0;
  background: var(--frame) center / 100% 100% no-repeat;
}
.partner .art {
  --frame: url('@/assets/battle/doubles/partner.svg');
}
.right .fighter > :not(.art, .portrait) {
  transform: scaleX(-1);
}
.hp,
.rage {
  transition: clip-path 0.32s ease-out;
}
.hp {
  width: calc(100% - var(--frame-width) + 131.8px);
  height: 18.2px;
  left: 115px;
  top: 9px;
}
.rage {
  width: calc(100% - var(--frame-width) + 118.5px);
  height: 11.65px;
  left: 115px;
  top: 32px;
}
.partner .hp {
  width: calc(100% - var(--frame-width) + 76.95px);
  height: 8px;
  left: 79px;
  top: 6px;
}
.partner .rage {
  width: calc(100% - var(--frame-width) + 69px);
  height: 5px;
  left: 79px;
  top: 18px;
}
.portrait {
  left: 6px;
  top: 6px;
  width: 72px;
  height: 65px;
  object-fit: contain;
  overflow: hidden;
  border-radius: 6px;
}
.partner .portrait {
  left: 9px;
  top: 4px;
  width: 52px;
  height: 41px;
}
.portrait-badge {
  left: 5px;
  top: 5px;
  width: 20px;
  height: 20px;
}
.partner .portrait-badge {
  left: 6px;
  top: 3px;
  scale: 0.8;
}
.level,
.name {
  left: 2px;
  width: 80px;
  text-align: center;
  line-height: 17px;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.level {
  top: 69px;
  color: #abedff;
  font-style: italic;
}
.allied {
  color: var(--battle-gold);
  font-style: normal;
}
.defeated .portrait {
  filter: grayscale(1);
}
.defeated .level {
  color: #ffb3a8;
  font-style: normal;
}
.name {
  top: 90px;
  color: #7ceaff;
}
.partner .level,
.partner .name {
  width: 66px;
  font-size: 11px;
}
.partner .name {
  top: 62px;
}
.partner .level {
  top: 42px;
}
.acting .name {
  color: #ffe873;
  text-shadow: 0 0 6px #ff8908;
}
.acting .portrait {
  outline: 2px solid #ffdf62;
  box-shadow: 0 0 9px 2px #ffbd23;
}
.element {
  left: 67px;
  top: 50px;
}
.partner .element {
  left: 54px;
  top: 32px;
}
.hp-label,
.rage-label {
  font-size: 14px;
  line-height: 17px;
  width: 26px;
  text-align: center;
  color: #81e71e;
  left: 85px;
  top: 10px;
  font-style: italic;
}
.rage-label {
  top: 30px;
  color: #ffa229;
}
.partner b {
  left: 64px;
  width: 14px;
  font-size: 9px;
  line-height: 10px;
  top: 4px;
}
.partner .rage-label {
  top: 15px;
}
.hp-value,
.rage-value {
  left: 114px;
  width: 115px;
  justify-content: center;
  top: 12px;
  color: #fff;
  filter: drop-shadow(0 1px 1px #152339);
}
.rage-value {
  top: 32px;
}
.partner .hp-value,
.partner .rage-value {
  left: 76px;
  width: 73px;
  top: 3px;
  scale: 0.76;
}
.partner .rage-value {
  top: 15px;
}
.effects {
  left: 95px;
  top: 55px;
  display: flex;
  max-height: 62px;
  overflow-y: auto;
  align-content: flex-start;
  gap: 4px;
  padding: 1px 0 3px;
  flex-wrap: wrap;
  width: 155px;
  pointer-events: auto;
  align-items: center;
}
.partner .effects {
  left: 72px;
  top: 31px;
  width: 93px;
  max-height: 55px;
}
.effects > [data-tooltip-parent] {
  display: flex;
}
.effects :deep(.battle-mark__trigger) {
  width: 26px;
  height: 26px;
}
.effects :deep(.battle-mark__stack) {
  font-size: 10px;
  line-height: 11px;
  min-width: 12px;
}
.partner .effects :deep(.battle-mark__trigger) {
  width: 22px;
  height: 22px;
}
.right .effects {
  flex-direction: row-reverse;
}
.shield {
  background: #142745db;
  color: #8ef3ff;
  border-radius: 5px;
  font-size: 11px;
  padding: 1px 4px;
}
.battle-portrait .doubles-status {
  position: absolute;
  display: grid;
  grid-template-columns: 217fr 165fr;
  gap: 3px;
  padding: 1px 4px 0;
  width: 100%;
  height: var(--status-height);
  transform-origin: center;
}
.battle-portrait .doubles-status.right {
  top: var(--header-height);
  right: 0;
  transform: scaleX(-1);
}
/* Mirror the lower frames like the single-battle HUD, keeping their contents upright. */
.battle-portrait .doubles-status.left {
  bottom: 0;
  left: 0;
  transform: scaleY(-1);
}
.battle-portrait .left .fighter > :not(.art) {
  transform: scaleY(-1);
}
.battle-portrait .fighter {
  position: relative;
  left: auto;
  top: auto;
  width: calc(100% / 0.84);
  transform-origin: top left;
  transform: scale(0.84, 0.75);
}
.battle-portrait .fighter.partner {
  width: 100%;
  transform: scaleY(0.86);
}
.battle-portrait .fighter:only-child {
  grid-column: 1 / -1;
}
/* Stretch only the straight section between the portrait and the beveled tip. */
.battle-portrait .art {
  background: none;
  border-image: var(--frame) 0 16% 0 50% fill / 0 calc(var(--frame-width) * 0.16) 0 calc(var(--frame-width) * 0.5);
}
.battle-portrait .name,
.battle-portrait .level,
.battle-portrait .hp-label,
.battle-portrait .rage-label {
  font-size: 15px;
}
.battle-portrait .level {
  top: 71px;
}
.battle-portrait .partner .level {
  top: 44px;
}
.battle-portrait .partner .name,
.battle-portrait .partner .level {
  font-size: 12px;
}
.battle-portrait .fighter.acting .portrait {
  outline-offset: -2px;
}
.battle-portrait .partner b {
  left: 63px;
  font-size: 9px;
}
.battle-portrait .hp-value,
.battle-portrait .rage-value {
  width: auto;
  right: 29.4px;
  scale: 1.2;
}
.battle-portrait .partner .hp-value,
.battle-portrait .partner .rage-value {
  left: 79px;
  right: 12.9px;
  scale: 0.94;
}
.battle-portrait .effects {
  width: auto;
  right: 4px;
  flex-wrap: nowrap;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  padding: 3px 2px;
}
.battle-portrait .effects > * {
  flex: none;
}
.battle-portrait .effects :deep(.battle-mark__trigger) {
  width: 34px;
  height: 34px;
}
.battle-portrait .partner .effects :deep(.battle-mark__trigger) {
  width: 26px;
  height: 26px;
}
.battle-portrait .effects :deep(.battle-mark__stack),
.battle-portrait .shield {
  font-size: 13px;
  line-height: 15px;
}
@media (prefers-reduced-motion: reduce) {
  .hp,
  .rage {
    transition: none;
  }
}
</style>
