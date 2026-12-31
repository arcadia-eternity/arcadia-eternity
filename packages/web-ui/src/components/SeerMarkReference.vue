<script setup lang="ts">
import { computed } from 'vue'
import ContentDescription from './ContentDescription'
import MarkIcon from '@/components/MarkIcon.vue'
import SeerTooltip from './SeerTooltip.vue'
import { descriptionMarkKind } from '@/i18n/richDescription'
import { useGameDataStore } from '@/stores/gameData'
import { formatMarkDuration } from '@/utils/markDuration'
import { contentText } from '@/i18n/serverContent'

const props = defineProps<{ id: string; nested?: boolean }>()
const data = useGameDataStore()
const mark = computed(() => data.getMark(props.id))
const name = computed(() => contentText('mark', props.id, 'name'))
const kind = computed(() => descriptionMarkKind(mark.value?.tags))
const description = computed(() => contentText('mark', props.id, 'description'))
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
  <span v-if="nested" :data-description-kind="kind">{{ name }}</span>
  <SeerTooltip v-else :key="id" class="seer-reference" portal flip-above preview-on-tap>
    <template #trigger>
      <span class="seer-mark-reference" :data-description-kind="kind" tabindex="0" @click.stop>
        <MarkIcon v-if="mark" :mark="mark" />{{ name }}
      </span>
    </template>
    <strong>{{ name }}</strong>
    <ContentDescription namespace="mark" :content-id="id" :context="{ mark }" nested />
    <div v-if="facts.length" class="mark-facts">{{ facts.join(' · ') }}</div>
  </SeerTooltip>
</template>

<style scoped>
.seer-reference {
  display: inline-block;
}
.seer-mark-reference {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
  gap: 0.2em;
  color: var(--seer-mark-name, #8feaff);
  cursor: help;
  font-weight: 650;
  border-bottom: 1px dotted currentColor;
}
.seer-mark-reference[data-description-kind='status'] {
  color: var(--seer-mark-status, #ffbc86);
}
.seer-mark-reference :deep(img) {
  width: 2em !important;
  height: 1.5em !important;
  min-height: 0 !important;
  object-fit: contain;
}
@media (pointer: coarse) {
  .seer-mark-reference {
    padding: 0.25em 0.35em;
    min-height: 2rem;
    background: rgb(255 255 255 / 9%);
    border-radius: 0.4em;
  }
}
.mark-facts {
  margin-top: 0.4em;
  font-size: 0.88em;
  color: #a5defc;
}
</style>
