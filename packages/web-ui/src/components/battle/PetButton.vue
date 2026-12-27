<script setup lang="ts">
import { getNumericAttributeModifier } from '@/utils/modifierStyles'
import { computed } from 'vue'
import PetIcon from '../PetIcon.vue'
import ElementIcon from './ElementIcon.vue'
import Tooltip from './Tooltip.vue'
import ModifiedValue from './ModifiedValue.vue'
import type { PetMessage, SkillMessage } from '@arcadia-eternity/const'
import { useGameDataStore } from '@/stores/gameData'
import { useBattleStore } from '@/stores/battle'
import { Z_INDEX } from '@/constants/zIndex'
import i18next from 'i18next'
import ContentDescription from '@/components/ContentDescription'
import { getPetEffectiveness } from '@/utils/typeEffectiveness'

const gameDataStore = useGameDataStore()
const battleStore = useBattleStore()

interface Props {
  pet: PetMessage
  position: 'left' | 'bottom' | 'right'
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

const canClick = computed(() => {
  // 侧边模式：己方（left）可以点击，敌方（right）不可点击
  // 底部模式：根据disabled状态决定
  if (props.position === 'left') {
    return !props.disabled && props.pet.currentHp > 0 // 己方侧栏：存活且不被禁用时可点击
  } else if (props.position === 'right') {
    return false // 敌方侧栏：永远不可点击
  } else {
    return !props.disabled // 底部模式：根据disabled状态
  }
})

const handleClick = () => {
  if (canClick.value) {
    emit('click', props.pet.id)
  }
}

// 计算pet是否未知
const isPetUnknown = computed(() => props.pet.isUnknown)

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
  if (props.pet.fusion) return speciesDisplayName.value
  return props.pet.name || i18next.t('unknown_pet', { ns: 'webui' }) || '未知精灵'
})

// 计算species名称
const speciesDisplayName = computed(() => {
  if (isPetUnknown.value || !speciesInfo.value) {
    return i18next.t('unknown_species', { ns: 'webui' }) || '未知种族'
  }
  try {
    return (
      i18next.t(`${props.pet.speciesID}.name`, { ns: 'species' }) ||
      i18next.t('unknown_species', { ns: 'webui' }) ||
      '未知种族'
    )
  } catch {
    return i18next.t('unknown_species', { ns: 'webui' }) || '未知种族'
  }
})

// 处理技能信息，包括未知技能
const processedSkills = computed(() => {
  if (isPetUnknown.value || !props.pet.skills) {
    return []
  }

  return props.pet.skills.map(skill => {
    const isSkillUnknown = skill.isUnknown

    let skillName = i18next.t('unknown_skill', { ns: 'webui' }) || '未知技能'
    let skillDescription = i18next.t('unknown_skill', { ns: 'webui' }) || '未知技能'

    if (!isSkillUnknown && skill.baseId) {
      try {
        skillName = i18next.t(`${skill.baseId}.name`, { ns: 'skill' }) || skill.baseId
      } catch {
        skillName = skill.baseId || i18next.t('unknown_skill', { ns: 'webui' }) || '未知技能'
      }

      try {
        const rawDescription =
          i18next.t(`${skill.baseId}.description`, {
            skill: skill,
            ns: 'skill',
          }) ||
          i18next.t('unknown_skill', { ns: 'webui' }) ||
          '未知技能'
        skillDescription = rawDescription
      } catch {
        skillDescription = i18next.t('unknown_skill', { ns: 'webui' }) || '未知技能'
      }
    }

    return {
      ...skill,
      displayName: skillName,
      displayDescription: skillDescription,
      isUnknown: isSkillUnknown,
    }
  })
})

// Modifier 相关计算属性
const hasModifiers = computed(() => {
  return props.pet.modifierState?.hasModifiers ?? false
})

// 获取等级的 modifier 信息
const levelModifierInfo = computed(() => {
  if (!props.pet.modifierState) return undefined
  return getNumericAttributeModifier(props.pet.modifierState, 'level')
})

// 获取 HP 相关的 modifier 信息
const hpModifierInfo = computed(() => {
  if (!props.pet.modifierState) return { currentHp: undefined, maxHp: undefined }

  return {
    currentHp: getNumericAttributeModifier(props.pet.modifierState, 'currentHp'),
    maxHp: getNumericAttributeModifier(props.pet.modifierState, 'maxHp'),
  }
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

// 计算属性相性效果（用于底部模式名字按钮背景色）
const typeEffectivenessConfig = computed(() => {
  // 只在底部模式下计算属性相性
  if (props.position !== 'bottom') {
    return { bgColor: '' }
  }

  // 获取敌方当前出战精灵
  const opponent = battleStore.opponent
  if (!opponent) return { bgColor: '' }

  const opponentActivePet = battleStore.getPetById(opponent.activePet)
  if (!opponentActivePet) return { bgColor: '' }

  return getPetEffectiveness(props.pet, opponentActivePet, gameDataStore.elementMultipliers)
})

// 底部模式名字按钮的样式类（包含属性相性背景色）
const nameButtonClasses = computed(() => {
  const baseClasses = ['mt-2 rounded-full px-2 py-0.5 text-xs font-medium text-white text-center']

  // 添加属性相性背景色
  if (typeEffectivenessConfig.value.bgColor) {
    baseClasses.push(typeEffectivenessConfig.value.bgColor)
  } else {
    baseClasses.push('bg-black/80')
  }

  return baseClasses
})

// 获取技能的 modifier 信息
const getSkillModifierInfo = (skill: SkillMessage, attributeName: string) => {
  // 技能的 modifier 信息直接从技能的 modifierState 中获取
  if (!skill.modifierState) return undefined

  // 在技能的 modifierState 中查找对应的属性
  return getNumericAttributeModifier(skill.modifierState, attributeName)
}
</script>

<template>
  <div class="flex flex-wrap content-center justify-center">
    <Tooltip
      interactive
      portal
      :preview-on-tap="!canClick"
      :content-class="processedSkills.length > 3 ? 'w-[580px]' : ''"
      :position="position === 'left' ? 'right' : position === 'right' ? 'left' : 'top'"
    >
      <template #trigger>
        <button
          type="button"
          :aria-label="petDisplayName"
          :disabled="!canClick"
          :class="[
            ...(compact ? ['portrait-pet'] : petButtonClasses),
            `z-[${Z_INDEX.PET_BUTTON}]`,
            position === 'left' ? 'mr-auto' : '',
            position === 'right' ? 'ml-auto' : '',
            position === 'bottom' ? 'flex-row gap-2' : '',
            isActive ? 'ring-2 ring-yellow-400' : '',
            // 侧边模式：只有倒下时才变暗，底部模式：disabled时变暗
            position === 'left' || position === 'right'
              ? pet.currentHp <= 0
                ? 'opacity-50 grayscale'
                : ''
              : compact
                ? !isPetUnknown && pet.currentHp <= 0
                  ? 'opacity-50 grayscale'
                  : ''
                : disabled
                  ? 'opacity-50 grayscale'
                  : '',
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
              }}<small v-if="!isPetUnknown" class="block"
                >{{ isActive ? '出战中 · ' : ''
                }}{{ pet.currentHp > 0 ? pet.currentHp + ' / ' + pet.maxHp : '已阵亡' }}</small
              ></span
            >
          </template>
          <div v-else class="pet-icon flex flex-col">
            <!-- 图标容器 -->
            <div class="relative">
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

              <!-- 元素图标 -->
              <div class="absolute -top-3 -left-3" v-if="position === 'bottom'">
                <ElementIcon
                  v-for="kind in pet.elements ?? [pet.element]"
                  :key="kind"
                  :element="kind"
                  :class="pet.elements ? 'size-8' : 'size-15'"
                />
              </div>
              <!-- 血条和等级容器 (绝对定位在底部) -->
              <div class="absolute bottom-0 left-0 right-0">
                <!-- 等级 -->
                <div
                  v-if="position === 'bottom'"
                  class="text-center mb-[-4px] relative"
                  :class="`z-[${Z_INDEX.PET_BUTTON_LEVEL}]`"
                >
                  <span class="text-yellow-200 text-sm font-bold [text-shadow:_0_0_2px_black]">
                    Lv.<ModifiedValue :value="pet.level" :attribute-info="levelModifierInfo" size="sm" inline />
                  </span>
                </div>

                <!-- 血条 -->
                <div
                  :class="position === 'left' || position === 'right' ? 'h-1' : 'h-2'"
                  class="bg-gray-300/80 rounded-sm overflow-hidden backdrop-blur-sm"
                >
                  <div
                    class="h-full bg-gradient-to-r from-green-400 to-green-600 transition-all duration-300"
                    :style="{ width: `${(pet.currentHp / pet.maxHp) * 100}%` }"
                  ></div>
                </div>
              </div>
            </div>

            <!-- 名字显示在血条下方 -->
            <div v-if="position === 'bottom'" :class="nameButtonClasses">
              {{ petDisplayName }}
            </div>
          </div>
        </button>
      </template>

      <div class="space-y-3">
        <!-- Pet基本信息 -->
        <div class="border-b border-white/20 pb-2">
          <!-- 精灵名称和属性图标 -->
          <div class="flex items-center gap-2 mb-2">
            <template v-if="!isPetUnknown"
              ><ElementIcon
                v-for="kind in pet.elements ?? [pet.element]"
                :key="kind"
                :element="kind"
                class="size-5 flex-shrink-0"
            /></template>
            <h3 class="text-cyan-300 font-bold">{{ petDisplayName }}</h3>
          </div>

          <div class="text-sm text-gray-300">
            <div>{{ i18next.t('species', { ns: 'webui' }) || '种族' }}: {{ speciesDisplayName }}</div>
            <div v-if="!isPetUnknown">
              {{ i18next.t('level', { ns: 'webui' }) || '等级' }}:
              <ModifiedValue :value="pet.level" :attribute-info="levelModifierInfo" size="sm" inline />
            </div>
            <div v-if="!isPetUnknown">
              HP:
              <ModifiedValue
                :value="pet.currentHp"
                :attribute-info="hpModifierInfo.currentHp"
                size="sm"
                inline
              />/<ModifiedValue :value="pet.maxHp" :attribute-info="hpModifierInfo.maxHp" size="sm" inline />
            </div>
          </div>
        </div>

        <!-- 技能信息 -->
        <div
          v-if="processedSkills.length > 0"
          class="grid gap-2"
          :class="{ 'grid-cols-2 gap-x-5': processedSkills.length > 3 }"
        >
          <h4 class="col-span-full text-yellow-300 font-medium">
            {{ i18next.t('skills', { ns: 'webui' }) || '技能' }}
          </h4>
          <div v-for="skill in processedSkills" :key="skill.id" class="space-y-1">
            <!-- 技能名称、属性图标和类别 -->
            <div class="flex items-center gap-2">
              <ElementIcon v-if="!skill.isUnknown" :element="skill.element" class="size-4 flex-shrink-0" />
              <div class="font-medium text-white">{{ skill.displayName }}</div>
              <span v-if="!skill.isUnknown" class="text-xs text-gray-400 ml-1">
                ({{ i18next.t(`category.${skill.category}`, { ns: 'battle' }) || skill.category }})
              </span>
            </div>

            <!-- 技能描述 -->
            <ContentDescription
              v-if="!skill.isUnknown"
              namespace="skill"
              :content-id="skill.baseId"
              :fallback="skill.displayDescription"
              :context="{ skill }"
              class="text-sm text-gray-200 prose prose-invert prose-sm max-w-none"
            />
            <div v-else class="text-sm text-gray-400">
              {{ i18next.t('unknown_skill', { ns: 'webui' }) || '未知技能' }}
            </div>

            <!-- 技能属性 -->
            <div v-if="!skill.isUnknown" class="flex gap-3 text-xs text-gray-300">
              <span
                >{{ i18next.t('rage', { ns: 'battle' }) || '怒气' }}:
                <ModifiedValue
                  :value="skill.rage"
                  :attribute-info="getSkillModifierInfo(skill, 'rage')"
                  size="sm"
                  inline
                />
              </span>
              <span
                >{{ i18next.t('power', { ns: 'battle' }) || '威力' }}:
                <ModifiedValue
                  :value="skill.power"
                  :attribute-info="getSkillModifierInfo(skill, 'power')"
                  size="sm"
                  inline
                />
              </span>
              <span
                >{{ i18next.t('accuracy', { ns: 'battle' }) || '命中' }}:
                <ModifiedValue
                  :value="skill.accuracy"
                  :attribute-info="getSkillModifierInfo(skill, 'accuracy')"
                  size="sm"
                  inline
                />
              </span>
            </div>
          </div>
        </div>

        <!-- 未知精灵提示 -->
        <div v-if="isPetUnknown" class="text-center text-gray-400 italic">
          {{ i18next.t('unknown_pet_hint', { ns: 'webui' }) || '该精灵尚未出现过，信息未知' }}
        </div>
      </div>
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
