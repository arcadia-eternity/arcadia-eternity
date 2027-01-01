<script setup lang="ts">
import { computed } from 'vue'
import SeerSelect from '@/components/SeerSelect.vue'
import { useGameDataStore } from '@/stores/gameData'
import { elementName } from './labels'

const props = defineProps<{ elements: string[]; prices: number[] }>()
const element = defineModel<string>('element', { required: true })
const fee = defineModel<string>('fee', { required: true })
const data = useGameDataStore()
const types = computed(() => [...new Set(props.elements)])
const costs = computed(() => [...new Set(props.prices)].sort((a, b) => a - b))
</script>

<template>
  <SeerSelect v-model="element" aria-label="属性">
    <option value="">全部属性</option>
    <option v-for="type in types" :key="type" :value="type">{{ elementName(type, data) }}</option>
  </SeerSelect>
  <SeerSelect v-model="fee" aria-label="费用">
    <option value="">全部费用</option>
    <slot />
    <option v-for="price in costs" :key="price" :value="String(price)">{{ price }} 费</option>
  </SeerSelect>
</template>
