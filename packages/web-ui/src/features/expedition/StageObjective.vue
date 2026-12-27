<script setup lang="ts">
import { computed } from 'vue'
import { Aim } from '@element-plus/icons-vue'
import type { Run } from '@arcadia-eternity/expedition'
import { objectiveText } from './roadScene'
const props = defineProps<{ run: Run; forecast?: { field?: string; intent?: string } }>()
const encounter = computed(() => (props.run.phase.kind === 'battle' ? props.run.phase.encounter : undefined))
const label = computed(() => {
  const stage = props.run.contract?.stages.find(s => s.at === props.run.wins)
  return objectiveText(props.run, stage?.objective)
})
</script>
<template>
  <aside v-if="encounter?.ally && encounter.allyRole === 'partner'" class="stage-objective stacked ally" role="status">
    <span>击败{{ encounter.id }}</span>
    <small>由你指挥首发和{{ encounter.ally.name }}</small>
  </aside>
  <aside
    v-else-if="encounter?.ally && encounter.allyRole === 'support'"
    class="stage-objective stacked ally"
    role="status"
  >
    <span>击败{{ encounter.id }}</span>
    <small>{{ encounter.ally.name }}自主行动，倒下后仍可继续战斗</small>
  </aside>
  <aside v-else-if="encounter?.ally" class="stage-objective stacked ally" role="status">
    <span v-if="encounter.escortTurns">和{{ encounter.ally.name }}守住 {{ encounter.escortTurns }} 回合或击败对手</span>
    <span v-else>保护{{ encounter.ally.name }}</span>
    <small>友军自主行动，不可换下 · 友军倒下或己方全倒则护送失败</small>
  </aside>
  <aside v-else-if="encounter?.lineup" class="stage-objective" role="status">击败{{ encounter.id }}</aside>
  <aside v-else-if="label" class="stage-objective" role="status"><Aim />{{ label }}</aside>
  <aside v-else-if="forecast?.intent" class="stage-objective stacked forecast" role="status">
    <span>{{ forecast.intent }}</span>
    <small>{{ forecast.field }}</small>
  </aside>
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
.stage-objective.stacked {
  display: grid;
  width: max-content;
  max-width: 70%;
  gap: 2px;
  text-wrap: balance;
}
.stacked small {
  color: var(--battle-text);
  font-weight: 500;
}
.battle-portrait .stage-objective.stacked {
  top: calc(var(--header-height) + var(--status-height));
  max-width: 96%;
  font-size: 13px;
  padding: 4px 12px;
}
.battle-portrait:has(.battle-hud__marks) .stage-objective.stacked {
  top: calc(var(--header-height) + var(--status-height) + 36px);
}
.stage-objective svg {
  width: 1.2em;
  flex: none;
}
</style>
