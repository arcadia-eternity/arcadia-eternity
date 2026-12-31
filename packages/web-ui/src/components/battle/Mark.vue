<script setup lang="ts">
import { computed, inject, ref, useId } from 'vue'
import ContentDescription from '@/components/ContentDescription'
import { battleMarkPresentation } from './markVisibility'
import Tooltip from '../SeerTooltip.vue'
import ResourceImage from '../ResourceImage.vue'
import { formatMarkCounters, type MarkMessage } from '@arcadia-eternity/const'
import { useResourceStore } from '@/stores/resource'
import { Z_INDEX } from '@/constants/zIndex'
import i18next from 'i18next'
import { useGameDataStore } from '@/stores/gameData'
import { resolveMarkIconUrl } from '@/utils/resourceResolver'
import { describeMarkExpiry, formatMarkDuration } from '@/utils/markDuration'

const resourceStore = useResourceStore()
const dataStore = useGameDataStore()

const props = withDefaults(
  defineProps<{
    mark: MarkMessage
    petMark?: boolean
    replay?: boolean
  }>(),
  {},
)

const present = inject(battleMarkPresentation, undefined)
const custom = computed(() => present?.(props.mark.baseId))
const rootEl = ref<HTMLElement | null>(null)
const showTooltip = ref(false)
const counterText = computed(() => formatMarkCounters(props.mark.counters))
const badge = computed(() => {
  const { config, counters, stack } = props.mark
  if (config.stackable && (config.maxStacks ?? 1) > 1) return stack
  if (!counters) return undefined
  const values = Object.values(counters)
  return values.length === 1 && values[0] > 0 ? values[0] : undefined
})
const markData = computed(() => dataStore.getMark(props.mark.baseId))
const image = computed(() => {
  return resolveMarkIconUrl(markData.value, resourceStore.getMarkImage)
})
const name = computed(
  () =>
    custom.value?.name ??
    i18next.t(`${props.mark.baseId}.name`, {
      ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
    }),
)
const description = computed(() =>
  i18next.t(`${props.mark.baseId}.description`, {
    mark: props.mark,
    ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
    defaultValue: '',
  }),
)
const duration = computed(() => props.mark.duration ?? -1)
const configuredDuration = computed(() => props.mark.config.duration ?? markData.value?.config?.duration)
const dimIcon = computed(() => {
  const configured = configuredDuration.value
  return !props.mark.config.persistent && duration.value === 1 && (configured === undefined || configured > 1)
})
const durationClock = computed(() => props.mark.durationClock ?? props.mark.config.durationClock)
const durationText = computed(() => {
  const remaining = formatMarkDuration(duration.value, durationClock.value, props.mark.config.persistent, props.replay)
  return remaining === undefined ? '永久' : `剩余 ${remaining}`
})
const durationRule = computed(() =>
  describeMarkExpiry(
    duration.value,
    durationClock.value,
    props.mark.config.persistent,
    props.petMark ? 'pet' : 'battle',
    props.replay,
  ),
)
const durationDescriptionId = useId()
const durationDescription = computed(() =>
  custom.value
    ? custom.value.description
    : durationRule.value
      ? `${durationText.value}。${durationRule.value}`
      : durationText.value,
)
</script>

<template>
  <div ref="rootEl" class="relative inline-block overflow-visible group" data-tooltip-parent>
    <span :id="durationDescriptionId" class="sr-only">{{
      [durationDescription, counterText].filter(Boolean).join('，')
    }}</span>
    <Tooltip instant portal v-model:show="showTooltip" content-class="mark-tip seer-effects" v-if="rootEl">
      <template #trigger>
        <button
          type="button"
          :aria-label="`${name}印记详情`"
          :aria-describedby="durationDescriptionId"
          :aria-expanded="showTooltip"
          @click="showTooltip = !showTooltip"
          class="battle-mark__trigger relative"
          :class="{ 'battle-mark__trigger--pet': petMark }"
          :style="{ zIndex: Z_INDEX.MARK }"
        >
          <img
            v-if="custom"
            :src="custom.icon"
            :alt="custom.name"
            class="battle-mark__icon object-contain pointer-events-none"
            :class="{ 'opacity-50': !custom.active }"
          />
          <ResourceImage
            v-else
            :src="image"
            class="battle-mark__icon object-contain pointer-events-none"
            :alt="name"
            :class="{ 'opacity-50': dimIcon }"
          />
          <div v-if="badge !== undefined" class="battle-mark__stack">
            {{ badge }}
          </div>
        </button>
      </template>

      <h3 class="text-lg font-bold mb-2">{{ name }}</h3>
      <p v-if="counterText" class="text-sm text-cyan-200 tabular-nums mb-2">{{ counterText }}</p>
      <p v-if="custom" class="text-sm text-gray-200 leading-relaxed mb-3">{{ custom.description }}</p>
      <ContentDescription
        v-else
        namespace="mark"
        :content-id="mark.baseId"
        :fallback="description"
        :context="{ mark }"
        class="text-sm text-gray-200 leading-relaxed mb-3 prose prose-invert max-w-none"
      />
      <div class="text-xs text-gray-400 mt-2">{{ custom ? '仅本场试炼有效' : durationText }}</div>
      <div v-if="durationRule" class="mt-1 text-xs text-gray-300">{{ durationRule }}</div>
    </Tooltip>
  </div>
</template>

<style scoped>
.battle-mark__trigger {
  display: block;
  width: var(--mark-size, 36px);
  height: var(--mark-size, 36px);
  padding: 0;
  cursor: pointer;
}
.battle-mark__trigger:focus-visible {
  outline: 2px solid var(--battle-cyan);
  outline-offset: 2px;
}
.battle-mark__icon {
  overflow: hidden;
  width: 100%;
  height: 100%;
}
.battle-mark__stack {
  position: absolute;
  bottom: -2px;
  right: -3px;
  min-width: 16px;
  padding: 1px 3px;
  border-radius: 6px;
  background: #07111db3;
  color: #fff;
  font-size: 14px;
  line-height: 16px;
  text-align: center;
  text-shadow: 0 1px 2px #000;
}
.battle-mark__trigger--pet .battle-mark__stack {
  font-size: 10px;
  line-height: 11px;
  min-width: 12px;
}
.battle-portrait.battle-doubles .battle-mark__trigger--pet .battle-mark__stack {
  font-size: 13px;
  line-height: 15px;
}
.battle-portrait .battle-mark__trigger:not(.battle-mark__trigger--pet) {
  display: grid;
  place-items: center;
}
.battle-portrait .battle-mark__trigger:not(.battle-mark__trigger--pet) .battle-mark__icon {
  width: 26px;
  height: 26px;
}
</style>
