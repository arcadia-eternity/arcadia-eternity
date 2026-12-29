<template>
  <div
    role="link"
    tabindex="0"
    :aria-label="getItemName()"
    class="dex-entry min-w-0 cursor-pointer"
    :class="type"
    @keydown.enter.self="$emit('click', item)"
    @click="$emit('click', item)"
  >
    <!-- 精灵卡片 -->
    <div v-if="type === 'species'">
      <!-- 精灵图标 -->
      <div class="seer-avatar-frame relative mb-2 flex items-center justify-center">
        <span class="dex-serial"> #{{ String((item as SpeciesSchemaType).num).padStart(3, '0') }} </span>
        <PetIcon :id="(item as SpeciesSchemaType).num" :species="item as SpeciesSchemaType" class="size-[82%]" />
      </div>

      <!-- 精灵信息 -->
      <div class="flex items-center justify-between gap-2">
        <h3 class="dex-name text-sm sm:text-base">
          {{ getItemName() }}
        </h3>
        <div class="flex justify-center">
          <ElementIcon
            v-for="kind in effectiveElements(item as SpeciesSchemaType, data.rules?.mechanics?.dualElements)"
            :key="kind"
            :element="kind"
            class="w-6 h-6"
          />
        </div>
      </div>
    </div>

    <!-- 技能卡片 -->
    <div v-else-if="type === 'skills'" class="space-y-3">
      <!-- 技能头部 -->
      <div class="flex items-center justify-between">
        <ElementIcon :element="(item as SkillSchemaType).element" class="w-6 h-6" />
        <div class="text-xs text-(--seer-text) seer-inset px-2 py-1 rounded text-[10px] sm:text-xs">
          {{ getCategoryName() }}
        </div>
      </div>

      <!-- 技能名称 -->
      <h3 class="dex-name text-sm sm:text-base">
        {{ getItemName() }}
      </h3>

      <!-- 技能描述 -->
      <ContentDescription
        v-if="getSkillDescription()"
        class="text-xs text-(--seer-text) line-clamp-2 leading-relaxed text-[11px] sm:text-xs"
        namespace="skill"
        :content-id="item.id"
        :fallback="getSkillDescription()"
        :context="{ skill: item }"
      />

      <!-- 技能属性 -->
      <div class="grid grid-cols-2 gap-1 sm:gap-2 text-[10px] sm:text-xs">
        <div class="text-(--seer-text)">
          <span class="text-(--seer-sub)">威力:</span> {{ (item as SkillSchemaType).power || '-' }}
        </div>
        <div class="text-(--seer-text)">
          <span class="text-(--seer-sub)">命中:</span> {{ (item as SkillSchemaType).accuracy }}%
        </div>
        <div class="text-(--seer-text)">
          <span class="text-(--seer-sub)">怒气:</span> {{ (item as SkillSchemaType).rage }}
        </div>
        <div class="text-(--seer-text)">
          <span class="text-(--seer-sub)">优先:</span> {{ (item as SkillSchemaType).priority || 0 }}
        </div>
      </div>
    </div>

    <!-- 印记卡片 -->
    <div v-else-if="type === 'marks'" class="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2">
      <!-- 印记图像 -->
      <div class="row-span-2">
        <div class="size-12 flex items-center justify-center seer-inset rounded-md overflow-hidden">
          <ResourceImage
            v-if="markImageUrl"
            :src="markImageUrl"
            :alt="getItemName()"
            class="w-full h-full object-contain"
            @error="onImageError"
          />
          <ShieldCheckIcon v-else class="w-10 h-10 text-purple-400" />
        </div>
      </div>

      <!-- 印记头部 -->
      <div class="flex items-center justify-between">
        <div class="text-xs text-purple-300 font-medium">印记</div>
        <div
          v-if="(item as MarkSchemaType).config?.maxStacks && (item as MarkSchemaType).config!.maxStacks > 1"
          class="text-xs text-(--seer-text) seer-inset px-2 py-1 rounded"
        >
          最大{{ (item as MarkSchemaType).config!.maxStacks }}层
        </div>
      </div>

      <!-- 印记名称 -->
      <h3 class="dex-name">
        {{ getItemName() }}
      </h3>

      <!-- 印记描述 -->
      <ContentDescription
        v-if="getMarkDescription()"
        class="text-xs text-(--seer-text) col-span-2 line-clamp-2 leading-relaxed"
        namespace="mark"
        :content-id="item.id"
        :fallback="getMarkDescription()"
        :context="{ mark: item }"
      />

      <!-- 印记属性 -->
      <div class="col-span-2 space-y-1 text-xs">
        <div v-if="markConfig?.duration !== undefined" class="text-(--seer-text)">
          <span class="text-(--seer-sub)">持续:</span>
          {{ formatMarkDuration(markConfig.duration, markConfig.durationClock, markConfig.persistent) ?? '永久' }}
          <div v-if="durationRule" class="mt-0.5 text-(--seer-text)">{{ durationRule }}</div>
        </div>
        <div v-if="(item as MarkSchemaType).config?.stackable" class="text-(--seer-green)">可叠加</div>
        <div v-if="(item as MarkSchemaType).config?.isShield" class="text-(--seer-light)">护盾类型</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { effectiveElements } from '@arcadia-eternity/const'
import { useGameDataStore } from '@/stores/gameData'
import ResourceImage from '@/components/ResourceImage.vue'
import { resolveMarkIconUrl } from '@/utils/resourceResolver'
import { describeMarkExpiry, formatMarkDuration } from '@/utils/markDuration'
import { computed, ref } from 'vue'
import { useTranslation } from 'i18next-vue'
import { useResourceStore } from '@/stores/resource'
import PetIcon from '@/components/PetIcon.vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { ShieldCheckIcon } from '@heroicons/vue/24/outline'
import type { SpeciesSchemaType, SkillSchemaType, MarkSchemaType } from '@arcadia-eternity/schema'
import ContentDescription from '@/components/ContentDescription'

const { i18next } = useTranslation()
const data = useGameDataStore()
const resourceStore = useResourceStore()

// 创建markdown实例

const props = defineProps<{
  item: SpeciesSchemaType | SkillSchemaType | MarkSchemaType
  type: 'species' | 'skills' | 'marks'
}>()
const markConfig = computed(() => (props.type === 'marks' ? (props.item as MarkSchemaType).config : undefined))
const durationRule = computed(() => {
  const config = markConfig.value
  return config?.duration === undefined
    ? undefined
    : describeMarkExpiry(config.duration, config.durationClock, config.persistent)
})

defineEmits<{
  click: [item: SpeciesSchemaType | SkillSchemaType | MarkSchemaType]
}>()

// 印记图像相关
const showImageError = ref(false)

const markImageUrl = computed(() => {
  if (props.type !== 'marks' || showImageError.value) return null
  try {
    const imageUrl = resolveMarkIconUrl(props.item as MarkSchemaType, resourceStore.getMarkImage)
    return imageUrl || null
  } catch {
    return null
  }
})

function getItemName(): string {
  try {
    switch (props.type) {
      case 'species':
        return i18next.t(`${props.item.id}.name`, { ns: 'species' }) || props.item.id
      case 'skills':
        return i18next.t(`${props.item.id}.name`, { ns: 'skill' }) || props.item.id
      case 'marks':
        return (
          i18next.t(`${props.item.id}.name`, {
            ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
          }) || props.item.id
        )
      default:
        return props.item.id
    }
  } catch {
    return props.item.id
  }
}

function getCategoryName(): string {
  if (props.type === 'skills' && 'category' in props.item) {
    try {
      return i18next.t(`category.${props.item.category}`, { ns: 'battle' }) || props.item.category
    } catch {
      return props.item.category
    }
  }
  return ''
}

function getSkillDescription(): string {
  if (props.type !== 'skills') return ''
  try {
    return i18next.t(`${props.item.id}.description`, { ns: 'skill' }) || ''
  } catch {
    return ''
  }
}

function getMarkDescription(): string {
  if (props.type !== 'marks') return ''
  try {
    return (
      i18next.t(`${props.item.id}.description`, {
        ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
        defaultValue: '',
      }) || ''
    )
  } catch {
    return ''
  }
}

function onImageError() {
  showImageError.value = true
}
</script>

<style scoped>
.line-clamp-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>

<style scoped>
.dex-entry {
  color: var(--seer-text);
  outline-offset: 2px;
}
.dex-entry:not(.species) {
  padding: 13px;
  border: 1px solid var(--seer-rule);
  border-radius: 5px;
  background: var(--seer-deep);
}
.skills {
  box-shadow: inset 0 2px var(--seer-cyan);
}
.marks {
  box-shadow: inset 0 2px #cf9bff;
}
.dex-entry:is(:hover, :focus-visible):not(.species),
.species:is(:hover, :focus-visible) .seer-avatar-frame {
  border-color: var(--seer-green);
}
.dex-name {
  font: 17px/1.3 var(--seer-title);
  color: var(--seer-light);
  overflow-wrap: anywhere;
}
.species .dex-name {
  color: #fff281;
}
.dex-serial {
  position: absolute;
  z-index: 1;
  top: 4px;
  left: 5px;
  padding: 1px 5px;
  font: 14px/1.25 var(--seer-number);
  color: var(--seer-light);
  background: #020c1e;
  border-radius: 3px;
}
</style>
