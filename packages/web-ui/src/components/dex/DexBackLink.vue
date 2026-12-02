<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useTranslation } from 'i18next-vue'
import { ArrowLeftIcon } from '@heroicons/vue/24/outline'

const props = defineProps<{ tab: 'species' | 'skills' | 'marks' }>()
const { i18next } = useTranslation()
const router = useRouter()
const index = computed(() => {
  const saved = router.options.history.state.dexIndex
  return typeof saved === 'string' && saved.startsWith('/dex?') ? saved : { name: 'Dex', query: { tab: props.tab } }
})
</script>

<template>
  <RouterLink
    :to="index"
    class="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-teal-800 hover:underline"
  >
    <ArrowLeftIcon class="size-4" />{{ i18next.t('dex.backToDex', { ns: 'webui' }) }}
  </RouterLink>
</template>
