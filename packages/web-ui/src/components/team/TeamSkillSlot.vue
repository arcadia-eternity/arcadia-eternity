<script setup lang="ts">
import { computed } from 'vue'
import { useTranslation } from 'i18next-vue'
import type { EditorSkillSlot } from '@/utils/teamContent'
import { useGameDataStore } from '@/stores/gameData'
import { seerSelect } from '@/components/seerSelect'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import ContentDescription from '@/components/ContentDescription'
import SeerButton from '@/components/SeerButton.vue'

const props = defineProps<{
  entry: EditorSkillSlot
  choices: { id: string; inherited?: boolean; reason?: string }[]
  savedOrder?: boolean
  inherited?: boolean
  full?: boolean
}>()
const emit = defineEmits<{ change: [id: string | undefined]; removeMissing: [] }>()
const { i18next } = useTranslation()
const data = useGameDataStore()
const skillCategoryLabel = { normal: '普通技能', climax: '必杀技能', missing: '技能槽' }
const skill = computed(() => (props.entry.id ? data.getSkill(props.entry.id) : undefined))
const description = (id: string) =>
  i18next.t(id + '.description', { ns: 'skill', nsSeparator: false, defaultValue: '' })
const options = computed(() =>
  props.choices.map(({ id, inherited, reason }) => {
    const skill = data.getSkill(id)
    return {
      value: id,
      label: i18next.t(id + '.name', { ns: 'skill', nsSeparator: false, defaultValue: id }),
      skill,
      category: i18next.t('category.' + skill.category, { ns: 'battle', defaultValue: skill.category }),
      inherited,
      reason,
      disabled: !!reason,
    }
  }),
)
</script>

<template>
  <div class="seer-bag-skill seer-loadout-card" :class="{ critical: entry.category === 'climax' }">
    <div class="seer-loadout-caption seer-field-heading text-xs">
      <span>{{
        savedOrder ? `技能槽 ${entry.position + 1}` : `${skillCategoryLabel[entry.category]} ${entry.index + 1}`
      }}</span>
      <el-tag v-if="inherited" size="small">遗传</el-tag>
      <el-tag v-if="entry.overflow" size="small" type="danger">超出槽位</el-tag>
      <span v-else-if="entry.required">必选</span>
      <button
        v-if="entry.id && entry.category !== 'missing'"
        type="button"
        class="seer-field-clear"
        :aria-label="'移除' + skillCategoryLabel[entry.category] + ' ' + (entry.index + 1)"
        @click="emit('change', undefined)"
      />
    </div>
    <div
      v-if="entry.category === 'missing'"
      :data-team-field="'skills.' + entry.position"
      class="flex items-center gap-2"
      data-testid="missing-skill-slot"
    >
      <el-text type="warning" class="break-all">缺失技能 · {{ entry.id }}</el-text>
      <SeerButton link :aria-label="`移除缺失技能 ${entry.id}`" @click="emit('removeMissing')">移除</SeerButton>
    </div>
    <el-select-v2
      v-bind="seerSelect"
      v-else
      :model-value="entry.id"
      :aria-label="skillCategoryLabel[entry.category] + ' ' + (entry.index + 1)"
      :data-testid="entry.category + '-skill-' + entry.index"
      :data-team-field="inherited ? 'inheritedSkill' : undefined"
      :options="options"
      :disabled="!entry.id && (full || !options.length)"
      :placeholder="'选择' + skillCategoryLabel[entry.category]"
      filterable
      class="w-full"
      :height="320"
      :item-height="90"
      @update:model-value="value => emit('change', value)"
    >
      <template #default="{ item }">
        <div class="flex flex-col gap-1 py-2 leading-normal">
          <div class="flex items-center gap-2">
            <ElementIcon :element="item.skill.element" :size="16" />
            <strong>{{ item.label }}</strong>
            <el-tag v-if="item.inherited" size="small" effect="plain">遗传</el-tag>
            <span v-if="item.reason" class="text-xs">{{ item.reason }}</span>
          </div>
          <span class="text-xs"
            >{{ item.category }} · 威力 {{ item.skill.power }} · 怒气 {{ item.skill.rage }} · 命中
            {{ item.skill.accuracy }}%</span
          >
          <ContentDescription
            class="text-xs truncate"
            namespace="skill"
            :content-id="item.value"
            :fallback="description(item.value)"
            :context="{ skill: item.skill }"
          />
        </div>
      </template>
    </el-select-v2>
    <div v-if="entry.id && skill" class="seer-move-summary">
      <div class="seer-move-metrics">
        <ElementIcon :element="skill.element" :size="18" />
        <span
          >威力 <b>{{ skill.power }}</b></span
        >
        <span
          >怒气 <b>{{ skill.rage }}</b></span
        >
        <span
          >命中 <b>{{ skill.accuracy }}%</b></span
        >
      </div>
      <ContentDescription
        namespace="skill"
        :content-id="entry.id"
        :fallback="description(entry.id)"
        :context="{ skill: skill }"
      />
    </div>
  </div>
</template>
