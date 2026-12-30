<script setup lang="ts">
import { getNumericAttributeModifier } from '@/utils/modifierStyles'
import { computed } from 'vue'
import fighterChrome from '@/assets/battle/fighter-panel.svg'
import bossChrome from '@/assets/battle/spt-panel.svg'
import allyChrome from '@/assets/battle/ally-status.svg'
import statusChrome from '@/assets/battle/status-chrome.svg'
import { shieldLayers } from './shieldLayers'
import HealthRageBar from './HealthRageBar.vue'
import PetIcon from '../PetIcon.vue'
import BattleStatusMarks from './BattleStatusMarks.vue'
import BattlePetStats from './BattlePetStats.vue'
import ModifiedValue from './ModifiedValue.vue'
import type { PlayerMessage } from '@arcadia-eternity/const'
import ElementIcon from './ElementIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { useBattleStore } from '@/stores/battle'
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

const activePet = computed(() => {
  return battleStore.getPetById(props.player.activePet)
})

const shields = computed(() =>
  shieldLayers(activePet.value?.marks ?? [], id => gameDataStore.getMark(id)?.presentation?.shieldColor),
)

// 获取等级的 modifier 信息
const levelModifierInfo = computed(() => {
  const pet = activePet.value
  if (!pet?.modifierState) return undefined

  return getNumericAttributeModifier(pet.modifierState, 'level')
})

// 获取 HP 相关的 modifier 信息
const hpModifierInfo = computed(() => {
  const pet = activePet.value
  if (!pet?.modifierState) return undefined

  return {
    currentHp: getNumericAttributeModifier(pet.modifierState, 'currentHp'),
    maxHp: getNumericAttributeModifier(pet.modifierState, 'maxHp'),
  }
})

// 获取玩家怒气的 modifier 信息
const rageModifierInfo = computed(() => {
  if (!props.player.modifierState) return undefined

  return {
    rage: getNumericAttributeModifier(props.player.modifierState, 'rage'),
    maxRage: getNumericAttributeModifier(props.player.modifierState, 'maxRage'),
  }
})

// 计算属性相性效果（用于精灵图标背景色）
const typeEffectivenessConfig = computed(() => {
  const pet = activePet.value
  if (!pet) {
    return { bgColor: '' }
  }

  // 根据当前显示的精灵类型计算属性相性
  if (props.side === 'left') {
    // 己方精灵：显示己方精灵属性对敌方精灵的效果
    const opponent = battleStore.opponent
    if (!opponent) return { bgColor: '' }

    const opponentActivePet = battleStore.getPetById(opponent.activePet)
    if (!opponentActivePet) return { bgColor: '' }

    return getPetEffectiveness(pet, opponentActivePet, gameDataStore.elementMultipliers)
  } else {
    // 敌方精灵：显示敌方精灵属性对己方精灵的效果
    const currentPlayer = battleStore.currentPlayer
    if (!currentPlayer) return { bgColor: '' }

    const currentActivePet = battleStore.getPetById(currentPlayer.activePet)
    if (!currentActivePet) return { bgColor: '' }

    return getPetEffectiveness(pet, currentActivePet, gameDataStore.elementMultipliers)
  }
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
          portrait && side === 'left'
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
      <BattlePetStats
        :key="activePet.id + '-stats'"
        :pet="activePet"
        :side="side"
        class="battle-status__portrait-anchor"
      >
        <span class="battle-status__tint" :class="typeEffectivenessConfig.bgColor"></span>
        <PetIcon
          :skin-id="activePet.skinId"
          :original-species-id="activePet.originalSpeciesID"
          :id="gameDataStore.getSpecies(activePet.speciesID)?.num"
          :species="gameDataStore.getSpecies(activePet.speciesID)"
          class="battle-status__pet"
          :reverse="side === 'right'"
        />
        <slot name="portrait-badge" :pet="activePet" />
      </BattlePetStats>

      <div class="battle-status__name">
        {{
          activePet.fusion
            ? i18next.t(activePet.speciesID + '.name', { ns: 'species', defaultValue: activePet.name })
            : activePet.name
        }}
      </div>
      <div class="battle-status__level">
        <span>LV:</span>
        <ModifiedValue :value="activePet.level" :attribute-info="levelModifierInfo" size="sm" inline />
      </div>
      <span class="battle-status__element flex" :class="{ dual: (activePet.elements?.length ?? 0) > 1 }">
        <ElementIcon v-for="kind in activePet.elements ?? [activePet.element]" :key="kind" :element="kind" :size="17" />
      </span>

      <HealthRageBar
        :boss-segments="bossSegments"
        :boundaries="activePet.boundaries"
        :shields="shields"
        :key="activePet.id"
        :current="activePet.currentHp"
        :max="activePet.maxHp"
        :rage="player.rage"
        :maxRage="player.maxRage"
        :reverse="props.side === 'right'"
        :current-hp-modifier-info="hpModifierInfo?.currentHp"
        :max-hp-modifier-info="hpModifierInfo?.maxHp"
        :rage-modifier-info="rageModifierInfo?.rage"
        :max-rage-modifier-info="rageModifierInfo?.maxRage"
      />

      <BattleStatusMarks
        :key="activePet.id + '-marks'"
        :marks="activePet.marks"
        :side="side"
        :columns="portrait ? 8 : 6"
        :rows="portrait ? 1 : 2"
      />
    </div>
  </div>
</template>

<style scoped>
.battle-status {
  position: relative;
  grid-column: 1;
  width: 572px;
  height: 151px;
}
.battle-status--right {
  grid-column: 3;
}
.battle-status__panel {
  position: relative;
  width: 429px;
  height: 110px;
  scale: calc(4 / 3);
  transform-origin: top left;
}
.battle-status__chrome {
  position: absolute;
  inset: 0;
  width: 100%;
}
.battle-status--right .battle-status__chrome {
  scale: -1 1;
}
.battle-status :deep(.battle-status__portrait-anchor) {
  position: absolute;
  top: 7px;
  left: 6px;
  width: 72px;
  height: 72px;
  pointer-events: auto;
}
.battle-status--right :deep(.battle-status__portrait-anchor) {
  left: auto;
  right: 6px;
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
  font:
    12px/19.6px system-ui,
    sans-serif;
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
  font:
    italic 800 11px/1 system-ui,
    sans-serif;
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
  flex-direction: row-reverse;
}
.battle-status__element.dual {
  margin: -1px 4px 0;
  padding: 1px 3px;
  gap: 2px;
  background: #0b111f;
  border-radius: 12px;
  box-shadow: 0 0 0 1px #718798;
}
.battle-status__marks {
  --mark-size: 30px;
  --mark-gap: 4px 2px;
  top: 86px;
  left: 86px;
}
.battle-status--right .battle-status__marks {
  left: auto;
  right: 86px;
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
.battle-status__panel--boss :deep(.battle-status__portrait-anchor) {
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
.battle-status__panel--fighter :deep(.battle-status__portrait-anchor) {
  width: 60px;
  height: 60px;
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
</style>
