<script setup lang="ts">
import ItemIcon from './ItemIcon.vue'
import { rewardIcon } from './itemArt'
import { computed, inject, type Ref } from 'vue'
import i18next from 'i18next'
import { Category } from '@arcadia-eternity/const'
import type { ExpeditionContent, GemPreview, Member, Run } from '@arcadia-eternity/expedition'
import { Aim, DArrowRight, MagicStick, Odometer, Sunny } from '@element-plus/icons-vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import ContentDescription from '@/components/ContentDescription'
import { gameplayName } from '@/i18n/environment'
import { useGameDataStore } from '@/stores/gameData'
import { bagRun, withRelicCost, skillName, skillUpgrades } from './labels'

const props = defineProps<{
  content: ExpeditionContent
  member?: Member
  move: string
  replacing?: string
  largeIcon?: boolean
  compact?: boolean
  level?: number
  preview?: GemPreview
}>()
const data = useGameDataStore()
const skill = computed(() => props.content.index.getSkill(props.move))
const owner = computed(() =>
  !props.member || props.replacing === undefined
    ? props.member
    : {
        ...props.member,
        skills: props.replacing
          ? props.member.skills.map(id => (id === props.replacing ? props.move : id))
          : [...props.member.skills, props.move],
      },
)
const run = inject<Ref<Run> | undefined>(bagRun, undefined)
const value = computed(() =>
  withRelicCost(
    run?.value,
    props.preview ?? (owner.value && props.content.rewards.preview?.(owner.value, props.move)) ?? skill.value,
  ),
)
const description = computed(() => i18next.t(props.move + '.description', { ns: 'skill', defaultValue: '' }))
const element = computed(() => gameplayName('element', skill.value.element, data.getElement(skill.value.element)?.name))
const category = computed(() =>
  i18next.t('category.' + skill.value.category, { ns: 'battle', defaultValue: skill.value.category }),
)
</script>

<template>
  <span v-if="compact" class="seer-skill-face" :class="{ 'seer-skill-face--gold': skill.category === Category.Climax }">
    <span class="seer-skill-type"
      ><ElementIcon :element="skill.element" :size="26" aria-hidden="true" />{{ category }}</span
    >
    <strong
      >{{ skillName(move) }}<i v-if="level != null">Lv.{{ level }}</i></strong
    >
    <span class="seer-skill-stat"
      >威力<b>{{ value.power ?? '—' }}</b></span
    >
    <span class="seer-skill-stat"
      >怒气<b>{{ value.rage }}</b></span
    >
  </span>
  <span v-else class="skill-facts" :class="{ 'large-icon': largeIcon }">
    <span v-if="largeIcon" class="badge"><ElementIcon :element="skill.element" :size="52" aria-hidden="true" /></span>
    <strong>{{ skillName(move) }}</strong>
    <span class="skill-tags">
      <span class="skill-element"
        ><ElementIcon v-if="!largeIcon" :element="skill.element" :size="18" aria-hidden="true" />{{ element }}</span
      >
      <span>{{ category }}</span>
      <span v-if="skill.category === Category.Climax" class="climax">必杀</span>
    </span>
    <span class="skill-metrics">
      <span><Sunny aria-hidden="true" />威力 {{ value.power || '—' }}</span>
      <span><Aim aria-hidden="true" />命中 {{ value.accuracy }}%</span>
      <span><Odometer aria-hidden="true" />怒耗 {{ value.rage }}</span>
      <span><DArrowRight aria-hidden="true" />先制 {{ value.priority }}</span>
    </span>
    <ContentDescription
      namespace="skill"
      :content-id="move"
      :fallback="description"
      :context="{ skill: { ...skill, ...value } }"
    />
    <span v-for="id in member ? skillUpgrades(member, move) : []" :key="id" class="skill-upgrade">
      <MagicStick aria-hidden="true" />
      <ItemIcon :icon="rewardIcon(id, content.rewards.item(id).gem?.family)" />
      {{ content.rewards.item(id).title }} · {{ content.rewards.item(id).detail }}
    </span>
  </span>
</template>

<style scoped>
.skill-facts {
  display: grid;
  gap: 0.2rem 0.5rem;
  text-align: left;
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
