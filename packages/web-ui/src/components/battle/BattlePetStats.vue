<script setup lang="ts">
import { computed, ref } from 'vue'
import i18next from 'i18next'
import type { PetMessage } from '@arcadia-eternity/const'
import { getNumericAttributeModifier } from '@/utils/modifierStyles'
import ModifiedValue from './ModifiedValue.vue'
import Tooltip from './Tooltip.vue'

const props = defineProps<{ pet: PetMessage; side: 'left' | 'right' }>()
const open = ref(false)
const title = computed(() => `${props.pet.name} ${i18next.t('stats.title', { ns: 'webui' })}`)
const formatPercentage = (value: number) => `${value}%`
const entries = computed(() => {
  const { stats, modifierState } = props.pet
  if (!stats) return
  const keys = ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion', 'critRate'] as const
  return keys.flatMap(key => {
    const value = stats[key]
    if (value === undefined) return []
    return [
      {
        key,
        name: i18next.t(`stats.${key}`, { ns: 'webui' }) || key,
        value: Math.floor(value),
        format: key === 'critRate' || key === 'accuracy' || key === 'evasion' ? formatPercentage : undefined,
        modifier: modifierState && getNumericAttributeModifier(modifierState, key),
      },
    ]
  })
})
</script>

<template>
  <Tooltip v-model:show="open" portal :position="side === 'right' ? 'left' : 'right'">
    <template #trigger>
      <button
        type="button"
        class="battle-status__portrait"
        :aria-label="title"
        :aria-expanded="open"
        @click="open = !open"
      >
        <slot />
      </button>
    </template>
    <div class="text-sm">
      <div class="font-semibold mb-2">{{ title }}</div>
      <div v-if="entries" class="space-y-1">
        <div v-for="stat in entries" :key="stat.key" class="flex justify-between items-center">
          <span>{{ stat.name }}:</span>
          <ModifiedValue :value="stat.value" :format="stat.format" :attribute-info="stat.modifier" size="sm" inline />
        </div>
      </div>
      <div v-else class="text-gray-400">{{ i18next.t('stats.unknown', { ns: 'webui' }) || '属性未知' }}</div>
    </div>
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
