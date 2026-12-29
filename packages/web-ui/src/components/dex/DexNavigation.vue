<template>
  <nav aria-label="图鉴分类" class="grid w-full grid-cols-4 gap-1 sm:flex sm:w-auto">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      type="button"
      :aria-pressed="tab.key === activeTab"
      class="seer-tab gap-1.5"
      @click="emit('update:activeTab', tab.key)"
    >
      <span v-if="tab.key === 'species'" class="seer-pet-icon size-4" aria-hidden="true"></span>
      <component v-else :is="tab.icon" class="size-4" />{{ tab.label }}
      <span class="hidden text-xs tabular-nums sm:inline">{{ counts[tab.key] }}</span>
    </button>
  </nav>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useTranslation } from 'i18next-vue'
import { BoltIcon, ShieldCheckIcon, TableCellsIcon } from '@heroicons/vue/24/outline'

const { i18next } = useTranslation()
type DexTab = 'species' | 'skills' | 'marks' | 'typeChart'

defineProps<{
  activeTab: DexTab
  counts: Record<DexTab, number>
}>()

const emit = defineEmits<{
  'update:activeTab': [value: DexTab]
}>()

const tabs = computed(() => [
  {
    key: 'species' as const,
    label: i18next.t('dex.species', { ns: 'webui' }),
  },
  {
    key: 'skills' as const,
    label: i18next.t('dex.skills', { ns: 'webui' }),
    icon: BoltIcon,
  },
  {
    key: 'marks' as const,
    label: i18next.t('dex.marks', { ns: 'webui' }),
    icon: ShieldCheckIcon,
  },
  {
    key: 'typeChart' as const,
    label: i18next.t('dex.typeChart', { ns: 'webui' }),
    icon: TableCellsIcon,
  },
])
</script>

<style scoped>
.seer-tab {
  padding: 7px clamp(3px, 1vw, 14px);
  font-size: clamp(12px, 3.4vw, 16px);
}
.seer-pet-icon {
  width: 18px;
}
@media (width < 640px) {
  .seer-tab {
    flex-direction: column;
  }
}
</style>
