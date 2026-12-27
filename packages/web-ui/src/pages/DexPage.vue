<template>
  <div class="min-h-full bg-slate-50 text-slate-900">
    <div class="mx-auto max-w-7xl px-3 py-5 sm:px-6 sm:py-8">
      <!-- 页面标题 -->
      <header class="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-300 pb-4">
        <h1 class="border-l-4 border-teal-700 pl-3 text-2xl font-bold tracking-tight sm:text-3xl">
          {{ i18next.t('dex.title', { ns: 'webui' }) }}
        </h1>
        <DexNavigation v-model:activeTab="activeTab" :counts="counts" />
      </header>

      <div class="mb-4 flex flex-wrap items-end gap-3">
        <div class="grid w-full gap-1 text-sm font-medium sm:w-64">
          <span>{{ i18next.t('dex.environment', { ns: 'webui' }) }}</span>
          <el-select
            :model-value="selectedEnvironment || 'default'"
            :aria-label="i18next.t('dex.environment', { ns: 'webui' })"
            filterable
            @change="selectEnvironment"
          >
            <el-option value="default" :label="i18next.t('dex.defaultEnvironment', { ns: 'webui' })" />
            <el-option v-for="option in environments" :key="option.value" v-bind="option" />
          </el-select>
        </div>
        <div v-if="activeTab !== 'typeChart'" class="grid w-full gap-1 text-sm font-medium sm:w-64">
          <span>{{ i18next.t('dex.contentPackage', { ns: 'webui' }) }}</span>
          <el-select
            :model-value="selectedPackage || '*'"
            :aria-label="i18next.t('dex.contentPackage', { ns: 'webui' })"
            filterable
            :disabled="loading || !!error"
            @change="selectPackage"
          >
            <el-option value="*" :label="i18next.t('dex.allPackages', { ns: 'webui' })" />
            <el-option v-if="selectedPackage && !packages.has(selectedPackage)" :value="selectedPackage" disabled />
            <el-option v-for="[key, pkg] in packages" :key="key" :value="key" :label="packageLabel(key, pkg)" />
          </el-select>
        </div>
      </div>

      <!-- 搜索和筛选 (非属性克制表时显示) -->
      <DexSearch
        v-if="activeTab !== 'typeChart'"
        v-model:searchQuery="searchQuery"
        v-model:selectedElement="selectedElement"
        v-model:selectedCategory="selectedCategory"
        :active-tab="activeTab"
      />

      <!-- 内容区域 -->
      <div class="mt-4 sm:mt-6 flex-1 min-h-0">
        <!-- 属性克制表 -->
        <div v-if="error" class="py-8">
          <p role="alert" class="mb-3 text-red-800">{{ error }}</p>
          <el-button @click="retry">{{ i18next.t('dex.retry', { ns: 'webui' }) }}</el-button>
        </div>
        <div v-else-if="loading" role="status" class="py-8 text-slate-600">
          {{ i18next.t('dex.loading', { ns: 'webui' }) }}
        </div>
        <TypeChart v-else-if="activeTab === 'typeChart'" />

        <!-- 其他标签页的内容 -->
        <template v-else>
          <!-- 结果统计 -->
          <div class="mb-3 text-slate-600 text-sm tabular-nums" role="status">
            {{ i18next.t('dex.total', { ns: 'webui', count: filteredItems.length }) }}
          </div>

          <!-- 卡片网格 -->
          <div
            v-if="filteredItems.length > 0"
            class="grid gap-2 sm:gap-3"
            :class="
              activeTab === 'species' ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5' : 'sm:grid-cols-2 lg:grid-cols-3'
            "
          >
            <DexCard
              v-for="item in paginatedItems"
              :key="item.id"
              :item="item"
              :type="activeTab"
              @click="handleItemClick"
            />
          </div>

          <!-- 无结果提示 -->
          <div v-else class="text-center py-8">
            <div class="text-gray-500 text-sm">
              {{ i18next.t('dex.noResults', { ns: 'webui' }) }}
            </div>
          </div>

          <!-- 分页 -->
          <div v-if="totalPages > 1" class="mt-4 flex justify-center">
            <el-pagination
              v-model:current-page="currentPage"
              :page-size="pageSize"
              :total="filteredItems.length"
              :pager-count="5"
              layout="prev, pager, next"
              class="dex-pagination"
            />
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { effectiveElements } from '@arcadia-eternity/const'
import { ref, computed, inject, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGameDataStore } from '@/stores/gameData'
import { useTranslation } from 'i18next-vue'
import { Element } from '@arcadia-eternity/const'
import DexNavigation from '@/components/dex/DexNavigation.vue'
import DexSearch from '@/components/dex/DexSearch.vue'
import DexCard from '@/components/dex/DexCard.vue'
import TypeChart from '@/components/dex/TypeChart.vue'
import { dexEnvironmentKey } from '@/components/dex/dexEnvironment'
import { contentIdNamespace } from '@/features/content/environmentPackagePreview'
import { contentPackageName } from '@/i18n/contentPackage'
import type { ContentPackageSummary } from '@arcadia-eternity/protocol'

const { i18next } = useTranslation()
const router = useRouter()
const route = useRoute()
const gameDataStore = useGameDataStore()
const { environments, packages, loading, error, retry } = inject(dexEnvironmentKey)!
const selectedEnvironment = computed(() => (typeof route.query.environment === 'string' ? route.query.environment : ''))
const selectedPackage = computed(() => (typeof route.query.pack === 'string' ? route.query.pack : ''))

function packageLabel(namespace: string, pkg: ContentPackageSummary) {
  const name = contentPackageName(pkg, namespace)
  return pkg.version ? `${name} · ${pkg.version}` : name
}

// 响应式数据
type DexTab = 'species' | 'skills' | 'marks' | 'typeChart'
const activeTab = ref<DexTab>('species')
const searchQuery = ref('')
const selectedElement = ref<Element | 'all'>('all')
const selectedCategory = ref('all')
const currentPage = ref(1)
const pageSize = 20

const packageItems = computed(() => {
  function filter<T extends { id: string }>(items: Record<string, T>) {
    if (loading.value || error.value) return []
    const rows = Object.values(items)
    return selectedPackage.value
      ? rows.filter(row => (contentIdNamespace(row.id) || 'base') === selectedPackage.value)
      : rows
  }
  return {
    species: filter(gameDataStore.species.byId),
    skills: filter(gameDataStore.skills.byId),
    marks: filter(gameDataStore.marks.byId),
  }
})
const counts = computed(() => ({
  species: packageItems.value.species.length,
  skills: packageItems.value.skills.length,
  marks: packageItems.value.marks.length,
  typeChart: loading.value || error.value ? 0 : gameDataStore.elementCatalog.elements.length,
}))
const allItems = computed(() => {
  if (activeTab.value === 'typeChart') return []
  if (activeTab.value === 'species') return [...packageItems.value.species].sort((a, b) => a.num - b.num)
  return packageItems.value[activeTab.value]
})

const filteredItems = computed(() => {
  let items = allItems.value

  // 搜索过滤
  if (searchQuery.value.trim()) {
    const query = searchQuery.value.toLowerCase().trim()
    items = items.filter(item => {
      const name = getItemName(item).toLowerCase()
      const id = item.id.toLowerCase()
      const number = 'num' in item ? String(item.num).padStart(3, '0') : ''
      const matchesNumber = number !== '' && /^#?\d+$/.test(query) && Number(query.replace('#', '')) === Number(number)
      return name.includes(query) || id.includes(query) || matchesNumber
    })
  }

  // 属性过滤（仅对精灵和技能有效）
  if (selectedElement.value !== 'all' && (activeTab.value === 'species' || activeTab.value === 'skills')) {
    items = items.filter(
      item =>
        'element' in item &&
        effectiveElements(item, gameDataStore.rules?.mechanics?.dualElements).includes(selectedElement.value),
    )
  }

  // 分类过滤（仅对技能有效）
  if (selectedCategory.value !== 'all' && activeTab.value === 'skills') {
    items = items.filter(item => 'category' in item && item.category === selectedCategory.value)
  }

  return items
})

const totalPages = computed(() => Math.ceil(filteredItems.value.length / pageSize))

const paginatedItems = computed(() => {
  const start = (currentPage.value - 1) * pageSize
  const end = start + pageSize
  return filteredItems.value.slice(start, end)
})

type DexItem = { id: string }

// 方法
function getItemName(item: DexItem): string {
  try {
    switch (activeTab.value) {
      case 'species':
        return i18next.t(`${item.id}.name`, { ns: 'species' }) || item.id
      case 'skills':
        return i18next.t(`${item.id}.name`, { ns: 'skill' }) || item.id
      case 'marks':
        return (
          i18next.t(`${item.id}.name`, {
            ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
          }) || item.id
        )
      default:
        return item.id
    }
  } catch {
    return item.id
  }
}

function indexQuery() {
  return {
    environment: selectedEnvironment.value || undefined,
    pack: selectedPackage.value || undefined,
    tab: activeTab.value,
    q: searchQuery.value || undefined,
    element: selectedElement.value === 'all' ? undefined : selectedElement.value,
    category: selectedCategory.value === 'all' ? undefined : selectedCategory.value,
    page: currentPage.value > 1 ? currentPage.value : undefined,
  }
}

function selectEnvironment(environment: string) {
  void router.replace({
    name: 'Dex',
    query: {
      ...indexQuery(),
      environment: environment === 'default' ? undefined : environment,
      pack: undefined,
      page: undefined,
    },
  })
}

function selectPackage(pack: string) {
  void router.replace({
    name: 'Dex',
    query: { ...indexQuery(), pack: pack === '*' ? undefined : pack, page: undefined },
  })
}

async function handleItemClick(item: DexItem) {
  if (activeTab.value === 'typeChart') return
  const name = { species: 'SpeciesDetail', skills: 'SkillDetail', marks: 'MarkDetail' }[activeTab.value]
  const query = indexQuery()
  await router.replace({ name: 'Dex', query })
  await router.push({ name, params: { id: item.id }, query })
}

// 监听标签切换，重置分页
watch(
  activeTab,
  () => {
    currentPage.value = 1
    searchQuery.value = ''
    selectedElement.value = 'all'
    selectedCategory.value = 'all'
  },
  { flush: 'sync' },
)

// 监听搜索和筛选，重置分页
watch(
  [searchQuery, selectedElement, selectedCategory],
  () => {
    currentPage.value = 1
  },
  { flush: 'sync' },
)

watch(
  () => route.fullPath,
  () => {
    if (route.name !== 'Dex') return
    const { tab, q, element, category, page } = route.query
    activeTab.value = tab === 'skills' || tab === 'marks' || tab === 'typeChart' ? tab : 'species'
    searchQuery.value = typeof q === 'string' ? q : ''
    selectedElement.value = typeof element === 'string' ? element : 'all'
    selectedCategory.value = typeof category === 'string' ? category : 'all'
    const number = Number(page)
    currentPage.value = Number.isSafeInteger(number) && number > 0 ? number : 1
  },
  { immediate: true },
)

watch(
  [currentPage, totalPages, loading, error],
  ([page, pages, busy, failed]) => {
    if (!busy && !failed && page > Math.max(1, pages)) currentPage.value = Math.max(1, pages)
  },
  { immediate: true },
)
</script>

<style scoped>
:deep(.dex-pagination) {
  --el-color-primary: #3b82f6;
}

:deep(.dex-pagination .el-pager li) {
  background-color: #f9fafb;
  color: #374151;
  border: 1px solid #d1d5db;
}

:deep(.dex-pagination .el-pager li:hover) {
  background-color: #e5e7eb;
}

:deep(.dex-pagination .el-pager li.is-active) {
  background-color: #3b82f6;
  color: white;
}

:deep(.dex-pagination .btn-prev),
:deep(.dex-pagination .btn-next) {
  background-color: #f9fafb;
  color: #374151;
  border: 1px solid #d1d5db;
}

:deep(.dex-pagination .btn-prev:hover),
:deep(.dex-pagination .btn-next:hover) {
  background-color: #e5e7eb;
}
</style>
