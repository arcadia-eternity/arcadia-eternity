<script setup lang="ts">
import { getNumericAttributeModifier } from '@/utils/modifierStyles'
import { computed, ref, watch } from 'vue'
import statusChrome from '@/assets/battle/status-chrome.svg'
import HealthRageBar from './HealthRageBar.vue'
import PetIcon from '../PetIcon.vue'
import Mark from './Mark.vue'
import Tooltip from './Tooltip.vue'
import ModifiedValue from './ModifiedValue.vue'
import type { PlayerMessage, SkillMessage, AttributeModifierInfo } from '@arcadia-eternity/const'
import ElementIcon from './ElementIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { useBattleStore } from '@/stores/battle'
import i18next from 'i18next'
import { getCurrentSkillEffectiveness } from '@/utils/typeEffectiveness'

const gameDataStore = useGameDataStore()
const battleStore = useBattleStore()

const props = defineProps<{
  player: PlayerMessage
  side: 'left' | 'right'
  segments?: number
}>()

const activePet = computed(() => {
  return battleStore.getPetById(props.player.activePet)
})

const statsOpen = ref(false)
watch(
  () => props.player.activePet,
  () => {
    statsOpen.value = false
  },
)

const markCapacity = 12
const visibleMarkCount = computed(() => {
  const count = activePet.value?.marks?.length ?? 0
  return count > markCapacity ? markCapacity - 1 : count
})
const visibleMarks = computed(() => activePet.value?.marks?.slice(0, visibleMarkCount.value) ?? [])
const overflowMarks = computed(() => activePet.value?.marks?.slice(visibleMarkCount.value) ?? [])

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

const formatPercentage = (value: number) => `${value}%`

// 获取属性名称的i18n翻译
const getStatName = (statKey: string): string => {
  return i18next.t(`stats.${statKey}`, { ns: 'webui' }) || statKey
}

// 获取属性的 modifier 信息
const getStatModifierInfo = (statKey: string) => {
  const pet = activePet.value
  if (!pet?.modifierState) return undefined

  return getNumericAttributeModifier(pet.modifierState, statKey)
}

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

    // 创建虚拟技能，使用己方精灵的属性
    const virtualSkill = {
      element: pet.element,
    } as SkillMessage

    return getCurrentSkillEffectiveness(virtualSkill, opponentActivePet, gameDataStore.elementMultipliers)
  } else {
    // 敌方精灵：显示敌方精灵属性对己方精灵的效果
    const currentPlayer = battleStore.currentPlayer
    if (!currentPlayer) return { bgColor: '' }

    const currentActivePet = battleStore.getPetById(currentPlayer.activePet)
    if (!currentActivePet) return { bgColor: '' }

    // 创建虚拟技能，使用敌方精灵的属性
    const virtualSkill = {
      element: pet.element,
    } as SkillMessage

    return getCurrentSkillEffectiveness(virtualSkill, currentActivePet, gameDataStore.elementMultipliers)
  }
})

// 格式化精灵属性信息（用于显示是否有 modifier）
const petStatsInfo = computed(() => {
  const pet = activePet.value
  if (!pet) return null

  // 检查是否为己方精灵（有stats数据）
  if (!pet.stats) {
    return { hasStats: false, message: i18next.t('stats.unknown', { ns: 'webui' }) || '属性未知' }
  }

  const stats = pet.stats
  const statEntries: Array<{ key: string; name: string; value: number; modifierInfo?: AttributeModifierInfo<number> }> =
    []

  // 主要战斗属性
  const mainStats = ['atk', 'def', 'spa', 'spd', 'spe']
  mainStats.forEach(statKey => {
    const value = stats[statKey as keyof typeof stats]
    const name = getStatName(statKey)
    if (typeof value === 'number' && name) {
      statEntries.push({
        key: statKey,
        name,
        value: Math.floor(value),
        modifierInfo: getStatModifierInfo(statKey),
      })
    }
  })

  // 其他属性
  const otherStats = ['accuracy', 'evasion', 'critRate']
  otherStats.forEach(statKey => {
    const value = stats[statKey as keyof typeof stats]
    const name = getStatName(statKey)
    if (typeof value === 'number' && name) {
      const displayValue =
        statKey === 'critRate' || statKey === 'accuracy' || statKey === 'evasion'
          ? Math.floor(value)
          : Math.floor(value)

      statEntries.push({
        key: statKey,
        name,
        value: displayValue,
        modifierInfo: getStatModifierInfo(statKey),
      })
    }
  })

  return { hasStats: true, statEntries }
})
</script>

<template>
  <div v-if="activePet" class="battle-status" :class="`battle-status--${side}`" :data-battle-status="side">
    <div
      class="battle-status__panel"
      :class="{ 'spt-boss': segments && side === 'right', 'spt-fighter': segments && side === 'left' }"
    >
      <img v-if="!segments" :src="statusChrome" class="battle-status__chrome" alt="" />
      <template v-else>
        <div class="spt-hp" :style="{ '--life': `${(100 * activePet.currentHp) / activePet.maxHp}%` }">
          <i class="spt-shadow" /><i class="spt-health" />
          <i
            v-for="point in segments - 1"
            :key="point"
            class="spt-divider"
            :style="{ left: `${(100 * point) / segments}%` }"
          />
          <b>{{ activePet.currentHp }} / {{ activePet.maxHp }}</b>
        </div>
        <div class="spt-rage">
          <i :style="{ width: `${(100 * player.rage) / Math.max(1, player.maxRage)}%` }" />
          <b>{{ player.rage }} / {{ player.maxRage }}</b>
        </div>
      </template>
      <Tooltip
        v-model:show="statsOpen"
        portal
        :position="side === 'right' ? 'left' : 'right'"
        class="battle-status__portrait-anchor"
      >
        <template #trigger>
          <button
            type="button"
            class="battle-status__portrait"
            :aria-label="`${activePet.name} ${i18next.t('stats.title', { ns: 'webui' })}`"
            :aria-expanded="statsOpen"
            @click="statsOpen = !statsOpen"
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
          </button>
        </template>
        <div class="text-sm">
          <div class="font-semibold mb-2">{{ activePet!.name }} {{ i18next.t('stats.title', { ns: 'webui' }) }}</div>
          <div v-if="petStatsInfo?.hasStats" class="space-y-1">
            <div v-for="stat in petStatsInfo.statEntries" :key="stat.key" class="flex justify-between items-center">
              <span>{{ stat.name }}:</span>
              <ModifiedValue
                :value="stat.value"
                :format="
                  stat.key === 'critRate' || stat.key === 'accuracy' || stat.key === 'evasion'
                    ? formatPercentage
                    : undefined
                "
                :attribute-info="stat.modifierInfo"
                size="sm"
                inline
              />
            </div>
          </div>
          <div v-else class="text-gray-400">
            {{ petStatsInfo?.message }}
          </div>
        </div>
      </Tooltip>

      <div class="battle-status__name">{{ activePet.name }}</div>
      <div class="battle-status__level">
        <span>LV:</span>
        <ModifiedValue :value="activePet.level" :attribute-info="levelModifierInfo" size="sm" inline />
      </div>
      <ElementIcon :element="activePet.element" :size="17" class="battle-status__element" />

      <HealthRageBar
        v-if="!segments"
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
.battle-status .spt-fighter,
.battle-status .spt-boss {
  position: absolute;
  scale: calc(5 / 3);
  background-size: 100% 100%;
  font: bold 11px/1 system-ui;
  color: white;
  text-shadow:
    1px 1px 1px #000,
    -1px -1px 1px #000;
}
.battle-status .spt-fighter {
  width: 374px;
  height: 101px;
  top: 25px;
  left: 0;
  background-image: url('@/assets/battle/fighter-panel.png');
}
.battle-status .spt-boss {
  width: 798px;
  height: 128px;
  right: 0;
  top: 0;
  transform-origin: top right;
  background-image: url('@/assets/battle/spt-panel.png');
}
.spt-boss .battle-status__name {
  top: 104px;
  width: 90px;
}
.spt-boss .battle-status__portrait {
  width: 85px;
  height: 85px;
}
.battle-status .spt-boss :deep(.battle-status__portrait-anchor) {
  top: 8px;
  right: 7px;
}
.battle-status .spt-boss .battle-status__level {
  right: 104px;
  top: 53px;
}
.battle-status .spt-boss .battle-status__element {
  right: 159px;
  top: 51px;
}
.battle-status .spt-boss .battle-status__marks {
  right: 104px;
  top: 73px;
}
.spt-fighter .battle-status__portrait {
  width: 60px;
  height: 60px;
}
.battle-status .spt-fighter :deep(.battle-status__portrait-anchor) {
  top: 6px;
  left: 10px;
}
.spt-fighter .battle-status__name {
  top: 78px;
}
.spt-fighter .battle-status__level {
  top: 15px;
  left: 80px;
}
.spt-fighter .battle-status__element {
  top: 13px;
  left: 139px;
}
.spt-fighter .battle-status__marks {
  top: 74px;
}
.spt-hp,
.spt-rage {
  position: absolute;
  display: grid;
  place-items: center;
  isolation: isolate;
  font-variant-numeric: tabular-nums;
}
.spt-hp i,
.spt-rage i {
  position: absolute;
  inset: 0;
  background-size: 100% 100%;
  z-index: -1;
}
.spt-hp i {
  transition: clip-path 0.18s;
  clip-path: inset(0 calc(100% - var(--life)) 0 0);
}
.spt-hp .spt-shadow {
  transition: clip-path 0.5s 0.2s;
}
.spt-hp .spt-divider {
  width: 3px;
  background: #111c32;
  border-inline: 0.5px solid #ffedb3;
  clip-path: none;
}
.spt-fighter .spt-hp {
  left: 109px;
  top: 39px;
  width: 248px;
  height: 11px;
}
.spt-fighter .spt-rage {
  left: 109px;
  top: 55px;
  width: 255px;
  height: 10px;
}
.spt-fighter .spt-health {
  background-image: url('@/assets/battle/fighter-health.png');
}
.spt-fighter .spt-shadow {
  background-image: url('@/assets/battle/fighter-shadow.png');
}
.spt-fighter .spt-rage i {
  background-image: url('@/assets/battle/fighter-rage.png');
}
.spt-boss .spt-hp {
  left: 12px;
  top: 9px;
  width: 659px;
  height: 18px;
  font-size: 13px;
}
.spt-boss .spt-rage {
  right: 125px;
  top: 32px;
  width: 255px;
  height: 12px;
}
.spt-boss .spt-health,
.spt-boss .spt-shadow {
  clip-path: inset(0 0 0 calc(100% - var(--life)));
}
.spt-boss .spt-health {
  background-image: url('@/assets/battle/spt-health.png');
}
.spt-boss .spt-shadow {
  background-image: url('@/assets/battle/spt-shadow.png');
}
.spt-boss .spt-rage i {
  left: auto;
  background-image: url('@/assets/battle/spt-rage.png');
}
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
.battle-status--right .battle-status__chrome,
.battle-status--right .battle-status__element {
  scale: -1 1;
}
.battle-status :deep(.battle-status__portrait-anchor) {
  position: absolute;
  top: 7px;
  left: 6px;
  pointer-events: auto;
}
.battle-status--right :deep(.battle-status__portrait-anchor) {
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
}
/* Marks hang below the panel in rows of six, mirrored on the right. */
.battle-status__marks {
  position: absolute;
  top: 86px;
  left: 86px;
  display: grid;
  grid-template-columns: repeat(6, 27px);
  grid-auto-rows: 27px;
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
.battle-status__marks :deep(.battle-mark__trigger) {
  width: 27px;
  height: 27px;
}
.battle-status__marks :deep(.battle-mark__stack) {
  font-size: 10px;
  line-height: 11px;
  min-width: 12px;
}
.battle-status__more {
  position: relative;
}
.battle-status__more summary {
  display: grid;
  place-items: center;
  width: 27px;
  height: 27px;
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
</style>
