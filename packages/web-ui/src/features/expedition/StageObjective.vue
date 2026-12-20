<script setup lang="ts">
import { computed } from 'vue'
import { Aim } from '@element-plus/icons-vue'
import type { Run } from '@arcadia-eternity/expedition'
import { objectiveText } from './roadScene'
const props = defineProps<{ run: Run }>()
const label = computed(() => {
  const stage = props.run.contract?.stages.find(s => s.at === props.run.wins)
  return objectiveText(props.run, stage?.objective)
})
</script>
<template>
  <aside v-if="label" class="stage-objective" role="status"><Aim />{{ label }}</aside>
</template>
<style scoped>
.stage-objective {
  position: absolute;
  top: 226px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 24px;
  max-width: 46%;
  pointer-events: none;
  color: var(--battle-gold);
  background: linear-gradient(90deg, transparent, #031228e6 12% 88%, transparent);
  padding: 5px 58px;
  font-weight: 800;
  text-align: center;
}
.stage-objective svg {
  width: 1.2em;
  flex: none;
}
</style>
