<script setup lang="ts">
import { computed } from 'vue'
import { useMediaImage } from '@/composition/useMediaImage'
import { resolveSpeciesPortraitUrl, portraitStyle } from '@/utils/resourceResolver'
import { useGameDataStore } from '@/stores/gameData'
import PetIcon from '@/components/PetIcon.vue'
const props = defineProps<{ species: string }>()
const data = useGameDataStore()
const row = computed(() => data.getSpecies(props.species))
const src = computed(() => resolveSpeciesPortraitUrl(row.value))
const { url, error } = useMediaImage(() => src.value)
</script>
<template>
  <div class="partner-art" aria-hidden="true">
    <img v-if="url" :src="url" :style="portraitStyle(src)" alt="" />
    <PetIcon v-else-if="error" :id="row?.num" :species="row" />
  </div>
</template>

<style scoped>
.partner-art {
  display: grid;
  place-items: center;
  min-height: 0;
  min-width: 0;
  pointer-events: none;
}
.partner-art img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  min-height: 0;
  filter: drop-shadow(0 14px 9px #06132e66);
}
</style>
