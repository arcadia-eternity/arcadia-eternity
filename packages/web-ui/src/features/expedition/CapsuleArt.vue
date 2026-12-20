<script setup lang="ts">
import ExpeditionImage from './ExpeditionImage.vue'
import type { Capsule } from '@arcadia-eternity/expedition'
const regular = 'capsules-200001'
const great = 'capsules-200002'
const ultra = 'capsules-200003'
const rogue = 'capsules-200004'
const master = 'capsules-200006'

const icons = { regular, great, ultra, rogue, master } satisfies Record<Capsule, string>
defineProps<{ item: Capsule }>()
</script>
<template>
  <ExpeditionImage :asset="icons[item]" class="capsule-art" draggable="false" alt="" aria-hidden="true" />
</template>
<style scoped>
.capsule-art {
  object-fit: contain;
}
</style>
