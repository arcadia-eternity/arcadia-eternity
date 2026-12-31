<script setup lang="ts">
import { type SkillMessage, type AttributeModifierInfo, Category } from '@arcadia-eternity/const'
import BattleFrame from './BattleFrame.vue'
import ElementIcon from './ElementIcon.vue'
import Tooltip from '../SeerTooltip.vue'
import ModifiedValue from './ModifiedValue.vue'
import BattleMarkInfo from './BattleMarkInfo.vue'
import { Z_INDEX } from '@/constants/zIndex'
import ContentDescription from '@/components/ContentDescription'
import i18next from 'i18next'
import { computed, ref } from 'vue'
import { climax, skillDescription, skillLabel, skillName, skillType } from './commandDock'
import { useGameDataStore } from '@/stores/gameData'
import { SkillMarkRelationService } from '@/services/skillMarkRelationService'
import climaxEmblem from '@/assets/battle/commands/climax-emblem.svg?inline'

const gameDataStore = useGameDataStore()

const props = defineProps<{
  skill: SkillMessage
  disabled?: boolean
  // Modifier 信息
  powerModifierInfo?: AttributeModifierInfo<number>
  accuracyModifierInfo?: AttributeModifierInfo<number>
  rageModifierInfo?: AttributeModifierInfo<number>
  typeEffectiveness?: number
}>()

const detailsRequested = ref(false)
const emit = defineEmits<{
  (e: 'click', id: string): void
}>()

function selectSkill() {
  detailsRequested.value = false
  emit('click', props.skill.id)
}

const category = computed(() => skillType(props.skill))
const isClimax = computed(() => climax(props.skill))
const name = computed(() => skillName(props.skill))
const description = computed(() => skillDescription(props.skill))
const typeEffectivenessContainerClass = computed(() => {
  if (props.skill.category === Category.Status) return ''
  const multiplier = props.typeEffectiveness ?? 1
  if (multiplier > 1) return 'battle-skill__element--strong'
  if (multiplier < 1) return 'battle-skill__element--weak'
  return ''
})

const typeEffectivenessInfo = computed(() => {
  const effectiveness = props.typeEffectiveness ?? 1

  if (effectiveness > 1) {
    return {
      text: '效果拔群',
      multiplier: `×${effectiveness}`,
      textClass: 'text-red-400 font-bold',
      bgClass: 'bg-red-500/20 border border-red-500/50',
    }
  } else if (effectiveness < 1) {
    return {
      text: '效果不佳',
      multiplier: `×${effectiveness}`,
      textClass: 'text-gray-400 font-bold',
      bgClass: 'bg-gray-500/20 border border-gray-500/50',
    }
  }

  return {
    text: '普通效果',
    multiplier: '×1',
    textClass: 'text-gray-300',
    bgClass: 'bg-gray-600/20 border border-gray-600/50',
  }
})

// 技能印记关联分析
const skillMarkRelations = computed(() => {
  if (!gameDataStore.loaded || !props.skill.baseId) return []

  const relationService = new SkillMarkRelationService(
    gameDataStore.skills.byId,
    gameDataStore.marks.byId,
    gameDataStore.effectMarkRelations,
  )

  const analysis = relationService.analyzeSkillMarkRelations(props.skill.baseId)
  // 只显示前3个最相关的印记，避免tooltip过长
  return analysis.relatedMarks.slice(0, 3)
})
</script>

<template>
  <div class="battle-skill-slot" :class="{ 'battle-skill-slot--climax': isClimax }">
    <Tooltip instant portal position="top" content-class="skill-description" v-model:show="detailsRequested">
      <template #trigger>
        <div class="battle-skill__trigger">
          <button
            class="battle-skill"
            :class="{ 'battle-skill--climax': isClimax }"
            :style="{ zIndex: Z_INDEX.SKILL_BUTTON }"
            data-testid="skill-button"
            :data-skill-id="skill.id"
            :data-skill-base-id="skill.baseId"
            :disabled="disabled"
            :aria-label="skillLabel(skill)"
            @click="selectSkill"
          >
            <BattleFrame variant="skill" />
            <img v-if="isClimax" :src="climaxEmblem" class="battle-skill__emblem" alt="" aria-hidden="true" />
            <div v-if="isClimax && !disabled" class="battle-skill__particles" aria-hidden="true">
              <span
                v-for="particle in 8"
                :key="particle"
                class="battle-skill__particle"
                :style="{ '--particle': particle }"
              />
            </div>
            <div class="battle-skill__content" aria-hidden="true">
              <div class="battle-skill__identity">
                <div class="battle-skill__element" :class="typeEffectivenessContainerClass">
                  <ElementIcon :element="skill.element" />
                </div>
                <span class="battle-skill__category">{{ category }}</span>
              </div>
              <div class="battle-skill__data">
                <span class="battle-skill__name">{{ name }}</span>
                <div class="battle-skill__stat battle-skill__stat--power">
                  <span>{{ i18next.t('power', { ns: 'battle' }) }}</span>
                  <ModifiedValue :value="skill.power" :attribute-info="powerModifierInfo" size="sm" inline />
                </div>
                <div class="battle-skill__stat battle-skill__stat--rage">
                  <span>{{ i18next.t('rage', { ns: 'battle' }) }}</span>
                  <ModifiedValue :value="skill.rage" :attribute-info="rageModifierInfo" size="sm" inline />
                </div>
              </div>
            </div>
          </button>
          <button
            class="battle-skill__info"
            type="button"
            :aria-label="`${name}详情`"
            :aria-expanded="detailsRequested"
            @click.stop="detailsRequested = !detailsRequested"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="10" cy="10" r="7" />
              <path d="M10 9v5m0-9v1" />
            </svg>
          </button>
        </div>
      </template>
      <div class="skill-description__body">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-cyan-300 m-0">{{ name }}</h3>
          <div class="px-2 py-1 rounded text-xs" :class="typeEffectivenessInfo.bgClass">
            <span :class="typeEffectivenessInfo.textClass">
              {{ typeEffectivenessInfo.text }} {{ typeEffectivenessInfo.multiplier }}
            </span>
          </div>
        </div>
        <ContentDescription namespace="skill" :content-id="skill.baseId" :fallback="description" :context="{ skill }" />

        <!-- 技能属性详情 -->
        <div class="mt-3 border-t pt-2">
          <h4 class="text-yellow-300 text-sm font-medium mb-2">技能属性</h4>
          <div class="grid grid-cols-2 gap-2 text-sm">
            <div class="flex justify-between">
              <span class="text-gray-300">威力:</span>
              <ModifiedValue :value="skill.power" :attribute-info="powerModifierInfo" size="sm" inline />
            </div>
            <div class="flex justify-between">
              <span class="text-gray-300">命中:</span>
              <ModifiedValue :value="skill.accuracy" :attribute-info="accuracyModifierInfo" size="sm" inline />
            </div>
            <div class="flex justify-between">
              <span class="text-gray-300">怒气:</span>
              <ModifiedValue :value="skill.rage" :attribute-info="rageModifierInfo" size="sm" inline />
            </div>
            <div class="flex justify-between">
              <span class="text-gray-300">类别:</span>
              <span class="text-white">{{ category }}</span>
            </div>
          </div>
        </div>

        <!-- 相关印记 -->
        <div v-if="skillMarkRelations.length > 0" class="mt-3 border-t pt-2">
          <div class="space-y-2">
            <BattleMarkInfo
              v-for="relation in skillMarkRelations"
              :key="`${relation.markId}-${relation.relationType}`"
              :mark-id="relation.markId"
              :relation="relation"
              :show-description="true"
            />
          </div>
        </div>
      </div>
    </Tooltip>
  </div>
</template>

<style scoped>
.battle-skill__trigger {
  position: relative;
}
.battle-skill__info {
  position: absolute;
  right: 6px;
  bottom: 5px;
  width: 22px;
  height: 22px;
  color: #b6d8e4;
  border-radius: 50%;
  cursor: pointer;
  z-index: 40;
}
.battle-skill__info svg {
  width: 18px;
  height: 18px;
  margin: auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
}
.battle-skill__info svg circle {
  fill: #112633;
}
.battle-skill__info:hover,
.battle-skill__info[aria-expanded='true'] {
  color: #ebfcff;
}
.battle-skill__info:focus-visible {
  outline: 2px solid var(--battle-cyan);
}
.battle-skill-slot {
  width: 100%;
  min-width: 0;
}
.battle-skill-slot :deep(.relative.inline-block) {
  width: 100%;
}
.battle-skill {
  display: block;
  position: relative;
  width: 100%;
  height: 108px;
  padding: 0;
  text-align: left;
  cursor: pointer;
  border-radius: 12px;
  transition:
    filter 0.12s,
    box-shadow 0.12s;
}
.battle-skill:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.battle-skill:hover:not(:disabled) {
  filter: brightness(1.22);
  box-shadow:
    0 0 12px #66ffff30,
    inset 0 0 12px #66ffff20;
}
.battle-skill:active:not(:disabled) {
  filter: brightness(0.9);
}
.battle-skill:focus-visible {
  outline: 2px solid var(--battle-cyan);
  outline-offset: 4px;
}
/* UI_FightSkillBrief positions mapped from the original 158 × 85 symbol. */
.battle-skill__content {
  container-type: size;
  overflow: hidden;
  border-radius: inherit;
  position: absolute;
  inset: 0;
  pointer-events: none;
  color: var(--battle-gold);
  text-shadow: 1px 1px #000;
}
.battle-skill__element {
  position: absolute;
  /* The 40-unit medallion and radar share the original (32, 34) anchor. */
  left: 20.253%;
  top: 40%;
  transform: translate(-50%, -50%);
  width: min(32cqw, 47.06cqh);
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  border-radius: 50%;
}
/* The radar spans three medallion diameters, independent of card width. */
.battle-skill__element::before {
  content: '';
  position: absolute;
  inset: -100%;
  z-index: -1;
  background: url('@/assets/battle/commands/skill-radar.svg?inline') center / contain no-repeat;
}
.battle-skill__element--strong {
  box-shadow:
    inset 0 0 0 1px #b0f5ff,
    0 0 7px #5ad8ec;
}
.battle-skill__element--weak {
  box-shadow:
    inset 0 0 0 1px #8d9ba8,
    0 0 5px #08101c;
}
.battle-skill__element :deep(img) {
  width: 80% !important;
  height: 80% !important;
  min-height: 0 !important;
  object-fit: contain;
}
.battle-skill__category {
  position: absolute;
  left: 20.253%;
  transform: translateX(-50%);
  top: 67.06%;
  width: 29.11%;
  font-size: 14px;
  line-height: 19px;
  text-align: center;
}
.battle-skill__name {
  position: absolute;
  left: 39.87%;
  top: 15.29%;
  right: 5%;
  font-size: 16px;
  line-height: 20px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.battle-skill__stat {
  position: absolute;
  left: 39.87%;
  right: 7%;
  display: grid;
  grid-template-columns: max(2.35em, 41.6%) minmax(0, 1fr);
  align-items: center;
  font-size: 15px;
  line-height: 19px;
}
.battle-skill__stat--power {
  top: 40.59%;
}
.battle-skill__stat--rage {
  top: 66.47%;
}
.battle-skill__stat :deep(span) {
  font-size: inherit;
  line-height: inherit;
}
.battle-skill--climax:not(:disabled) {
  box-shadow: 0 0 8px #62e7f464;
  animation: climax-cyan-glow 2.4s ease-in-out infinite;
}
.battle-skill__emblem {
  position: absolute;
  top: 3px;
  left: 5px;
  width: 19px;
  height: 19px;
  pointer-events: none;
  filter: drop-shadow(0 0 4px #62e7f4);
}
.battle-skill:disabled .battle-skill__emblem {
  filter: saturate(0.3);
}
.battle-skill__particles {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.battle-skill__particle {
  position: absolute;
  left: calc(8% + var(--particle) * 10%);
  bottom: 3%;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #b9f6ff;
  box-shadow:
    0 0 4px #63e9f6,
    0 0 7px #279eae;
  opacity: 0;
  animation: climax-cyan-particle 2.8s ease-out infinite;
  animation-delay: calc(var(--particle) * -0.35s);
}
@keyframes climax-cyan-glow {
  0%,
  100% {
    box-shadow: 0 0 8px #62e7f464;
  }
  50% {
    box-shadow: 0 0 13px #62e7f498;
  }
}
@keyframes climax-cyan-particle {
  0% {
    opacity: 0;
    transform: translate(0, 0) scale(0.6);
  }
  20% {
    opacity: 0.9;
  }
  100% {
    opacity: 0;
    transform: translate(6px, -66px) scale(0.2);
  }
}
:global(.battle-shell[data-motion='simple'] .battle-skill__particle),
:global(.battle-shell[data-motion='reduced'] .battle-skill__particle) {
  display: none;
}
:global(.battle-shell[data-motion='simple'] .battle-skill--climax:not(:disabled)),
:global(.battle-shell[data-motion='reduced'] .battle-skill--climax:not(:disabled)) {
  animation: none;
}
@media (prefers-reduced-motion: reduce) {
  .battle-skill__particle {
    display: none;
  }
  .battle-skill--climax:not(:disabled) {
    animation: none;
  }
}
</style>
