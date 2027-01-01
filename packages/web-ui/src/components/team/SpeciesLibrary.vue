<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import SeerSelect from '@/components/SeerSelect.vue'
import { effectiveElements } from '@arcadia-eternity/const'
import { computed, ref, watch } from 'vue'
import { trainingLimits } from '@arcadia-eternity/const'
import { resolveLearnset } from '@arcadia-eternity/content-sdk/environment-rules'
import { useTranslation } from 'i18next-vue'
import { useVirtualList } from '@vueuse/core'
import { Search, Plus } from '@element-plus/icons-vue'
import { useGameDataStore } from '@/stores/gameData'
import { statList, statNames } from '@/utils/teamBuildComparison'
import { allowsTeamContent } from './createTeamPet'
import PetIcon from '../PetIcon.vue'
import ElementIcon from '../battle/ElementIcon.vue'
import ResourceImage from '../ResourceImage.vue'
import { resolveSpeciesPortraitUrl } from '@/utils/resourceResolver'
import { gameplayName } from '@/i18n/environment'
import { contentPackageName } from '@/i18n/contentPackage'
import { contentIdNamespace, contentPackageNamespace } from '@/features/content/environmentPackagePreview'
const props = defineProps<{ current?: string; full: boolean }>()
defineEmits<{ add: [id: string]; replace: [id: string] }>()
const data = useGameDataStore()
const { i18next } = useTranslation()
const search = ref(''),
  pack = ref(''),
  element = ref(''),
  sort = ref('num'),
  focus = ref('')
function title(id: string, ns: string | string[] = 'species') {
  return i18next.t(id + '.name', { ns, nsSeparator: false, defaultValue: id })
}
const packageLabels = computed(
  () =>
    new Map(
      (data.packages ?? []).flatMap(pkg => {
        const namespace = contentPackageNamespace(pkg)
        return namespace === undefined ? [] : [[namespace || 'base', contentPackageName(pkg, namespace)] as const]
      }),
    ),
)
const entries = computed(() =>
  data.teamSpeciesList.map(species => {
    const { id, num, baseStats } = species
    const name = title(id)
    const source = contentIdNamespace(id) || 'base'
    const sourceName = packageLabels.value.get(source) ?? source
    const total = Object.values(baseStats).reduce((a, b) => a + b, 0)
    return {
      id,
      num,
      name,
      source,
      sourceName,
      species,
      types: effectiveElements(species, data.rules?.mechanics?.dualElements),
      total,
      query: [name, id, num, source, sourceName].join(' ').toLowerCase(),
      disabled: !allowsTeamContent(data.rules, 'species', id),
    }
  }),
)
const packages = computed(() => new Map(entries.value.map(row => [row.source, row.sourceName])))
const elements = computed(() => [...new Set(entries.value.flatMap(row => row.types))])
const results = computed(() => {
  const term = search.value.trim().toLowerCase()
  return entries.value
    .filter(
      row =>
        (!pack.value || row.source === pack.value) &&
        (!element.value || row.types.includes(element.value)) &&
        row.query.includes(term),
    )
    .sort((a, b) =>
      sort.value === 'name'
        ? a.name.localeCompare(b.name, 'zh')
        : sort.value === 'total'
          ? b.total - a.total
          : sort.value === 'num'
            ? a.num - b.num
            : b.species.baseStats[sort.value as keyof typeof statNames] -
              a.species.baseStats[sort.value as keyof typeof statNames],
    )
})
const { list, containerProps, wrapperProps, scrollTo } = useVirtualList(results, { itemHeight: 54, overscan: 5 })
watch([search, pack, sort, element], () => {
  focus.value = ''
  scrollTo(0)
})
watch(
  () => props.current,
  () => {
    focus.value = ''
  },
)
const candidate = computed(
  () => results.value.find(row => row.id === (focus.value || props.current)) ?? results.value[0],
)
const moves = computed(() => {
  if (!candidate.value) return []
  const learnset = resolveLearnset(data.rules, candidate.value.species, trainingLimits.level)
  return [...new Set([...learnset.normal, ...learnset.inherited])].filter(
    id => data.getSkill(id) && allowsTeamContent(data.rules, 'skills', id),
  )
})
</script>
<template>
  <section class="library seer-controls" aria-label="精灵库">
    <header>
      <h2>精灵库</h2>
      <span>{{ results.length }} 只</span>
    </header>
    <el-input class="seer-textbox"
      v-model="search"
      clearable
      :prefix-icon="Search"
      placeholder="名称、编号或内容 ID"
      aria-label="搜索精灵"
    />
    <div class="filters">
      <SeerSelect v-model="pack" aria-label="内容包">
        <option value="">全部包</option>
        <option v-for="[id, name] in packages" :key="id" :value="id">{{ name }}</option>
      </SeerSelect>
      <SeerSelect v-model="element" aria-label="属性">
        <option value="">全属性</option>
        <option v-for="item in elements" :key="item" :value="item">{{ gameplayName('element', item, item) }}</option>
      </SeerSelect>
      <SeerSelect v-model="sort" aria-label="排序">
        <option value="num">编号</option>
        <option value="name">名称</option>
        <option value="total">总和</option>
        <option v-for="stat in statList" :key="stat" :value="stat">{{ statNames[stat] }}</option>
      </SeerSelect>
    </div>
    <div v-bind="containerProps" class="results seer-scroll">
      <div v-bind="wrapperProps">
        <div v-for="{ data: row } in list" :key="row.id" class="entry" :class="{ active: candidate?.id === row.id }">
          <button type="button" class="choose" :aria-pressed="candidate?.id === row.id" @click="focus = row.id">
            <PetIcon :species="row.species" :id="row.num" class="size-10 shrink-0" />
            <span
              ><b>{{ row.name }}</b
              ><small>#{{ row.num }} · {{ row.sourceName }}</small></span
            >
            <ElementIcon v-for="kind in row.types" :key="kind" :element="kind" class="size-5 shrink-0" />
          </button>
          <SeerButton
            text
            :icon="Plus"
            :disabled="full || row.disabled"
            :aria-label="'加入队伍 ' + row.name"
            @click="$emit('add', row.id)"
          />
        </div>
      </div>
      <p v-if="!results.length" role="status">没有匹配的精灵</p>
    </div>
    <article v-if="candidate" class="candidate seer-scroll">
      <ResourceImage :src="resolveSpeciesPortraitUrl(candidate.species)" alt="" />
      <h3>{{ candidate.name }}</h3>
      <div class="traits">
        {{ candidate.species.ability.map(id => title(id, ['mark_ability', 'mark'])).join('、') || '—' }}
      </div>
      <div class="numbers">
        <span v-for="stat in statList" :key="stat"
          >{{ statNames[stat] }}<b>{{ candidate.species.baseStats[stat] }}</b></span
        >
      </div>
      <details>
        <summary>可学技能 · {{ moves.length }}</summary>
        <p class="seer-scroll">{{ moves.map(id => title(id, 'skill')).join('、') }}</p>
      </details>
      <div class="flex gap-1">
        <SeerButton type="primary" :disabled="full || candidate.disabled" @click="$emit('add', candidate.id)">{{
          candidate.disabled ? '环境禁用' : '加入队伍'
        }}</SeerButton>
        <SeerButton
          v-if="current"
          :disabled="candidate.id === current || candidate.disabled"
          @click="$emit('replace', candidate.id)"
          >替换当前</SeerButton
        >
      </div>
    </article>
  </section>
</template>
<style scoped>
.library {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 16px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 7px;
}
header,
.entry,
.choose {
  display: flex;
  align-items: center;
  gap: 8px;
}
header {
  justify-content: space-between;
}
h2,
h3 {
  font: 18px/1.25 var(--seer-title);
  color: var(--seer-light);
}
.filters {
  display: grid;
  grid-template-columns: 1.1fr 1fr 0.88fr;
  gap: 5px;
}
.filters .seer-select {
  min-width: 0;
  height: 32px;
  padding-inline: 5px 25px;
  font-size: 12px;
}
.results {
  flex: 1;
  min-height: 108px;
  overscroll-behavior: contain;
}
.entry {
  height: 54px;
  padding-inline: 6px;
  border-radius: 6px;
}
.entry:hover {
  background: var(--el-fill-color-light);
}
.entry.active {
  background: var(--seer-sheen), #082332;
  box-shadow: inset 0 0 0 1px var(--seer-rim);
  color: var(--seer-light);
}
.choose {
  flex: 1;
  min-width: 0;
  text-align: left;
  cursor: pointer;
}
.choose span {
  min-width: 0;
  flex: 1;
}
b,
small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
small,
header span,
.traits,
.numbers {
  font-size: 12px;
  color: var(--el-text-color-regular);
}
.entry .el-button {
  padding: 6px;
  margin: 0;
}
.candidate {
  max-height: 57%;
  overflow: auto;
  border-top: 1px solid var(--el-border-color-light);
  padding-top: 12px;
  overflow-wrap: anywhere;
}
.candidate img {
  float: right;
  width: 78px;
  height: 72px;
  object-fit: contain;
}
.numbers {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  text-align: center;
  clear: both;
  padding: 6px 0;
  font-variant-numeric: tabular-nums;
}
.numbers b {
  font-size: 14px;
  color: var(--el-text-color-primary);
}
details {
  font-size: 13px;
  margin-bottom: 10px;
  cursor: pointer;
}
details p {
  max-height: 90px;
  overflow: auto;
}
</style>
