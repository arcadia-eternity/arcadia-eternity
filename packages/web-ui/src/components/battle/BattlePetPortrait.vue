<script setup lang="ts">
import { ref } from 'vue'
import i18next from 'i18next'
import type { PetMessage } from '@arcadia-eternity/const'
import Tooltip from '../SeerTooltip.vue'
import BattlePetStats from './BattlePetStats.vue'
import { petName } from './commandDock'

defineProps<{ pet: PetMessage; side: 'left' | 'right'; portrait?: boolean }>()
const emit = defineEmits<{ stats: [id: PetMessage['id']] }>()
const open = ref(false)
</script>

<template>
  <Tooltip
    v-model:show="open"
    :disabled="portrait"
    instant
    portal
    content-class="pet-tip pet-stats-tip"
    :position="side === 'right' ? 'left' : 'right'"
  >
    <template #trigger>
      <button
        type="button"
        class="battle-status__portrait"
        :aria-label="`${petName(pet)} ${i18next.t('stats.title', { ns: 'webui' })}`"
        :aria-expanded="open"
        :aria-haspopup="portrait ? 'dialog' : undefined"
        @click="portrait ? emit('stats', pet.id) : (open = !open)"
      >
        <slot />
      </button>
    </template>
    <BattlePetStats :pet="pet" :side="side" />
  </Tooltip>
</template>

<style scoped>
.battle-status__portrait {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  cursor: pointer;
  pointer-events: auto;
}
.battle-status__portrait:focus-visible {
  outline: 2px solid var(--battle-cyan);
  outline-offset: -2px;
}
</style>
