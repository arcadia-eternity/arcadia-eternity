<script setup lang="ts">
import { computed } from 'vue'
import { trainingLimits } from '@arcadia-eternity/const'
import type { PetSchemaType } from '@arcadia-eternity/schema'

const props = defineProps<{ evs: PetSchemaType['evs'] }>()
const currentEVTotal = computed(() => Object.values(props.evs).reduce((sum, value) => sum + value, 0))
const effortBudget = trainingLimits.effortTotal
</script>
<template>
  <div class="seer-training-budget" :class="{ exceeded: currentEVTotal > effortBudget }">
    <span
      >学习力 <b>{{ currentEVTotal }}</b> / {{ effortBudget }}</span
    >
    <progress
      class="seer-progress"
      :value="currentEVTotal"
      :max="Math.max(1, effortBudget)"
      aria-hidden="true"
    ></progress>
  </div>
</template>
