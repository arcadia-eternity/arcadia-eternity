<script setup lang="ts">
import type { PetMessage } from '@arcadia-eternity/const'
import PetIcon from '../PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
defineProps<{ team: PetMessage[]; alive?: number; active?: string[] }>()
const data = useGameDataStore()
</script>
<template>
  <small v-if="alive !== undefined">{{ alive }}/{{ team.length }}</small>
  <span class="strip" aria-hidden="true">
    <template v-for="pet in team" :key="pet.id">
      <PetIcon v-if="pet.isUnknown" is-unknown />
      <PetIcon
        v-else
        :skin-id="pet.skinId"
        :original-species-id="pet.originalSpeciesID"
        :species="data.getSpecies(pet.speciesID)"
        :id="data.getSpecies(pet.speciesID)?.num"
        :class="{ fainted: pet.currentHp <= 0, active: active?.includes(pet.id) }"
      />
    </template>
  </span>
</template>
<style scoped>
small {
  color: #94eade;
  font-size: 11px;
}
.strip {
  display: flex;
  justify-content: center;
  gap: 1px;
  width: 100%;
  height: 20px;
  pointer-events: none;
}
.strip > * {
  flex: 0 1 20px;
  min-width: 0;
  height: 20px;
}
.fainted {
  filter: grayscale(1);
  opacity: 0.45;
}
.active {
  border-bottom: 2px solid #6ff;
}
</style>
