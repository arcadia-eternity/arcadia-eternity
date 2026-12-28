<template>
  <div class="min-h-full bg-slate-50 px-3 py-5 sm:px-6 sm:py-8">
    <div class="max-w-6xl mx-auto">
      <DexBackLink tab="species" />

      <!-- 加载状态 -->
      <div v-if="loading" class="text-center py-16">
        <div class="text-gray-800 text-lg">加载中...</div>
      </div>

      <!-- 错误状态 -->
      <div v-else-if="error" class="text-center py-16">
        <div class="text-red-600 text-lg">{{ error }}</div>
      </div>

      <!-- 精灵详情 -->
      <div v-else-if="species" class="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <!-- 精灵头部信息 -->
        <div class="min-w-0 space-y-3 rounded-lg border border-teal-200 bg-teal-50 p-4 lg:sticky lg:top-4">
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-2xl font-bold text-gray-800">{{ getSpeciesName() }}</h1>
            <span class="text-sm text-gray-500">#{{ String(species.num).padStart(3, '0') }}</span>
            <span class="ml-auto inline-flex items-center gap-1 text-gray-600">
              <ElementIcon
                v-for="kind in effectiveElements(species, gameDataStore.rules?.mechanics?.dualElements)"
                :key="kind"
                :element="kind"
                class="size-6"
              />
              {{ getElementName() }}
            </span>
          </div>
          <label v-if="skinOptions.length" class="flex items-center gap-3 text-sm text-slate-700">
            皮肤
            <select
              v-model="skinKey"
              class="min-w-0 flex-1 rounded-md border border-teal-200 bg-white px-2 py-2 focus:outline-teal-600"
            >
              <option value="">默认皮肤</option>
              <option v-for="{ skin } in skinOptions" :key="skin.key" :value="skin.key">{{ skin.name }}</option>
            </select>
          </label>
          <SkinPreview :species="species" :skin="previewSkin" />
          <ContentDescription
            class="text-sm leading-relaxed text-slate-700 empty:hidden"
            namespace="species"
            :content-id="species.id"
            :context="{ species }"
            :fallback="i18next.t(`${species.id}.description`, { ns: 'species', nsSeparator: false, defaultValue: '' })"
          />
        </div>

        <div class="min-w-0 space-y-4">
          <!-- 种族值 -->
          <div class="rounded-lg border border-slate-200 bg-white p-4 sm:p-6">
            <h2 class="text-xl font-bold text-gray-800 mb-4">
              {{ i18next.t('dex.speciesDetail.stats', { ns: 'webui' }) }}
              <span class="ml-2 text-sm font-medium text-teal-800">合计 {{ statTotal }}</span>
            </h2>
            <div class="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div
                v-for="(value, stat) in species.baseStats"
                :key="stat"
                class="bg-white border border-gray-200 rounded-lg p-3"
              >
                <div class="text-gray-600 text-sm">{{ getStatName(stat) }}</div>
                <div class="text-gray-800 font-bold text-lg">{{ value }}</div>
                <div aria-hidden="true" class="mt-1 h-1 rounded bg-slate-100">
                  <div
                    class="h-full rounded bg-teal-600"
                    :style="{ width: `${(Math.max(0, value) / statPeak) * 100}%` }"
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- 物理特征 -->
          <div class="rounded-lg border border-slate-200 bg-white p-4 sm:p-6">
            <h2 class="text-xl font-bold text-gray-800 mb-4">物理特征</h2>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <!-- 性别比例 -->
              <div class="bg-white border border-gray-200 rounded-lg p-3">
                <div class="text-gray-600 text-sm mb-2">
                  {{ i18next.t('dex.speciesDetail.genderRatio', { ns: 'webui' }) }}
                </div>
                <div v-if="genderPercent" class="space-y-1">
                  <div class="flex items-center space-x-2">
                    <div class="w-3 h-3 bg-blue-500 rounded-full"></div>
                    <span class="text-gray-800"
                      >{{ i18next.t('dex.speciesDetail.male', { ns: 'webui' }) }}: {{ genderPercent[1] }}%</span
                    >
                  </div>
                  <div class="flex items-center space-x-2">
                    <div class="w-3 h-3 bg-pink-500 rounded-full"></div>
                    <span class="text-gray-800"
                      >{{ i18next.t('dex.speciesDetail.female', { ns: 'webui' }) }}: {{ genderPercent[0] }}%</span
                    >
                  </div>
                </div>
                <div v-else class="text-gray-600">
                  {{
                    i18next.t(
                      species?.genderRatio === 'Fusion' ? 'dex.speciesDetail.fusion' : 'dex.speciesDetail.genderless',
                      { ns: 'webui' },
                    )
                  }}
                </div>
              </div>

              <!-- 身高范围 -->
              <div class="bg-white border border-gray-200 rounded-lg p-3">
                <div class="text-gray-600 text-sm mb-2">
                  {{ i18next.t('dex.speciesDetail.heightRange', { ns: 'webui' }) }}
                </div>
                <div class="text-gray-800">
                  {{ species.heightRange[0] }} - {{ species.heightRange[1] }}
                  {{ i18next.t('dex.speciesDetail.cm', { ns: 'webui' }) }}
                </div>
              </div>

              <!-- 体重范围 -->
              <div class="bg-white border border-gray-200 rounded-lg p-3">
                <div class="text-gray-600 text-sm mb-2">
                  {{ i18next.t('dex.speciesDetail.weightRange', { ns: 'webui' }) }}
                </div>
                <div class="text-gray-800">
                  {{ species.weightRange[0] }} - {{ species.weightRange[1] }}
                  {{ i18next.t('dex.speciesDetail.kg', { ns: 'webui' }) }}
                </div>
              </div>
            </div>
          </div>

          <section
            v-for="group in skillGroups"
            :key="group.title"
            class="rounded-lg border border-slate-200 bg-white p-4 sm:p-6"
          >
            <h2 class="mb-3 text-xl font-bold">{{ group.title }}</h2>
            <article
              v-for="entry in group.entries"
              :key="`${entry.id}-${entry.level}-${entry.hidden}`"
              class="border-b border-slate-200 py-3 last:border-b-0"
            >
              <RouterLink
                :to="{ name: 'SkillDetail', params: { id: entry.id }, query: route.query }"
                class="inline-flex items-center gap-2 font-semibold text-teal-800 hover:underline"
              >
                <span v-if="entry.level !== undefined" class="text-sm font-normal tabular-nums text-slate-600"
                  >Lv.{{ entry.level }}</span
                >
                {{ getSkillName(entry.id) }}
                <span v-if="entry.hidden" class="rounded bg-purple-100 px-2 text-xs text-purple-800">隐藏</span>
                <ChevronRightIcon class="size-4" />
              </RouterLink>
              <div v-if="entry.skill" class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                <span class="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1">
                  <ElementIcon :element="entry.skill.element" :size="16" aria-hidden="true" />
                  {{
                    gameplayName('element', entry.skill.element, gameDataStore.getElement(entry.skill.element)?.name)
                  }}
                </span>
                <span>{{
                  i18next.t(`category.${entry.skill.category}`, { ns: 'battle', defaultValue: entry.skill.category })
                }}</span>
                <span>威力 {{ entry.skill.power }}</span
                ><span>{{ entry.skill.sureHit ? '必中' : `命中 ${entry.skill.accuracy}%` }}</span
                ><span>怒气 {{ entry.skill.rage }}</span>
              </div>
              <ContentDescription
                namespace="skill"
                :content-id="entry.id"
                :context="{ skill: entry.skill }"
                :fallback="i18next.t(`${entry.id}.description`, { ns: 'skill', nsSeparator: false, defaultValue: '' })"
                class="mt-2 text-sm leading-relaxed text-slate-700 empty:hidden"
              />
            </article>
            <p v-if="!group.entries.length" class="text-sm text-slate-600">无可学习技能</p>
          </section>

          <!-- 特性和纹章 -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section
              v-for="group in markGroups"
              :key="group.key"
              class="rounded-lg border border-slate-200 bg-white p-4 sm:p-6"
            >
              <h2 class="mb-4 text-xl font-bold">{{ i18next.t(`dex.speciesDetail.${group.key}`, { ns: 'webui' }) }}</h2>
              <div v-for="id in group.ids" :key="id" class="mb-3 last:mb-0">
                <RouterLink
                  :to="{ name: 'MarkDetail', params: { id }, query: route.query }"
                  class="font-semibold text-teal-800 hover:underline"
                  >{{ getMarkName(id) }}</RouterLink
                >
                <ContentDescription
                  class="mt-1 text-sm leading-relaxed text-slate-600 empty:hidden"
                  namespace="mark"
                  :content-id="id"
                  :context="{ mark: gameDataStore.marks.byId[id] }"
                  :fallback="
                    i18next.t(`${id}.description`, {
                      ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
                      nsSeparator: false,
                      defaultValue: '',
                    })
                  "
                />
              </div>
              <p v-if="!group.ids.length" class="text-sm text-slate-600">无</p>
            </section>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { effectiveElements } from '@arcadia-eternity/const'
import DexBackLink from './DexBackLink.vue'
import ContentDescription from '@/components/ContentDescription'
import { gameplayName } from '@/i18n/environment'
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useGameDataStore } from '@/stores/gameData'
import { useTranslation } from 'i18next-vue'
import SkinPreview from '@/components/team/SkinPreview.vue'
import { skinsForSpecies } from '@/services/skins'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { ChevronRightIcon } from '@heroicons/vue/24/outline'

const { i18next } = useTranslation()
const route = useRoute()
const gameDataStore = useGameDataStore()

const loading = ref(true)
const error = ref<string | null>(null)

const species = computed(() => {
  const id = route.params.id as string
  return gameDataStore.species.byId[id] || null
})
const skinKey = ref('')
const skinOptions = computed(() => (species.value ? skinsForSpecies(species.value.id, { includeForms: true }) : []))
const previewSkin = computed(() => skinOptions.value.find(({ skin }) => skin.key === skinKey.value)?.skin)
watch(species, () => {
  skinKey.value = ''
})

function getSpeciesName(): string {
  if (!species.value) return ''
  try {
    return i18next.t(`${species.value.id}.name`, { ns: 'species' }) || species.value.id
  } catch {
    return species.value.id
  }
}

const markGroups = computed(() => [
  { key: 'abilities', ids: species.value?.ability ?? [] },
  { key: 'emblems', ids: species.value?.emblem ?? [] },
])
const genderPercent = computed(() => {
  const ratio = species.value?.genderRatio
  if (!ratio || ratio === 'Fusion' || ratio[0] + ratio[1] <= 0) return null
  return ratio.map(weight => Number(((100 * weight) / (ratio[0] + ratio[1])).toFixed(2)))
})
const statValues = computed(() => (species.value ? Object.values(species.value.baseStats) : []))
const statTotal = computed(() => statValues.value.reduce((sum, value) => sum + value, 0))
const statPeak = computed(() => Math.max(1, ...statValues.value))
const skillGroups = computed(() => {
  const row = (id: string, level?: number, hidden = false) => ({
    id,
    level,
    hidden,
    skill: gameDataStore.skills.byId[id],
  })
  const learned = [...(species.value?.learnable_skills ?? [])].sort((a, b) => a.level - b.level)
  const groups = [
    {
      title: i18next.t('dex.speciesDetail.learnableSkills', { ns: 'webui' }),
      entries: learned.map(s => row(s.skill_id, s.level, s.hidden)),
    },
  ]
  const inherited = species.value?.inheritance?.skills
  if (inherited?.length) groups.push({ title: '遗传技能', entries: inherited.map(id => row(id)) })
  return groups
})

function getElementName(): string {
  return species.value
    ? effectiveElements(species.value, gameDataStore.rules?.mechanics?.dualElements)
        .map(element => gameplayName('element', element, gameDataStore.getElement(element)?.name))
        .join(' / ')
    : ''
}

function getStatName(stat: string): string {
  try {
    return i18next.t(`stats.${stat === 'hp' ? 'maxHp' : stat}`, { ns: 'webui', defaultValue: stat })
  } catch {
    return stat
  }
}

function getSkillName(skillId: string): string {
  try {
    return i18next.t(`${skillId}.name`, { ns: 'skill', nsSeparator: false, defaultValue: skillId }) || skillId
  } catch {
    return skillId
  }
}

function getMarkName(markId: string): string {
  try {
    return (
      i18next.t(`${markId}.name`, {
        ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
      }) || markId
    )
  } catch {
    return markId
  }
}

onMounted(async () => {
  try {
    if (!gameDataStore.loaded) {
      await gameDataStore.initialize()
    }

    if (!species.value) {
      error.value = '未找到该精灵'
    }
  } catch (e) {
    error.value = '加载数据失败'
    console.error('Failed to load species data:', e)
  } finally {
    loading.value = false
  }
})
</script>
