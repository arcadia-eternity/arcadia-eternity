<script setup lang="ts">
import { petMatchup, petStat } from './commandDock'
import { computed } from 'vue'
import PetIcon from '../PetIcon.vue'
import ElementIcon from './ElementIcon.vue'
import Tooltip from './Tooltip.vue'
import type { PetMessage } from '@arcadia-eternity/const'
import { useGameDataStore } from '@/stores/gameData'
import { useBattleStore } from '@/stores/battle'
import { Z_INDEX } from '@/constants/zIndex'
import i18next from 'i18next'
import BattlePetDetails from './BattlePetDetails.vue'

const gameDataStore = useGameDataStore()
const battleStore = useBattleStore()

interface Props {
  pet: PetMessage
  position: 'left' | 'bottom' | 'right'
  opponent?: boolean
  compact?: boolean
  disabled?: boolean
  isActive?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  disabled: false,
  isActive: false,
})

const emit = defineEmits<{
  (e: 'click', id: string): void
}>()

const canClick = computed(
  () => !props.opponent && !props.disabled && (props.position !== 'left' || props.pet.currentHp > 0),
)

const handleClick = () => {
  if (canClick.value) {
    emit('click', props.pet.id)
  }
}

// 计算pet是否未知
const isPetUnknown = computed(() => props.pet.isUnknown)
const hp = computed(() => petStat(props.pet, 'currentHp'))
const maxHp = computed(() => petStat(props.pet, 'maxHp'))
const defeated = computed(() => !isPetUnknown.value && hp.value <= 0)
const deployed = computed(() => props.isActive && !defeated.value)

// 计算species信息，处理未知情况
const speciesInfo = computed(() => {
  if (isPetUnknown.value) {
    return null
  }
  try {
    return gameDataStore.getSpecies(props.pet.speciesID)
  } catch {
    return null
  }
})

// 计算pet图标ID，未知时使用占位符
const petIconId = computed(() => {
  if (isPetUnknown.value || !speciesInfo.value) {
    return 0 // 使用任意ID，因为会通过isUnknown控制显示
  }
  return speciesInfo.value.num ?? 0
})

// 计算pet名称
const petDisplayName = computed(() => {
  if (isPetUnknown.value) {
    return i18next.t('unknown_pet', { ns: 'webui' }) || '未知精灵'
  }
  if (props.pet.fusion) return i18next.t(props.pet.speciesID + '.name', { ns: 'species', defaultValue: props.pet.name })
  return props.pet.name || i18next.t('unknown_pet', { ns: 'webui' }) || '未知精灵'
})

const foe = computed(() => {
  const player = props.opponent ? battleStore.currentPlayer : battleStore.opponent
  return player && battleStore.getPetById(player.activePet)
})

// Modifier 相关计算属性
const hasModifiers = computed(() => {
  return props.pet.modifierState?.hasModifiers ?? false
})

// 检查是否有重要的 modifier 影响（用于视觉提示）
const hasImportantModifiers = computed(() => {
  if (!hasModifiers.value) return false

  // 检查是否有影响战斗能力的重要 modifier
  const importantAttributes = ['atk', 'def', 'spa', 'spd', 'spe', 'maxHp', 'accuracy', 'evasion']

  return (
    props.pet.modifierState?.attributes.some(
      attr => importantAttributes.includes(attr.attributeName) && attr.isModified,
    ) ?? false
  )
})

// Pet 按钮的特殊样式
const petButtonClasses = computed(() => {
  const baseClasses = ['relative flex flex-col items-center transition-all duration-200']

  if (hasImportantModifiers.value && !isPetUnknown.value) {
    baseClasses.push('pet-modified')
  }

  return baseClasses
})

const matchup = computed(() =>
  props.position === 'bottom' && !defeated.value
    ? petMatchup(props.pet, foe.value, gameDataStore.elementMultipliers)
    : undefined,
)
const resistance = computed(() => {
  const guard = matchup.value?.guard
  if (guard === undefined || guard === 1) return
  if (guard === 0) return '可免疫'
  return guard < 1 ? '可防御' : '被克制'
})
</script>

<template>
  <div class="flex flex-wrap content-center justify-center">
    <Tooltip
      instant
      portal
      :preview-on-tap="!canClick"
      content-class="pet-tip"
      :position="position === 'left' ? 'right' : position === 'right' ? 'left' : 'top'"
    >
      <template #trigger>
        <button
          type="button"
          :aria-label="deployed ? `${petDisplayName} · 出战中` : petDisplayName"
          :disabled="!canClick"
          :class="[
            ...(compact ? ['portrait-pet'] : petButtonClasses),
            `z-[${Z_INDEX.PET_BUTTON}]`,
            position === 'left' ? 'mr-auto' : '',
            position === 'right' ? 'ml-auto' : '',
            position === 'bottom' ? 'relative flex-row gap-2' : '',
            deployed && position !== 'bottom' ? 'ring-2 ring-yellow-400' : '',
            defeated ? 'opacity-50 grayscale' : '',
            // 侧边模式的己方按钮：可点击时添加hover效果和cursor
            position === 'left' && canClick ? 'hover:scale-110 cursor-pointer' : '',
            // 敌方侧栏和不可点击的按钮：默认cursor
            position === 'right' || !canClick ? 'cursor-default' : '',
          ]"
          @click="handleClick"
        >
          <template v-if="compact">
            <PetIcon
              class="size-10"
              :id="petIconId"
              :species="speciesInfo ?? undefined"
              :is-unknown="isPetUnknown || !speciesInfo"
              :skin-id="pet.skinId"
              :original-species-id="pet.originalSpeciesID"
            />
            <span
              >{{ petDisplayName
              }}<small v-if="!isPetUnknown" class="block">{{
                pet.currentHp > 0 ? pet.currentHp + ' / ' + pet.maxHp : '已阵亡'
              }}</small></span
            >
          </template>
          <div v-else class="pet-icon pet-slot flex flex-col">
            <!-- 图标容器 -->
            <div
              class="relative pet-slot__portrait"
              :class="{ 'pet-current': deployed && position === 'bottom' }"
              :data-attack="matchup?.attack"
            >
              <PetIcon
                :skin-id="pet.skinId"
                :original-species-id="pet.originalSpeciesID"
                :id="petIconId"
                :species="speciesInfo ?? undefined"
                :name="petDisplayName"
                :is-unknown="isPetUnknown || !speciesInfo"
                :class="position === 'left' || position === 'right' ? 'pet-button__side-icon' : 'size-35'"
                :reverse="position === 'right'"
              />

              <template v-if="position === 'bottom' && !isPetUnknown">
                <div class="pet-slot__element flex flex-col">
                  <ElementIcon
                    v-for="kind in pet.elements ?? [pet.element]"
                    :key="kind"
                    :element="kind"
                    :size="pet.elements?.length === 2 ? 23 : 33"
                  />
                </div>
                <span v-if="resistance" class="pet-slot__guard" :data-guard="resistance">
                  {{ resistance }}
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      v-if="resistance === '被克制'"
                      d="M3.5 3.5 16.5 16.5M16.5 3.5 3.5 16.5"
                      stroke="currentColor"
                      stroke-width="4"
                      stroke-linecap="round"
                    />
                    <path
                      v-else-if="resistance === '可免疫'"
                      d="M10 0.5 13 6.6 19.8 7.6 14.9 12.4 16 19.1 10 16 4 19.1 5.1 12.4 0.2 7.6 7 6.6Z"
                      fill="currentColor"
                    />
                    <g v-else>
                      <path fill="currentColor" d="M10 1 18 4v6q0 5-8 9-8-4-8-9V4z" />
                      <path fill="#02122c88" d="M10 4 5 6v4q0 3 5 5.5Z" />
                    </g>
                  </svg>
                </span>
                <div class="pet-slot__level">
                  <span>Lv.{{ petStat(pet, 'level') }}</span
                  ><span>{{ hp }}/{{ maxHp }}</span>
                </div>
              </template>
              <div
                v-if="!isPetUnknown"
                class="absolute bottom-0 left-0 right-0 pet-slot__health bg-gray-300/80 rounded-sm overflow-hidden"
                :class="position === 'bottom' ? 'h-2' : 'h-1'"
              >
                <div
                  class="h-full bg-gradient-to-r from-green-400 to-green-600 transition-[width] duration-300"
                  :style="{ width: (hp / maxHp) * 100 + '%' }"
                ></div>
              </div>
            </div>

            <!-- 名字显示在血条下方 -->
            <div v-if="position === 'bottom'" class="pet-slot__name">
              {{ petDisplayName }}
            </div>
          </div>
        </button>
      </template>

      <BattlePetDetails :pet="pet" :foe="foe" :side="opponent ? '对方' : '我方'" />
    </Tooltip>
  </div>
</template>

<style scoped>
.pet-button__side-icon {
  width: 64px;
  height: 64px;
}
/* Pet 受到 modifier 影响时的样式 */
.pet-modified {
  position: relative;
}

.pet-modified::before {
  content: '';
  position: absolute;
  top: -3px;
  left: -3px;
  right: -3px;
  bottom: -3px;
  background: linear-gradient(
    45deg,
    rgba(168, 85, 247, 0.4) 0%,
    rgba(59, 130, 246, 0.4) 25%,
    rgba(34, 197, 94, 0.4) 50%,
    rgba(251, 146, 60, 0.4) 75%,
    rgba(168, 85, 247, 0.4) 100%
  );
  border-radius: 8px;
  z-index: -1;
  opacity: 0.6;
  transition: opacity 0.3s ease-in-out;
}

/* 悬停时增强效果 */
.pet-modified:hover::before {
  opacity: 0.8;
}
</style>
