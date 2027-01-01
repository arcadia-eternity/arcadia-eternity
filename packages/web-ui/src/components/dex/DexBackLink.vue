<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useTranslation } from 'i18next-vue'
import { ArrowLeftIcon } from '@heroicons/vue/24/outline'

const props = defineProps<{ tab: 'species' | 'skills' | 'marks' }>()
const { i18next } = useTranslation()
const route = useRoute()
const index = computed(() => ({ name: 'Dex', query: { tab: props.tab, ...route.query } }))
</script>

<template>
  <RouterLink :to="index" class="seer-tab mb-5 gap-2">
    <ArrowLeftIcon class="size-4" />{{ i18next.t('dex.backToDex', { ns: 'webui' }) }}
  </RouterLink>
</template>
