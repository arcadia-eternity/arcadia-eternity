<script setup lang="ts">
import { computed } from 'vue'
import ResourceImage from '@/components/ResourceImage.vue'
import { expeditionArt } from './expeditionArt'

const props = defineProps<{ asset: string }>()
const source = computed(() => expeditionArt(props.asset))
</script>

<template>
  <ResourceImage v-if="source" :src="source" />
</template>
