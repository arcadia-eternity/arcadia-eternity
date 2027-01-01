<script setup lang="ts">
import ItemIcon from './ItemIcon.vue'
import type { ItemIcon as Art } from './itemArt'
defineProps<{ charged?: boolean; icon?: Art }>()
</script>
<template>
  <span class="seer-socket" :class="{ charged: charged || !!icon }"
    ><ItemIcon v-if="icon" :icon="icon" /><slot v-else
  /></span>
</template>
