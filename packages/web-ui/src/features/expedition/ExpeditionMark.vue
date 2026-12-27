<script setup lang="ts">
import { computed } from 'vue'
import ContentDescription from '@/components/ContentDescription'
import MarkIcon from '@/components/MarkIcon.vue'
import Tooltip from '@/components/battle/Tooltip.vue'
import { descriptionMarkKind } from '@/i18n/richDescription'
import { useGameDataStore } from '@/stores/gameData'
import { formatMarkDuration } from '@/utils/markDuration'
import { emblemDescription, emblemName } from './labels'

const props = defineProps<{ id: string }>()
const data = useGameDataStore()
const mark = computed(() => data.getMark(props.id))
const description = computed(() => emblemDescription(props.id))
const facts = computed(() => {
  const config = mark.value?.config
  const parts: string[] = []
  if (config) {
    const duration = formatMarkDuration(config.duration, config.durationClock, config.persistent)
    parts.push(duration ? '持续 ' + duration : '不限回合')
    if (config.stackable && config.maxStacks > 1) parts.push('上限 ' + config.maxStacks + ' 层')
    if (config.keepOnSwitchOut) parts.push('换场保留')
  }
  if (description.value.includes('{stack}')) parts.push('N 为印记层数')
  return parts
})
</script>

<template>
  <Tooltip :key="id" portal flip-above preview-on-tap>
    <template #trigger>
      <span class="exp-mark" :data-description-kind="descriptionMarkKind(mark?.tags)" tabindex="0" @click.stop>
        <MarkIcon v-if="mark" :mark-id="id" :size="18" />{{ emblemName(id) }}
      </span>
    </template>
    <strong>{{ emblemName(id) }}</strong>
    <ContentDescription
      class="mark-effect"
      namespace="mark"
      :content-id="id"
      :fallback="description"
      :context="{ mark, stack: 'N' }"
      :depth="2"
    />
    <div v-if="facts.length" class="mark-facts">{{ facts.join(' · ') }}</div>
  </Tooltip>
</template>

<style scoped>
.exp-mark {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
  gap: 0.2em;
  color: #8feaff;
  cursor: help;
  font-weight: 650;
  border-bottom: 1px dotted currentColor;
}
.exp-mark[data-description-kind='status'] {
  color: #ffbc86;
}
.mark-effect :deep([data-description-kind='markName']) {
  color: #8feaff;
}
.mark-effect :deep([data-description-kind='status']) {
  color: #ffbc86;
}
.mark-facts {
  margin-top: 0.4em;
  font-size: 0.88em;
  color: #a5defc;
}
@media (pointer: coarse) {
  .exp-mark {
    padding: 0.25em 0.35em;
    min-height: 2rem;
    background: rgb(255 255 255 / 9%);
    border-radius: 0.4em;
  }
}
</style>
