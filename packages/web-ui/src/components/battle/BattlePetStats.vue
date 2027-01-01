<script setup lang="ts">
import { computed } from 'vue'
import i18next from 'i18next'
import type { PetMessage } from '@arcadia-eternity/const'
import { getNumericAttributeModifier } from '@/utils/modifierStyles'
import PortraitPet from './PortraitPet.vue'
import ModifiedValue from './ModifiedValue.vue'

const props = defineProps<{ pet: PetMessage; side: 'left' | 'right' }>()
const percent = (value: number) => value + '%'
const keys = ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion', 'critRate'] as const
const rows = computed(() => {
  const { stats, modifierState } = props.pet
  return keys.flatMap(key => {
    const value = stats?.[key]
    if (typeof value !== 'number') return []
    return [
      {
        key,
        value: Math.floor(value),
        label: i18next.t('stats.' + key, { ns: 'webui' }),
        format: ['accuracy', 'evasion', 'critRate'].includes(key) ? percent : undefined,
        modifier: modifierState && getNumericAttributeModifier(modifierState, key),
      },
    ]
  })
})
</script>
<template>
  <section class="pet-attributes seer-scroll-compact">
    <header><PortraitPet :pet="pet" :side="side === 'left' ? '我方' : '对方'" /></header>
    <h3>{{ i18next.t('stats.title', { ns: 'webui' }) }}</h3>
    <dl v-if="rows.length">
      <div v-for="row in rows" :key="row.key">
        <dt>{{ row.label }}</dt>
        <dd>
          <ModifiedValue :value="row.value" :attribute-info="row.modifier" :format="row.format" size="md" inline />
        </dd>
      </div>
    </dl>
    <p v-else>{{ i18next.t('stats.unknown', { ns: 'webui' }) }}</p>
  </section>
</template>
<style scoped>
.pet-attributes {
  width: 332px;
  max-width: 100%;
  color: #eaf7ff;
  font: 14px/1.5 var(--battle-body);
  font-variant-numeric: tabular-nums;
}
.portrait-sheet .pet-attributes {
  width: 100%;
  padding: 0 14px max(6px, env(safe-area-inset-bottom));
  overflow: auto;
  overscroll-behavior: contain;
}
header {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 0 var(--close-space, 0px) 10px 3px;
  --portrait-size: 46px;
  border-bottom: 1px solid #20546b;
}
h3 {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 10px 0 8px;
  font: 16px var(--battle-title);
  color: var(--seer-cyan);
}
h3::before {
  content: '';
  width: 18px;
  height: 9px;
  transform: skew(-27deg);
  background: repeating-linear-gradient(90deg, #45e9fb 0 4px, transparent 4px 6px);
}
h3::after {
  content: '';
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, #2d768a, transparent);
}
dl {
  position: relative;
  box-shadow: inset 0 0 0 1px #1a5165;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 6px 12px;
  column-gap: 22px;
  margin: 0;
}
dl::before,
dl::after {
  content: '';
  position: absolute;
  width: 32px;
  height: 16px;
  border: solid var(--seer-cyan);
  pointer-events: none;
}
dl::before {
  top: 0;
  left: 0;
  border-width: 2px 0 0 2px;
}
dl::after {
  right: 0;
  bottom: 0;
  border-width: 0 2px 2px 0;
}
dl > div {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
  min-height: 34px;
}
dl > div:nth-child(n + 3) {
  border-top: 1px solid #173447;
}
dl > div:nth-child(odd)::after {
  content: '';
  position: absolute;
  right: -11px;
  width: 1px;
  height: 14px;
  background: #23516a;
}
dt,
p {
  color: #a1cde1;
}
dd {
  margin: 0;
  font-weight: 600;
}
p {
  text-align: center;
  padding: 12px;
}
</style>
