<template>
  <nav aria-label="图鉴分类" class="grid w-full grid-cols-4 gap-1 sm:flex sm:w-auto">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      type="button"
      :aria-pressed="tab.key === activeTab"
      class="flex flex-col items-center justify-center gap-1.5 rounded-md px-1 py-2 text-xs sm:flex-row sm:text-sm font-semibold sm:px-3"
      :class="tab.key === activeTab ? 'bg-teal-800 text-white' : 'text-slate-700 hover:bg-slate-200'"
      @click="emit('update:activeTab', tab.key)"
    >
      <component :is="tab.icon" class="size-4" />{{ tab.label }}
      <span class="hidden text-xs tabular-nums sm:inline">{{ tab.count }}</span>
    </button>
  </nav>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useGameDataStore } from '@/stores/gameData'
import { useTranslation } from 'i18next-vue'
import { UserIcon, BoltIcon, ShieldCheckIcon, TableCellsIcon } from '@heroicons/vue/24/outline'

const { i18next } = useTranslation()
const gameDataStore = useGameDataStore()

defineProps<{
  activeTab: 'species' | 'skills' | 'marks' | 'typeChart'
}>()

const emit = defineEmits<{
  'update:activeTab': [value: 'species' | 'skills' | 'marks' | 'typeChart']
}>()

const tabs = computed(() => [
  {
    key: 'species' as const,
    label: i18next.t('dex.species', { ns: 'webui' }),
    icon: UserIcon,
    count: gameDataStore.species.allIds.length,
  },
  {
    key: 'skills' as const,
    label: i18next.t('dex.skills', { ns: 'webui' }),
    icon: BoltIcon,
    count: gameDataStore.skills.allIds.length,
  },
  {
    key: 'marks' as const,
    label: i18next.t('dex.marks', { ns: 'webui' }),
    icon: ShieldCheckIcon,
    count: gameDataStore.marks.allIds.length,
  },
  {
    key: 'typeChart' as const,
    label: i18next.t('dex.typeChart', { ns: 'webui' }),
    icon: TableCellsIcon,
    count: gameDataStore.elementCatalog.elements.length,
  },
])
</script>
