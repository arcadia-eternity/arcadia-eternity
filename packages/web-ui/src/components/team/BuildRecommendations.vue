<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { computed, ref, watch } from 'vue'
import { teamConstraintIssues } from '@arcadia-eternity/const'
import { applyPetPreset, type PetSchemaType, type PublishedPetPreset } from '@arcadia-eternity/schema'
import { assertPresetRequirements } from '@arcadia-eternity/content-sdk/environment-rules'
import { useGameDataStore } from '@/stores/gameData'
import { useValidationStore } from '@/stores/validation'
import { buildDifferences, buildStatSteps, statList, statNames } from '@/utils/teamBuildComparison'

const props = defineProps<{
  pet: PetSchemaType
  team: PetSchemaType[]
  presets: PublishedPetPreset[]
  format: Parameters<typeof buildDifferences>[2]
}>()
const emit = defineEmits<{ apply: [pet: PetSchemaType] }>()
const game = useGameDataStore()
const validation = useValidationStore()
const selected = ref('')
const expanded = ref(false)
const mode = ref('整套')
const choices = computed(() => props.presets.filter(row => row.species === props.pet.species))
const visibleChoices = computed(() => (expanded.value ? choices.value : choices.value.slice(0, 2)))
const action = computed(() =>
  mode.value === '仅配招' ? '应用配招' : mode.value === '仅培养' ? '应用培养' : '应用整套',
)
function summary(choice: PublishedPetPreset) {
  const { nature, evs, skills } = choice.fields
  const focus = statList
    .filter(stat => (evs?.[stat] ?? 0) >= 200)
    .map(stat => statNames[stat])
    .join(' / ')
  const move = choice.fields.inheritedSkill || skills?.[3] || skills?.[0]
  return [nature && props.format('nature', nature), focus, move && props.format('skills', move)]
    .filter(Boolean)
    .join(' · ')
}
const preset = computed(() => choices.value.find(row => row.id === selected.value))
watch(
  [() => props.pet.id, () => props.pet.species, () => game.rules, () => game.environmentVersion, () => props.presets],
  () => {
    expanded.value = false
    close()
  },
)
function close() {
  selected.value = ''
  mode.value = '整套'
}
function toggleChoices() {
  expanded.value = !expanded.value
  close()
}
const preview = computed(() => {
  const source = preset.value
  if (!source) return
  const { skills, inheritedSkill, nature, evs, emblem, ability } = source.fields
  const fields =
    mode.value === '仅配招'
      ? { skills, inheritedSkill }
      : mode.value === '仅培养'
        ? { nature, evs }
        : { skills, inheritedSkill, nature, evs, emblem, ability }
  const candidate = applyPetPreset(props.pet, fields)
  let issue: string | undefined
  try {
    const required = source.requiredContent
    const requiredContent =
      mode.value === '仅培养'
        ? { species: required?.species, natures: required?.natures }
        : mode.value === '仅配招'
          ? { species: required?.species, skills: required?.skills }
          : required
    assertPresetRequirements(
      { ...source, requiredContent },
      {
        species: game.getSpecies,
        skills: game.getSkill,
        natures: game.getNature,
        marks: game.getMark,
        enhancements: game.getEnhancement,
      },
    )
    const previous = validation.validatePet(props.pet).errors
    issue = validation
      .validatePet(candidate)
      .errors.find(
        error =>
          !previous.some(
            old => old.message === error.message && old.field === error.field && old.section === error.section,
          ),
      )?.message
    const constraints = game.rules?.constraints
    const team = props.team.map(member => (member.id === candidate.id ? candidate : member))
    const existing = teamConstraintIssues(constraints, props.team, 'team')
    issue ??= teamConstraintIssues(constraints, team, 'team').find(
      problem => !existing.some(old => old.ruleId === problem.ruleId && old.members.length >= problem.members.length),
    )?.message
  } catch {
    issue = '当前环境缺少方案所需的内容或规则'
  }
  return {
    candidate,
    issue,
    changes: buildDifferences(props.pet, candidate, props.format),
    before: buildStatSteps(props.pet, game),
    after: buildStatSteps(candidate, game),
  }
})
function apply() {
  if (!preview.value?.changes.length || preview.value.issue) return
  emit('apply', preview.value.candidate)
  close()
}
</script>

<template>
  <section v-if="choices.length" class="recommendations" aria-label="推荐配置" @keydown.esc="close">
    <div class="flex flex-wrap justify-between items-center gap-2 mb-2">
      <h3 class="font-semibold">推荐配置</h3>
      <SeerButton v-if="choices.length > 2" link type="primary" :aria-expanded="expanded" @click="toggleChoices">{{
        expanded ? '收起' : `全部 ${choices.length} 套`
      }}</SeerButton>
    </div>
    <div class="choices">
      <button
        v-for="choice in visibleChoices"
        :key="choice.id"
        type="button"
        :aria-pressed="choice.id === selected"
        @click="choice.id === selected ? close() : (selected = choice.id)"
      >
        {{ choice.name }}
        <small>{{ summary(choice) }}</small>
      </button>
    </div>
    <div v-if="preview" class="grid gap-3 mt-3" data-testid="preset-preview">
      <div class="flex flex-wrap gap-2" role="group" aria-label="应用范围">
        <button
          v-for="scope in ['整套', '仅配招', '仅培养']"
          :key="scope"
          type="button"
          :aria-pressed="mode === scope"
          @click="mode = scope"
        >
          {{ scope }}
        </button>
      </div>
      <div v-if="preview.changes.length">
        <div v-for="change in preview.changes" :key="change.label" class="difference">
          <span>{{ change.label }}</span
          ><span>{{ change.before }}</span
          ><span>→</span><strong>{{ change.after }}</strong>
        </div>
      </div>
      <span v-else>当前配置已匹配</span>
      <div class="stats" aria-label="最终能力值">
        <div v-for="stat in statList" :key="stat">
          {{ statNames[stat] }}
          <strong>
            <template v-if="preview.before[stat]?.total !== preview.after[stat]?.total">
              {{ preview.before[stat]?.total ?? '—' }} →
            </template>
            {{ preview.after[stat]?.total ?? '—' }}
          </strong>
        </div>
      </div>
      <span v-if="preview.issue" role="alert" class="text-(--el-color-danger)">{{ preview.issue }}</span>
      <div class="flex justify-end">
        <SeerButton @click="close">取消</SeerButton>
        <SeerButton type="primary" :disabled="!!preview.issue || !preview.changes.length" @click="apply">{{
          action
        }}</SeerButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.recommendations {
  padding: 12px 14px;
  border: 1px solid var(--panel-line);
  border-radius: 12px;
  background: var(--el-bg-color);
  font-size: 14px;
  overflow-wrap: anywhere;
}
button[aria-pressed] {
  border: 1px solid var(--el-border-color);
  padding: 5px 10px;
  border-radius: 8px;
  cursor: pointer;
}
.choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
  gap: 8px;
}
.choices button {
  text-align: left;
  padding: 9px 12px;
}
small {
  display: block;
  margin-top: 3px;
  color: var(--el-text-color-regular);
}
button[aria-pressed]:hover,
button[aria-pressed='true'] {
  color: var(--el-color-primary);
  border-color: currentColor;
  background: var(--el-color-primary-light-9);
}
.difference {
  display: grid;
  grid-template-columns: 5em 1fr auto 1fr;
  padding: 5px 0;
  gap: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  color: var(--el-text-color-secondary);
}
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
  gap: 6px;
  text-align: center;
  font-size: 13px;
}
.stats div {
  background: var(--el-fill-color-light);
  border-radius: 6px;
  padding: 6px 0;
}
strong {
  display: block;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
</style>
