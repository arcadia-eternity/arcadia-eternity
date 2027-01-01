<script setup lang="ts">
import ItemIcon from './ItemIcon.vue'
import { rewardIcon } from './itemArt'
import { computed } from 'vue'
import i18next from 'i18next'
import { Category } from '@arcadia-eternity/const'
import { Aim, DArrowRight, MagicStick, Odometer, Sunny } from '@element-plus/icons-vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import SeerMarkReference from '@/components/SeerMarkReference.vue'
import { SkillMarkRelationService } from '@/services/skillMarkRelationService'
import { compileRichDescription } from '@/i18n/richDescription'
import { contentLanguage, serverText } from '@/i18n/serverContent'
import ContentDescription from '@/components/ContentDescription'
import { useGameDataStore } from '@/stores/gameData'
import { elementName, emblemName, skillName } from './labels'

import type { SkillSchemaType } from '@arcadia-eternity/schema'

const props = defineProps<{
  skill: Pick<SkillSchemaType, 'id' | 'element' | 'category' | 'power' | 'rage' | 'accuracy' | 'priority'>
  upgrades?: { id: string; family?: string; title?: string; detail?: string }[]
  largeIcon?: boolean
  compact?: boolean
  level?: number
}>()
const data = useGameDataStore()
const description = computed(() => i18next.t(props.skill.id + '.description', { ns: 'skill', defaultValue: '' }))
const related = computed(() => {
  const relations = new SkillMarkRelationService(
    data.skills.byId,
    data.marks.byId,
    data.effectMarkRelations,
  ).skillMarkRelations(props.skill.id)
  if (!relations.length) return []
  const inline = new Set<string>()
  try {
    compileRichDescription(
      serverText('skill', props.skill.id, 'description') ?? description.value,
      contentLanguage.value,
      inline,
    )
  } catch {
    inline.clear()
  }
  return [...new Set(relations.map(r => r.markId))].filter(id => !inline.has(id) && emblemName(id) !== id)
})
const element = computed(() => elementName(props.skill.element, data))
const category = computed(() =>
  i18next.t('category.' + props.skill.category, { ns: 'battle', defaultValue: props.skill.category }),
)
</script>

<template>
  <span v-if="compact" class="seer-skill-face" :class="{ 'seer-skill-face--gold': skill.category === Category.Climax }">
    <span class="seer-skill-type"
      ><ElementIcon :element="skill.element" :size="26" aria-hidden="true" />{{ category }}</span
    >
    <strong
      >{{ skillName(skill.id) }}<i v-if="level != null">Lv.{{ level }}</i></strong
    >
    <span class="seer-skill-stat"
      >威力<b>{{ skill.power ?? '—' }}</b></span
    >
    <span class="seer-skill-stat"
      >怒气<b>{{ skill.rage }}</b></span
    >
  </span>
  <span v-else class="skill-facts" :class="{ 'large-icon': largeIcon }">
    <span v-if="largeIcon" class="badge"><ElementIcon :element="skill.element" :size="52" aria-hidden="true" /></span>
    <strong>{{ skillName(skill.id) }}</strong>
    <span class="skill-tags">
      <span class="skill-element"
        ><ElementIcon v-if="!largeIcon" :element="skill.element" :size="18" aria-hidden="true" />{{ element }}</span
      >
      <span :class="{ climax: skill.category === Category.Climax }">{{ category }}</span>
    </span>
    <span class="skill-metrics">
      <span><Sunny aria-hidden="true" />威力 {{ skill.power || '—' }}</span>
      <span><Aim aria-hidden="true" />命中 {{ skill.accuracy }}%</span>
      <span><Odometer aria-hidden="true" />怒耗 {{ skill.rage }}</span>
      <span><DArrowRight aria-hidden="true" />先制 {{ skill.priority }}</span>
    </span>
    <ContentDescription namespace="skill" :content-id="skill.id" :fallback="description" :context="{ skill: skill }" />
    <component
      v-if="related.length"
      :is="related.length > 3 ? 'details' : 'span'"
      :key="skill.id"
      class="related"
      @click.stop
    >
      <summary v-if="related.length > 3">相关印记（{{ related.length }}）</summary>
      <span v-else>相关印记</span>
      <SeerMarkReference v-for="id in related" :key="id" :id="id" />
    </component>
    <span v-for="item in upgrades" :key="item.id" class="skill-upgrade">
      <MagicStick aria-hidden="true" />
      <ItemIcon :icon="rewardIcon(item.id, item.family)" />
      {{ item.title }} · {{ item.detail }}
    </span>
  </span>
</template>

<style scoped>
.skill-facts {
  display: grid;
  gap: 0.2rem 0.5rem;
  text-align: left;
}
.related {
  font-size: 0.92em;
  color: #c3ddeb;
}
.related summary {
  cursor: pointer;
}
.related > :deep(.inline-block) {
  margin-inline-start: 0.5em;
}
.skill-tags,
.skill-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.6rem;
  align-items: center;
}
.skill-element,
.skill-metrics > span,
.skill-upgrade {
  display: inline-flex;
  gap: 0.25rem;
  align-items: center;
}
.skill-metrics > span,
.climax {
  background: #0c1b2d;
  border: 1px solid #526982;
  border-radius: 0.3rem;
  padding: 0.1rem 0.35rem;
}
.skill-facts svg {
  width: 1em;
  height: 1em;
  flex: none;
  color: #9cd4ff;
}
.climax,
.skill-upgrade {
  color: #ffe098;
}

.large-icon {
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
}
.large-icon > :nth-child(n + 4) {
  grid-column: 1/-1;
}
.large-icon > strong {
  align-self: end;
}
.large-icon .skill-tags {
  align-self: start;
}
.badge {
  grid-row: 1/3;
  display: grid;
  place-items: center;
  width: 4rem;
  height: 4rem;
  margin-right: 0.3rem;
  border: 2px solid #83cae8;
  border-radius: 50%;
  background: radial-gradient(circle at 50% 70%, #376588, #081b36);
  box-shadow:
    inset 0 3px 6px #06152d,
    0 2px 0 #082039;
}
@container (width < 500px) {
  .badge {
    width: 2.5rem;
    height: 2.5rem;
    margin: 0;
  }
  .badge :deep(.element-icon) {
    max-width: 2rem;
    max-height: 2rem;
    min-height: 0 !important;
  }
  .large-icon .skill-tags {
    font-size: 0.9em;
    gap: 0.25rem;
  }
}
</style>
